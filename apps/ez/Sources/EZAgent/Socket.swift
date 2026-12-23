import CryptoKit
import Darwin
import Foundation

public enum AgentWire {
    public static let version = 1
    public static func pairingRequest(in home: URL) -> URL { home.appendingPathComponent("pair-request") }
    public static func confirmation(_ code: String) -> String {
        SHA256.hash(data: Data(code.utf8)).prefix(4).map { String(format: "%02X", $0) }.joined()
    }
    public static var home: URL {
        if let path = ProcessInfo.processInfo.environment["EZ_AGENT_HOME"], path.hasPrefix("/") {
            return URL(fileURLWithPath: path)
        }
        return FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".ez")
    }
    public static func ensureDirectory(_ home: URL) throws {
        let fm = FileManager.default
        try fm.createDirectory(
            at: home, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        let attr = try fm.attributesOfItem(atPath: home.path)
        guard attr[.type] as? FileAttributeType == .typeDirectory,
            attr[.ownerAccountID] as? UInt32 == getuid(),
            let mode = attr[.posixPermissions] as? Int, mode & 0o077 == 0
        else { throw AgentError.denied }
    }
    public static func address(_ home: URL) -> String { home.appendingPathComponent("agent.sock").path }
    static func withAddress(_ path: String, _ work: (UnsafePointer<sockaddr>, socklen_t) -> Int32) throws
        -> Int32
    {
        var addr = sockaddr_un()
        addr.sun_family = sa_family_t(AF_UNIX)
        let bytes = path.utf8CString
        guard bytes.count <= MemoryLayout.size(ofValue: addr.sun_path) else { throw AgentError.invalid }
        withUnsafeMutableBytes(of: &addr.sun_path) { $0.copyBytes(from: bytes.map { UInt8(bitPattern: $0) }) }
        let length = socklen_t(MemoryLayout<sockaddr_un>.size)
        addr.sun_len = UInt8(length)
        return withUnsafePointer(to: &addr) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { work($0, length) }
        }
    }
    public static func validName(_ name: String) -> Bool {
        name.range(of: "^[a-z][a-z0-9_-]{0,31}$", options: .regularExpression)?.isEmpty == false
            && !name.contains(where: \.isNewline)
    }
    public static func pairing(_ code: String) throws -> (String, P256.Signing.PublicKey) {
        let parts = code.trimmingCharacters(in: .whitespacesAndNewlines).components(separatedBy: ".")
        guard parts.count == 3, parts[0] == "ez1", validName(parts[1]),
            let key = Data(base64Encoded: parts[2]),
            let publicKey = try? P256.Signing.PublicKey(x963Representation: key)
        else { throw AgentError.invalid }
        return (parts[1], publicKey)
    }
}

public final class AgentSocket: Sendable {
    let fd: Int32
    private static let limit = 2 * 1024 * 1024
    init(_ socket: Int32) throws {
        guard socket >= 0 else { throw AgentError.offline }
        fd = socket
        var one: Int32 = 1
        var timeout = timeval(tv_sec: 12, tv_usec: 0)
        _ = fcntl(fd, F_SETFD, FD_CLOEXEC)
        _ = setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &one, socklen_t(MemoryLayout.size(ofValue: one)))
        for flag in [SO_RCVTIMEO, SO_SNDTIMEO] {
            _ = setsockopt(fd, SOL_SOCKET, flag, &timeout, socklen_t(MemoryLayout.size(ofValue: timeout)))
        }
    }
    deinit { Darwin.close(fd) }
    public convenience init(home: URL) throws {
        try self.init(socket(AF_UNIX, SOCK_STREAM, 0))
        guard try AgentWire.withAddress(AgentWire.address(home), { Darwin.connect(fd, $0, $1) }) == 0 else {
            throw AgentError.offline
        }
    }
    public func send(_ payload: Data) throws {
        guard !payload.isEmpty, payload.count <= Self.limit else { throw AgentError.invalid }
        var size = UInt32(payload.count).bigEndian
        let frame = withUnsafeBytes(of: &size) { Data($0) } + payload
        try frame.withUnsafeBytes { bytes in
            var offset = 0
            while offset < bytes.count {
                let n = Darwin.write(fd, bytes.baseAddress?.advanced(by: offset), bytes.count - offset)
                guard n > 0 else { throw AgentError.unknown }
                offset += n
            }
        }
    }
    private func read(_ count: Int) throws -> Data {
        var data = Data(count: count)
        try data.withUnsafeMutableBytes { bytes in
            var offset = 0
            while offset < count {
                let n = Darwin.read(fd, bytes.baseAddress?.advanced(by: offset), count - offset)
                guard n > 0 else { throw AgentError.unknown }
                offset += n
            }
        }
        return data
    }
    public func receive() throws -> Data {
        let count = try read(4).reduce(0) { $0 * 256 + Int($1) }
        guard (1...Self.limit).contains(count) else { throw AgentError.invalid }
        return try read(count)
    }
    public func readAsync() async throws -> Data {
        try await withCheckedThrowingContinuation { continuation in
            DispatchQueue.global().async { continuation.resume(with: Result { try self.receive() }) }
        }
    }
    public func sendAsync(_ data: Data) async throws {
        try await withCheckedThrowingContinuation { continuation in
            DispatchQueue.global().async { continuation.resume(with: Result { try self.send(data) }) }
        }
    }
}

@MainActor public final class AgentListener {
    private var source: DispatchSourceRead?
    private let path: String
    private var clients: [Int32: AgentSocket] = [:]
    public init(home: URL, serve: @escaping @MainActor (AgentSocket) async -> Void) throws {
        try AgentWire.ensureDirectory(home)
        path = AgentWire.address(home)
        let fd = socket(AF_UNIX, SOCK_STREAM, 0)
        guard fd >= 0 else { throw AgentError.offline }
        do {
            _ = fcntl(fd, F_SETFD, FD_CLOEXEC)
            guard fcntl(fd, F_SETFL, O_NONBLOCK) == 0 else { throw AgentError.offline }
            if FileManager.default.fileExists(atPath: path) {
                guard
                    (try FileManager.default.attributesOfItem(atPath: path))[.type] as? FileAttributeType
                        == .typeSocket,
                    (try? AgentSocket(home: home)) == nil
                else { throw AgentError.busy }
                guard unlink(path) == 0 else { throw AgentError.busy }
            }
            guard try AgentWire.withAddress(path, { Darwin.bind(fd, $0, $1) }) == 0 else {
                throw AgentError.busy
            }
            guard chmod(path, 0o600) == 0, listen(fd, 8) == 0 else { throw AgentError.offline }
        } catch {
            Darwin.close(fd)
            throw error
        }
        let input = DispatchSource.makeReadSource(fileDescriptor: fd, queue: .main)
        input.setCancelHandler { Darwin.close(fd) }
        input.setEventHandler { [weak self] in
            guard let self, self.source != nil else { return }
            let client = accept(fd, nil, nil)
            guard client >= 0 else { return }
            guard self.clients.count < 12, fcntl(client, F_SETFL, 0) == 0,
                let channel = try? AgentSocket(client)
            else {
                Darwin.close(client)
                return
            }
            self.clients[client] = channel
            Task { @MainActor [weak self] in
                await serve(channel)
                self?.clients[client] = nil
            }
        }
        source = input
        input.resume()
    }
    public func stop() {
        guard let source else { return }
        self.source = nil
        source.cancel()
        unlink(path)
        for client in clients.values { shutdown(client.fd, SHUT_RDWR) }
        clients.removeAll()
    }
}
