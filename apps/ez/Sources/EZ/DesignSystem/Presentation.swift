import Foundation
import SaulNativeValues

enum PresentationTone: String {
    case info, warning, danger
}

extension ConnectionDefinition {
    var providerDisplayName: String {
        if kind == .openAIAPI && endpoint != "https://api.openai.com/v1" { return "Custom endpoint" }
        return kind.name
    }
}

struct AttemptPresentationStatus: Equatable {
    let label: String
    let tone: PresentationTone

    init(_ label: String, _ tone: PresentationTone = .info) {
        self.label = label
        self.tone = tone
    }
}

enum PresentationOption: String {
    case effort, outputFormat, imageSize, imageQuality, voice, capability
}

enum Presentation {
    private static let savedStatus = AttemptPresentationStatus("Saved")

    static func saveState(_ state: String) -> AttemptPresentationStatus? {
        switch state {
        case "saved": savedStatus
        case "unsaved": AttemptPresentationStatus("Not saved", .danger)
        default: nil
        }
    }

    static func status(_ state: String) -> AttemptPresentationStatus? {
        switch state {
        case "queued": AttemptPresentationStatus("Waiting…")
        case "pending", "running": AttemptPresentationStatus("Running…")
        case "saving": AttemptPresentationStatus("Saving…")
        case "completed": savedStatus
        case "failed": AttemptPresentationStatus("Incomplete", .danger)
        case "interrupted": AttemptPresentationStatus("Interrupted", .warning)
        case "cancelled": AttemptPresentationStatus("Stopped", .warning)
        default: nil
        }
    }

    static func formatOption(_ value: String, as kind: PresentationOption) -> String {
        switch kind {
        case .outputFormat: value.uppercased()
        case .imageSize:
            value.range(of: #"^\d+x\d+$"#, options: .regularExpression) == nil
                ? optionTitle(value) : value.replacingOccurrences(of: "x", with: " × ")
        case .effort: value.isEmpty ? "Default" : optionTitle(value)
        case .imageQuality, .voice, .capability: optionTitle(value)
        }
    }

    private static func optionTitle(_ value: String) -> String {
        value.prefix(1).uppercased() + value.dropFirst()
    }

    static func seconds(_ value: Double?) -> String {
        guard let value, value.isFinite, value >= 0 else { return "—" }
        return String(format: "%.1f s", locale: Locale(identifier: "en_US_POSIX"), value)
    }

    static func requestedSpeed(_ tier: String?) -> String {
        switch tier?.lowercased() {
        case "priority", "fast": "Fast"
        case nil, "", "standard", "default": "Standard"
        case let tier?: tier.capitalized
        }
    }

    static func servedTier(_ tier: String?) -> String {
        guard let tier, !tier.isEmpty else { return "Not reported" }
        return tier.capitalized
    }
}
