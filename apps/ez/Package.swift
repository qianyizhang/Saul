// swift-tools-version: 6.0
import PackageDescription

let sqlite = Target.Dependency.product(name: "CSQLite", package: "credentials")
let coordination = Target.Dependency.product(name: "SaulConnectionCoordination", package: "credentials")
let credentials = Target.Dependency.product(name: "SaulCredentialClient", package: "credentials")
let values = Target.Dependency.product(name: "SaulNativeValues", package: "credentials")
let tests = Target.Dependency.product(name: "SaulTestSupport", package: "credentials")
let ownerTests = Target.Dependency.product(name: "SaulCredentialTestSupport", package: "credentials")

let fixtureDependencies: [Target.Dependency] = [
    "EZApplication", "EZAgent", "EZCore", "EZFixtureSupport", values, tests,
]

let package = Package(
    name: "EZ",
    platforms: [.macOS(.v14)],
    products: [.executable(name: "EZ", targets: ["EZ"]), .executable(name: "ez-cli", targets: ["EZCLI"])],
    dependencies: [.package(path: "../../native/credentials")],
    targets: [
        .target(name: "EZAgent"),
        .executableTarget(name: "EZCLI", dependencies: ["EZAgent"]),
        .target(
            name: "EZCore", dependencies: [sqlite, values, credentials, coordination],
            resources: [.copy("Resources/history.sql"), .copy("Resources/traces.sql")]),
        .target(
            name: "EZApplication", dependencies: ["EZCore", "EZAgent", credentials, values],
            path: "Sources/EZ"),
        .executableTarget(name: "EZ", dependencies: ["EZApplication"], path: "Sources/EZEntry"),
        .target(
            name: "EZFixtureSupport", dependencies: ["EZApplication", "EZCore", values, tests],
            path: "Tests/Fixtures"),
        .executableTarget(
            name: "EZStateChecks", dependencies: fixtureDependencies + ["EZCheckSupport", credentials],
            path: "Tests/EZStateChecks"),
        .executableTarget(
            name: "EZServicesChecks", dependencies: fixtureDependencies, path: "Tests/Services"),
        .executableTarget(name: "EZUIChecks", dependencies: fixtureDependencies, path: "Tests/EZUIChecks"),
        .executableTarget(
            name: "EZSurfacePreview", dependencies: fixtureDependencies, path: "Tests/Previews"),
        .target(name: "EZCheckSupport", dependencies: ["EZCore", sqlite, tests], path: "Tests/Support"),
        .executableTarget(
            name: "EZChecks",
            dependencies: ["EZCore", "EZCheckSupport", values, credentials, tests, ownerTests],
            path: "Tests/EZChecks"),
    ],
    swiftLanguageModes: [.v5]
)
