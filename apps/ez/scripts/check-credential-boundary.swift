import Foundation

struct PackageDescription: Decodable {
    struct Target: Decodable {
        let name: String
        let productMemberships: [String]?
        let productDependencies: [String]?
    }

    let targets: [Target]
}

struct DescriptionFailed: Error {
    let command: String
    let status: Int32
}

func describe(in directory: URL, credentials: Bool = false) throws -> PackageDescription {
    let command = "scripts/swift.sh"
    let process = Process()
    let output = Pipe()
    process.executableURL = directory.appendingPathComponent(command)
    process.arguments = (credentials ? ["--credentials"] : []) + ["package", "describe", "--type", "json"]
    process.standardOutput = output
    try process.run()
    let data = output.fileHandleForReading.readDataToEndOfFile()
    process.waitUntilExit()
    guard process.terminationStatus == 0 else {
        throw DescriptionFailed(command: command, status: process.terminationStatus)
    }
    let decoder = JSONDecoder()
    decoder.keyDecodingStrategy = .convertFromSnakeCase
    return try decoder.decode(PackageDescription.self, from: data)
}

let app = URL(fileURLWithPath: FileManager.default.currentDirectoryPath, isDirectory: true)
let credentials = "../../native/credentials"
let apiWrapper = "\(credentials)/Sources/SaulCredentialOwner/KeychainRecords.swift"
let recordAPI = #"\bSecItem(?:Add|CopyMatching|Update|Delete)\b"#

func check() throws -> [String] {
    let ez = try describe(in: app)
    let owner = try describe(in: app, credentials: true)
    let appTargets = ez.targets.filter { $0.productMemberships?.contains("EZ") == true }
    guard !appTargets.isEmpty,
        let ownerProducts = owner.targets.first(where: { $0.name == "SaulCredentialOwner" })?
            .productMemberships
    else { return ["Package.swift: could not locate the EZ product or SaulCredentialOwner target"] }

    var errors = appTargets.flatMap { target in
        (target.productDependencies ?? []).filter { ownerProducts.contains($0) }.map { product in
            "Package.swift: \(target.name) reaches the signed credential owner via \(product). Use SaulCredentialClient."
        }
    }
    for sourceRoot in ["Sources", "\(credentials)/Sources"] {
        let root = app.appendingPathComponent(sourceRoot, isDirectory: true)
        let paths = try FileManager.default.subpathsOfDirectory(atPath: root.path)
        for path in paths.sorted() where path.hasSuffix(".swift") {
            let relative = "\(sourceRoot)/\(path)"
            guard relative != apiWrapper else { continue }
            let source = try String(contentsOf: root.appendingPathComponent(path), encoding: .utf8)
            var number = 0
            source.enumerateLines { line, _ in
                number += 1
                if line.range(of: recordAPI, options: .regularExpression) != nil {
                    errors.append(
                        "\(relative):\(number): use the signed credential owner's KeychainRecords adapter.")
                }
            }
        }
    }
    return errors
}

do {
    let errors = try check()
    if !errors.isEmpty {
        for error in errors { FileHandle.standardError.write(Data("\(error)\n".utf8)) }
        exit(1)
    }
    print("Verified EZ's credential dependencies and Keychain record ownership.")
} catch {
    FileHandle.standardError.write(Data("Credential boundary check failed: \(error)\n".utf8))
    exit(1)
}
