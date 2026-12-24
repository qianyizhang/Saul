import AppKit
import EZCore
import SaulNativeValues
import SwiftUI

struct InputOutputInspector: View {
    // Keep small literal blocks inline. Bound large payloads by encoded size
    // so the reader can offer native Find without laying out the whole block.
    static let inlineByteLimit = 4_000
    static func needsFindBar(_ text: String) -> Bool { text.utf8.count > inlineByteLimit }

    let entry: HistoryEntry

    private var inputNames: [String] {
        guard let values = entry.inputValues else { return [] }
        let fields = entry.actionSnapshot.flatMap { try? PromptTemplate($0.template).fields }
        return fields ?? values.keys.sorted()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let instructions = entry.instructions, !instructions.isEmpty {
                InspectionTextBlock(label: "Instructions", text: instructions)
            } else if entry.instructions == nil && entry.capability == .write {
                Text(
                    "Legacy instructions were not saved with this lookup. The exact instruction text is unavailable."
                )
                .font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
            }
            if let image = entry.inputImage {
                MetadataRow("Input image", value: "\(image.name) · \(image.mediaType)")
            }
            if let source = entry.sourceText, source != entry.query {
                InspectionTextBlock(label: "Selected text", text: source)
            }
            ForEach(inputNames, id: \.self) { name in
                if let value = entry.inputValues?[name], value != entry.query {
                    InspectionTextBlock(label: "Input · \(name)", text: value)
                }
            }
            InspectionTextBlock(
                label: entry.capability == .draw ? "Image prompt" : "Prompt · user", text: entry.query)
            if entry.capability == .draw {
                Text(
                    entry.hasImage
                        ? "Response · \(entry.imageOptions.outputFormat.uppercased()) image"
                        : "No image returned."
                ).font(
                    AppStyle.caption)
            } else {
                InspectionTextBlock(label: "Response · raw text", text: entry.response)
            }
        }
        .font(AppStyle.caption)
        .textSelection(.enabled)

    }
}

private struct InspectionTextBlock: View {
    let label: String
    let text: String

    @State private var findRequest = 0
    private var usesFindBar: Bool { InputOutputInspector.needsFindBar(text) }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(label).font(AppStyle.control).foregroundStyle(AppStyle.secondaryText)
                Spacer()
                if usesFindBar {
                    CommandButton(native: .search, "Find in \(label)", caption: "Find…") { findRequest += 1 }
                        .buttonStyle(.borderless)
                }
                CopyButton(text: text, title: "Copy \(label)")
            }
            if text.isEmpty {
                Text("No text recorded.").font(AppStyle.caption).foregroundStyle(AppStyle.secondaryText)
            } else if usesFindBar {
                SearchableInspectionText(text: text, label: label, findRequest: findRequest).frame(
                    height: 200)
            } else {
                Text(verbatim: text)
                    .font(AppStyle.body)
                    .foregroundStyle(.primary)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .textSelection(.enabled)
            }
        }
        .accessibilityElement(children: .contain)
    }
}

/// NSTextView provides literal selection and the native Find bar inside one bounded section.
private struct SearchableInspectionText: NSViewRepresentable {
    let text: String
    let label: String

    let findRequest: Int
    final class Coordinator { var lastRequest = 0 }
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeNSView(context: Context) -> NSScrollView {
        let scroll = NSTextView.scrollableTextView()
        guard let view = scroll.documentView as? NSTextView else { return scroll }
        view.isEditable = false
        view.isRichText = false
        view.usesFindBar = true
        view.isIncrementalSearchingEnabled = true
        view.drawsBackground = false
        scroll.drawsBackground = false
        view.font = .systemFont(ofSize: DesignTokens.bodySize)
        view.textContainer?.lineFragmentPadding = 0
        return scroll
    }
    func updateNSView(_ scroll: NSScrollView, context: Context) {
        guard let view = scroll.documentView as? NSTextView else { return }
        if view.string != text { view.string = text }
        view.setAccessibilityLabel(label)
        if context.coordinator.lastRequest != findRequest {
            context.coordinator.lastRequest = findRequest
            view.window?.makeFirstResponder(view)
            let item = NSMenuItem()
            item.tag = NSTextFinder.Action.showFindInterface.rawValue
            view.performTextFinderAction(item)
        }
    }
}
