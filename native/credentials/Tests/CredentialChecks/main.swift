import Darwin
import Foundation
import SaulCredentialClient
import SaulCredentialOwner
import SaulCredentialTestSupport
import SaulTestSupport

@main struct CredentialChecks {
  static func main() async throws {
    if CommandLine.arguments.dropFirst() == ["--echo-frame"] {
      var frames = NativeFrames()
      while let data = try NativeFrames.readChunk(from: STDIN_FILENO) {
        if let frame = try frames.append(data).first {
          try FileHandle.standardOutput.write(
            contentsOf: NativeFrames.encode(["bytes": frame.count]))
          return
        }
      }
      throw CheckFailure("No frame received")
    }
    if CommandLine.arguments.count == 4, CommandLine.arguments[1] == "--hold-lock" {
      let lease = try await CredentialLease.acquire(
        in: URL(fileURLWithPath: CommandLine.arguments[2]))
      try Data().write(to: URL(fileURLWithPath: CommandLine.arguments[3]))
      var byte: UInt8 = 0
      _ = read(STDIN_FILENO, &byte, 1)
      withExtendedLifetime(lease) {}
      return
    }
    let installedRecords: [(CredentialRecord, String, String)] = [
      (.chatGPT, "com.saul.credentials.chatgpt", "accounts"),
      (.openAI, "com.saul.credentials.openai", "api-key"),
      (.connections, "com.saul.credentials.connections", "api-key"),
    ]
    for (record, service, account) in installedRecords {
      try expect(
        record.rawValue == service && record.account == account,
        "Installed Keychain record identity changed")
    }
    let memory = FixtureCredentialRecords()
    let vault = VerifiedCredentialRecords(memory)
    let original = Data("synthetic original".utf8)
    try vault.write(original, to: .chatGPT)
    memory.rejectWrites = true
    try expectThrows(CredentialStorageError.self) {
      try vault.write(Data("replacement".utf8), to: .chatGPT)
    }
    try expect(memory.values[.chatGPT] == original, "Denied write replaced the saved session")
    memory.rejectWrites = false
    memory.rejectReads = true
    try expectThrows(CredentialStorageError.self) { _ = try vault.read(.chatGPT) }
    memory.rejectReads = false
    memory.corruptWrite = true
    try expectThrows(CredentialStorageError.self) {
      try vault.write(Data("replacement".utf8), to: .chatGPT)
    }
    memory.corruptWrite = false
    try vault.write(original, to: .chatGPT)
    try vault.write(Data("synthetic key".utf8), to: .openAI)
    try vault.write(nil, to: .openAI)
    try expect(try vault.read(.chatGPT) == original, "API removal changed the OAuth record")

    let frameOne = try NativeFrames.encode(["id": "a", "request": ["action": "status"]])
    let frameTwo = try NativeFrames.encode(["id": "b", "request": ["action": "accounts"]])
    var frames = NativeFrames()
    var received: [Data] = []
    for byte in frameOne + frameTwo { received += try frames.append(Data([byte])) }
    try frames.requireComplete()
    try expect(received.count == 2, "Fragmented and consecutive frames were not decoded")
    var broken = NativeFrames()
    try expectThrows(CredentialStorageError.self) {
      _ = try broken.append(Data([255, 255, 255, 255]))
    }
    broken = NativeFrames()
    _ = try broken.append(Data([1]))
    try expectThrows(CredentialStorageError.self) { try broken.requireComplete() }
    try expectThrows(CredentialStorageError.self) {
      _ = try NativeCaller.authorize(arguments: ["--raw-secret"], extensionIDs: [])
    }
    func request(
      _ operation: [String: Any], version: Any = CredentialRequest.version,
      caller: CredentialCaller = .saul
    )
      throws
    {
      _ = try CredentialRequest.decode(
        JSONSerialization.data(withJSONObject: [
          "version": version, "id": "fixture", "request": operation,
        ]), caller: caller)
    }
    try request(["action": "status"])
    try request(["action": "status"], version: CredentialRequest.version)
    try expectThrows(CredentialStorageError.self) { try request(["action": "status"], version: 3) }
    try expectThrows(CredentialStorageError.self) { try request(["action": "status"], version: 1) }
    try expectThrows(CredentialStorageError.self) {
      try request(["action": "connection-catalog", "connectionKey": "plan-a", "force": true])
    }
    for action in ["api-key-save", "api-key-status", "api-key-remove", "select"] {
      try expectThrows(CredentialStorageError.self) { try request(["action": action]) }
    }
    for intent in ["display", "refresh", "check"] {
      try request(
        ["action": "connection-catalog", "connectionKey": "plan-a", "intent": intent],
        version: CredentialRequest.version)
    }
    try expectThrows(CredentialStorageError.self) {
      try request(
        ["action": "connection-catalog", "connectionKey": "plan-a", "intent": "check"], version: 1)
    }
    for fields in [
      ["intent": ["check"]], ["intent": "execution"], ["intent": "check", "force": false],
    ]
      as [[String: Any]]
    {
      let catalog: [String: Any] = ["action": "connection-catalog", "connectionKey": "plan-a"]
      try expectThrows(CredentialStorageError.self) {
        try request(catalog.merging(fields) { _, new in new }, version: CredentialRequest.version)
      }
    }
    for version in [1, CredentialRequest.version] {
      try expectThrows(CredentialStorageError.self) {
        try request(["action": "migration-verified"], version: version)
      }
      try expectThrows(CredentialStorageError.self) {
        try request(["action": "api-key-import", "key": "fixture"], version: version)
      }
    }
    for action in ["api-chat", "generate"] {
      var vision: [String: Any] = [
        "action": action, "model": "gpt-6", "systemPrompt": "Instructions",
        "userPrompt": "Saved annotation", "images": ["data:image/jpeg;base64,YQ=="],
      ]
      if action == "generate" { vision["accountId"] = "fixture" }
      try request(vision)
      vision["images"] = ["https://untrusted.test/image"]
      try expectThrows(CredentialStorageError.self) { try request(vision) }
      vision["images"] = [String(repeating: "x", count: 450_001)]
      try expectThrows(CredentialStorageError.self) { try request(vision) }
    }
    let imageRequest: [String: Any] = [
      "action": "api-image", "prompt": "Looping tree", "model": "gpt-image-2.6-flare",
      "size": "1024x1024", "quality": "low", "outputFormat": "gif",
    ]
    try request(imageRequest)
    var invalidImage = imageRequest
    invalidImage["imageBase64"] = "unexpected"
    try expectThrows(CredentialStorageError.self) { try request(invalidImage) }
    invalidImage = imageRequest
    invalidImage["outputFormat"] = "svg"
    try expectThrows(CredentialStorageError.self) { try request(invalidImage) }
    try expectThrows(CredentialStorageError.self) {
      try request(["action": "status"], version: true)
    }
    try expectThrows(CredentialStorageError.self) {
      try request([
        "action": "api-chat", "model": "m", "systemPrompt": "", "userPrompt": "u",
        "url": "https://evil.test",
      ])
    }
    try expectThrows(CredentialStorageError.self) {
      try request(["action": "login", "consent": 1])
    }
    let namedRegistration = ["action": "login", "suggestedAppName": "Saul 0123456789AB"]
    try request(namedRegistration, version: CredentialRequest.version)
    try expectThrows(CredentialStorageError.self) { try request(namedRegistration, version: 1) }
    try expectThrows(CredentialStorageError.self) {
      try request(
        ["action": "login", "suggestedAppName": "Saul 0123456789AB\n"],
        version: CredentialRequest.version)
    }
    try expectThrows(CredentialStorageError.self) {
      try request(
        namedRegistration.merging(["accountId": "fixture"]) { _, new in new },
        version: CredentialRequest.version)
    }
    let response: [String: Any] = [
      "model": "fixture", "input": [["role": "user", "content": "hello"]], "store": false,
      "stream": true,
    ]
    try request(
      ["action": "native-responses", "provider": "openai-api", "body": response], caller: .ez)
    try expectThrows(CredentialStorageError.self) {
      try request(["action": "native-responses", "provider": "openai-api", "body": response])
    }
    var invalidBody = response
    invalidBody["store"] = 0
    try expectThrows(CredentialStorageError.self) {
      try request(
        ["action": "native-responses", "provider": "openai-api", "body": invalidBody], caller: .ez)
    }
    invalidBody = response
    invalidBody["input"] = [
      ["role": "user", "content": [["type": "input_file", "file_url": "file:///private"]]]
    ]
    try expectThrows(CredentialStorageError.self) {
      try request(
        ["action": "native-responses", "provider": "openai-api", "body": invalidBody], caller: .ez)
    }
    var sse = CredentialSSE()
    var events: [Data] = []
    for byte in Data("data: 你好\r\n\r\ndata: one\ndata: two\n\n".utf8) {
      if let data = try sse.append(byte) { events.append(data) }
    }
    try sse.requireComplete()
    try expect(
      events.map { String(decoding: $0, as: UTF8.self) } == ["你好", "one\ntwo"],
      "Fragmented UTF-8 SSE changed")
    _ = try sse.append(255)
    try expectThrows(CredentialStorageError.self) { _ = try sse.append(10) }
    try expect(
      try ConnectionHTTP.request(route: .chat, body: nil, credential: "fixture").url?.absoluteString
        == "https://api.openai.com/v1/chat/completions", "Credential destination changed")

    let root = URL(fileURLWithPath: "/private/tmp").appendingPathComponent(
      "saul-credential-check-" + UUID().uuidString)
    try FileManager.default.createDirectory(
      at: root, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    defer { try? FileManager.default.removeItem(at: root) }
    let marker = root.appendingPathComponent("ready")
    let echo = Process()
    echo.executableURL = URL(fileURLWithPath: CommandLine.arguments[0])
    echo.arguments = ["--echo-frame"]
    let echoInput = Pipe()
    let echoOutput = Pipe()
    echo.standardInput = echoInput
    echo.standardOutput = echoOutput
    try echo.run()
    // Input remains open: a correct full-duplex read must reply before EOF.
    try echoInput.fileHandleForWriting.write(contentsOf: frameOne)
    let timeout = Task.detached {
      try? await Task.sleep(for: .seconds(5))
      if echo.isRunning { echo.terminate() }
    }
    let echoed = try NativeFrames.readChunk(from: echoOutput.fileHandleForReading.fileDescriptor)
    timeout.cancel()
    echo.waitUntilExit()
    try expect(
      echoed != nil && echo.terminationStatus == 0, "Live pipe waited for EOF instead of replying")
    try echoInput.fileHandleForWriting.close()
    let child = Process()
    child.executableURL = URL(fileURLWithPath: CommandLine.arguments[0])
    child.arguments = ["--hold-lock", root.path, marker.path]
    let input = Pipe()
    child.standardInput = input
    try child.run()
    defer {
      if child.isRunning {
        child.terminate()
        child.waitUntilExit()
      }
    }
    let deadline = ContinuousClock.now.advanced(by: .seconds(5))
    while !FileManager.default.fileExists(atPath: marker.path) {
      guard child.isRunning, ContinuousClock.now < deadline else {
        throw CheckFailure("Lock child did not start")
      }
      try await Task.sleep(for: .milliseconds(10))
    }
    do {
      _ = try await CredentialLease.acquire(in: root, timeout: .milliseconds(50))
      throw CheckFailure("Two processes acquired the refresh lease")
    } catch is CredentialStorageError {}
    child.terminate()
    child.waitUntilExit()
    let recovered = try await CredentialLease.acquire(in: root, timeout: .seconds(1))
    withExtendedLifetime(recovered) {}
    print(
      "Credential checks passed: denied/corrupt storage, provider isolation, retired migration rejection, bounded framing, caller rejection and cross-process lease recovery."
    )
  }
}
