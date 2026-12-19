import EZCore
import SaulNativeValues
import SwiftUI

/// Shared reading treatment for the main window and Quick Lookup.
struct LookupAnswerText: View {
    let entry: HistoryEntry
    let activity: ResponseActivity?
    var compact = false
    var showsQuery: Bool
    var imageData: Data?
    var imageLoading = false
    var comparison: SpellingComparison?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var playing: Bool?

    var body: some View {
        if entry.capability == .draw {
            VStack(alignment: .leading, spacing: 16) {
                if showsQuery {
                    DisclosureGroup("Context") {
                        Text(entry.displayQuery).font(AppStyle.body).lineSpacing(5)
                            .textSelection(.enabled).padding(.top, 8)
                    }.font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                }
                if let data = imageData, let image = NSImage(data: data) {
                    AnimatedOutputImage(image: image, playing: playing ?? !reduceMotion)
                        .aspectRatio(image.size.width / max(1, image.size.height), contentMode: .fit).frame(
                            maxWidth: .infinity, maxHeight: compact ? 360 : 640
                        )
                        .accessibilityLabel("Generated image")
                    if data.starts(with: Array("GIF8".utf8)) {
                        let isPlaying = playing ?? !reduceMotion
                        let label = isPlaying ? "Pause animation" : "Play animation"
                        Button {
                            playing = !isPlaying
                        } label: {
                            ControlLabel(symbol: isPlaying ? .pause : .run, title: label)
                        }.buttonStyle(.borderless).help(label).accessibilityLabel(label)
                    }
                } else if entry.status == "pending" {
                    Text("Drawing…").foregroundStyle(.secondary)
                } else if imageLoading {
                    Text("Loading image…").foregroundStyle(.secondary)
                } else if entry.hasImage {
                    AppNotice(message: "The saved image is unavailable.", tone: .warning)
                }
            }
        } else if let comparison {
            SpellingComparisonView(comparison: comparison, compact: compact)
        } else {
            VStack(alignment: .leading, spacing: 16) {
                if showsQuery {
                    if entry.displayQuery.count > 120 || entry.displayQuery.contains("\n") {
                        DisclosureGroup("Original text") {
                            Text(entry.displayQuery).font(AppStyle.body).lineSpacing(5)
                                .textSelection(.enabled).padding(.top, 8)
                        }.font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
                    } else {
                        Text(entry.displayQuery)
                            .font(compact ? .system(size: 18, weight: .medium) : AppStyle.subject)
                            .textSelection(.enabled)
                    }
                }
                if entry.response.isEmpty && entry.status == "pending" {
                    Text(
                        activity == .searching
                            ? "Searching…" : activity == .thinking ? "Thinking…" : "Waiting for answer…"
                    )
                    .foregroundStyle(.secondary)
                } else {
                    AnswerMarkdown(
                        text: entry.citedResponse,
                        pronunciationEnabled:
                            entry.status == "completed" && entry.sourceID == nil
                            && entry.mode != .spelling && !entry.usesWebSearch
                    )
                    .id(entry.id)
                }
            }
        }
    }
}

private struct AnimatedOutputImage: NSViewRepresentable {
    let image: NSImage
    let playing: Bool
    func makeNSView(context: Context) -> NSImageView {
        let view = NSImageView()
        view.imageScaling = .scaleProportionallyUpOrDown
        view.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        view.setContentCompressionResistancePriority(.defaultLow, for: .vertical)
        return view
    }
    func updateNSView(_ view: NSImageView, context: Context) {
        if view.image !== image { view.image = image }
        view.animates = playing
    }
}

struct AnswerMarkdown: View {
    static let lineSpacing: CGFloat = 6
    let text: String
    var pronunciationEnabled = false
    @StateObject private var player = PronunciationPlayer()
    var body: some View {
        let answer =
            (try? AttributedString(
                markdown: text, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace)))
            ?? AttributedString(text)
        let matches = pronunciationEnabled && text.contains("/") ? Pronunciation.matches(in: answer) : []
        if matches.isEmpty {
            Text(answer).font(AppStyle.body).lineSpacing(Self.lineSpacing).textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            PronouncedAnswer(
                answer: answer, matches: matches, play: { [player] in player.play($0, language: $1) }
            )
            .frame(maxWidth: .infinity, alignment: .leading)
            .onDisappear { player.stop() }
            if player.unavailable {
                AppNotice(
                    message: "This English voice is unavailable. Add it in macOS Accessibility settings.",
                    tone: .warning)
            }
        }
    }
}

