import EZCore
import SaulNativeValues
import SwiftUI

/// Keeps observed values, including zero, available to Details and the Standard footer.
struct RecordedLookupMetrics {
    struct Fact: Identifiable, Equatable {
        let label: String
        let value: String
        var id: String { label }
    }

    let tokens: [Fact]
    let timing: [Fact]
    let throughput: Fact?
    var isEmpty: Bool { tokens.isEmpty && timing.isEmpty && throughput == nil }

    init(entry: HistoryEntry) {
        let metrics = entry.metrics
        let total = Self.observed(metrics?.durationSeconds) ?? Self.observed(entry.durationSeconds)
        if entry.capability == .write {
            let answer =
                Self.count("Answer", metrics?.responseTokens)
                ?? Self.count("Output", metrics?.outputTokens)
            tokens = [
                Self.count("Input", metrics?.inputTokens),
                Self.count("Thinking", metrics?.reasoningTokens),
                answer,
            ].compactMap { $0 }
            timing = [
                Self.time("First text", metrics?.timeToFirstTokenSeconds), Self.time("Total time", total),
            ]
            .compactMap { $0 }
            throughput = Self.observed(metrics?.tokensPerSecond).map {
                Fact(label: "Answer speed", value: String(format: "%.1f tokens/s", $0))
            }
        } else {
            tokens = []
            timing = [Self.time("Total time", total)].compactMap { $0 }
            throughput = nil
        }
    }

    private static func observed(_ value: Double?) -> Double? {
        guard let value, value.isFinite, value >= 0 else { return nil }
        return value
    }

    private static func count(_ label: String, _ value: Int?) -> Fact? {
        guard let value, value >= 0 else { return nil }
        return Fact(label: label, value: value.formatted())
    }

    private static func time(_ label: String, _ value: Double?) -> Fact? {
        observed(value).map { Fact(label: label, value: Presentation.seconds($0)) }
    }
}

/// Optional footer when the quieter reading presentation is disabled.
struct LookupStatusLine: View {
    let entry: HistoryEntry

    var body: some View {
        let timing = RecordedLookupMetrics(entry: entry).timing
        if !timing.isEmpty {
            Divider()
            Text(timing.map { "\($0.label): \($0.value)" }.joined(separator: " · "))
                .font(AppStyle.caption.monospacedDigit())
                .foregroundStyle(AppStyle.secondaryText)
                .frame(maxWidth: .infinity, alignment: .leading)
                .fixedSize(horizontal: false, vertical: true)
                .textSelection(.enabled)
                .help("Observed request times. First text includes network time and thinking.")
        }
    }
}

/// Exact recorded facts, shared by both reading surfaces.
struct LookupDetails: View {
    let entry: HistoryEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(spacing: 8) {
                MetadataRow("Action", value: entry.actionName)
                if let preset = entry.presetSnapshot {
                    MetadataRow("Model Preset", value: preset.name)
                }
                if let connection = entry.connectionSnapshot {
                    MetadataRow("Connection", value: connection.name)
                    MetadataRow("Provider", value: connection.providerDisplayName)
                }
                MetadataRow(
                    "Capability", value: Presentation.formatOption(entry.capability.rawValue, as: .capability)
                )
                MetadataRow("Model", value: entry.model)
                if entry.status == "completed", let status = Presentation.status(entry.status) {
                    MetadataRow("Status", value: status.label)
                }
                if entry.usesWebSearch {
                    MetadataRow(
                        "Web search",
                        value: entry.webSearchCompleted == true ? "Completed" : "Required · not completed")
                }
                if let image = entry.inputImage { MetadataRow("Input image", value: image.name) }
                if entry.capability == .draw {
                    MetadataRow(
                        "Output format",
                        value: Presentation.formatOption(entry.imageOptions.outputFormat, as: .outputFormat))
                    MetadataRow(
                        "Size", value: Presentation.formatOption(entry.imageOptions.size, as: .imageSize))
                    MetadataRow(
                        "Quality",
                        value: Presentation.formatOption(entry.imageOptions.quality, as: .imageQuality))
                } else {
                    MetadataRow("Effort", value: Presentation.formatOption(entry.effort, as: .effort))
                    MetadataRow(
                        "Requested speed", value: Presentation.requestedSpeed(entry.requestedServiceTier))
                    MetadataRow("Served tier", value: Presentation.servedTier(entry.actualServiceTier))
                }
            }
            let recorded = RecordedLookupMetrics(entry: entry)
            Divider()
            if recorded.isEmpty {
                Text("Metrics unavailable").font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
            } else {
                metricsGroup("Tokens", recorded.tokens)
                metricsGroup("Timing", recorded.timing)
                if let throughput = recorded.throughput {
                    MetadataRow(throughput.label, value: throughput.value)
                        .help("Answer tokens per second after first text.")
                }
            }
            MetadataRow("Created", value: entry.createdAt.formatted(date: .abbreviated, time: .shortened))
        }
        .textSelection(.enabled)
        .frame(maxWidth: 420, alignment: .leading)
    }

    @ViewBuilder private func metricsGroup(_ title: String, _ facts: [RecordedLookupMetrics.Fact])
        -> some View
    {
        if !facts.isEmpty {
            Text(title).font(AppStyle.caption.weight(.semibold)).accessibilityAddTraits(.isHeader)
            HStack(alignment: .top, spacing: 12) {
                ForEach(facts) { fact in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(fact.label).font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                        Text(fact.value).font(AppStyle.control.monospacedDigit())
                            .fixedSize(horizontal: false, vertical: true)
                    }.frame(maxWidth: .infinity, alignment: .leading)
                        .accessibilityElement(children: .combine)
                }
            }
        }
    }
}
