import Foundation
import SaulTestSupport

@testable import EZApplication

private struct PresentationFixture: Decodable {
    struct Status: Decodable {
        let state: String
        let label: String
        let tone: String
    }

    struct Option: Decodable {
        let kind: String
        let value: String
        let label: String
    }

    struct Seconds: Decodable {
        let value: Double?
        let label: String
    }

    struct Tier: Decodable {
        let value: String?
        let requested: String
        let served: String
    }

    let statuses: [Status]
    let options: [Option]
    let seconds: [Seconds]
    let tiers: [Tier]
}

@MainActor func presentationStateChecks() -> [CheckCase] {
    [
        CheckCase("state: presentation matches shared statuses, options, times and tiers") { _ in
            let fixture = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
                .appendingPathComponent("../../../../contracts/fixtures/presentation.json")
                .standardizedFileURL
            let data = try Data(contentsOf: fixture)
            let examples = try JSONDecoder().decode(PresentationFixture.self, from: data)
            for row in examples.statuses {
                let presentation = Presentation.status(row.state)
                try expectEqual(presentation?.label, row.label, "Status label for \(row.state)")
                try expectEqual(
                    presentation.map { String(describing: $0.tone) }, row.tone,
                    "Status tone for \(row.state)")
            }
            try expectEqual(
                Presentation.status("pending")?.label, Presentation.status("running")?.label,
                "Native pending label")
            let options: [String: PresentationOption] = [
                "capability": .capability, "effort": .effort, "outputFormat": .outputFormat,
                "imageSize": .imageSize,
                "imageQuality": .imageQuality, "voice": .voice,
            ]
            for row in examples.options {
                guard let kind = options[row.kind] else { throw CheckFailure("Unknown option \(row.kind)") }
                try expectEqual(
                    Presentation.formatOption(row.value, as: kind), row.label, "Option \(row.kind)")
            }
            for row in examples.seconds {
                try expectEqual(Presentation.seconds(row.value), row.label, "Observed duration")
            }
            for row in examples.tiers {
                try expectEqual(Presentation.requestedSpeed(row.value), row.requested, "Requested speed")
                try expectEqual(Presentation.servedTier(row.value), row.served, "Served tier")
            }
        }
    ]
}