enum SpellingColumns {
    static let minimumWidth: CGFloat = 250
    static let gap = DesignTokens.spaceXl

    static func fit(in width: CGFloat) -> Bool {
        width >= minimumWidth * 2 + gap
    }
}

private struct SpellingComparisonView: View {
    let comparison: SpellingComparison
    let compact: Bool
    @State private var availableWidth: CGFloat = 0

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            if SpellingColumns.fit(in: availableWidth) {
                VStack(alignment: .leading, spacing: 20) {
                    HStack(alignment: .top, spacing: SpellingColumns.gap) {
                        columnHeader(original: true)
                        columnHeader(original: false)
                    }
                    ForEach(comparison.paragraphs.indices, id: \.self) { index in
                        let paragraph = comparison.paragraphs[index]
                        HStack(alignment: .top, spacing: SpellingColumns.gap) {
                            passage(paragraph.original, original: true)
                            passage(paragraph.corrected, original: false)
                        }
                    }
                }
            } else {
                VStack(alignment: .leading, spacing: 24) {
                    column(original: false)
                    DisclosureGroup("Original · compare changes") {
                        column(original: true).padding(.top, 12)
                    }.font(AppStyle.caption)
                }
            }
            if !comparison.highlightsAvailable {
                Text("Long passage · highlighting omitted").font(AppStyle.caption).foregroundStyle(
                    AppStyle.secondaryText)
            }
            if !comparison.notes.isEmpty {
                DisclosureGroup("Why these changes") {
                    AnswerMarkdown(text: comparison.notes).padding(.top, 8)
                }.font(AppStyle.caption)
            }
        }
        .onGeometryChange(for: CGFloat.self) {
            $0.size.width
        } action: {
            availableWidth = $0
        }
    }

    private func column(original: Bool) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            columnHeader(original: original)
            passage(original ? comparison.originalRuns : comparison.correctedRuns, original: original)
        }.frame(minWidth: 0, maxWidth: .infinity, alignment: .topLeading)
    }

    private func columnHeader(original: Bool) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                Text(original ? "Original" : "Corrected").font(AppStyle.heading)
                Spacer(minLength: 4)
                if comparison.highlightsAvailable {
                    Text(original ? "Removed" : "Added")
                        .strikethrough(original).underline(!original)
                        .font(AppStyle.caption).foregroundStyle(
                            original ? DesignTokens.danger : AppStyle.accent)
                }
            }
            Divider()
        }.frame(minWidth: 0, maxWidth: .infinity, alignment: .topLeading)
    }

    private func passage(_ runs: [SpellingComparison.Run], original: Bool) -> some View {
        Text(highlighted(runs, original: original))
            .font(AppStyle.body).lineSpacing(compact ? 4 : 6).textSelection(.enabled)
            .fixedSize(horizontal: false, vertical: true)
            .frame(minWidth: 0, maxWidth: .infinity, alignment: .topLeading)
    }

    private func highlighted(_ runs: [SpellingComparison.Run], original: Bool) -> AttributedString {
        var result = AttributedString()
        for run in runs {
            var fragment = AttributedString(run.text)
            if run.changed {
                fragment[AttributeScopes.SwiftUIAttributes.ForegroundColorAttribute.self] =
                    original ? DesignTokens.danger : AppStyle.accent
                fragment[AttributeScopes.SwiftUIAttributes.BackgroundColorAttribute.self] =
                    original ? DesignTokens.dangerWash : DesignTokens.wash
                if original {
                    fragment[AttributeScopes.SwiftUIAttributes.StrikethroughStyleAttribute.self] = .single
                } else {
                    fragment[AttributeScopes.SwiftUIAttributes.UnderlineStyleAttribute.self] = .single
                }
            }
            result.append(fragment)
        }
        return result
    }
}
