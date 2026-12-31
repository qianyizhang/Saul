import Foundation

struct Rule {
    let pattern: String
    let except: String?
    let message: String
}

let source = URL(fileURLWithPath: CommandLine.arguments.dropFirst().first ?? "Sources/EZ", isDirectory: true)
let palette =
    "accentColor|black|blue|brown|cyan|gray|green|indigo|mint|orange|pink|purple|red|teal|white|yellow"
let colorModifiers = "background|fill|foregroundColor|foregroundStyle|stroke|strokeBorder|tint"
let textFont = #"\.font\(\s*AppStyle\.(?:control|caption|body)\s*\)"#
let secondary = #"\.foreground(?:Style|Color)\(\s*\.secondary\s*\)"#
let rules = [
    Rule(
        pattern: #"\.(?:system\(\s*size|systemFont\(\s*ofSize):\s*\d"#, except: nil,
        message: "Use a type size from AppStyle or DesignTokens, or a native symbol style."),
    Rule(
        pattern:
            #"ControlLabel\(\s*symbol:\s*(?:section\.symbol|item\.symbol|\.(?:minMode|run|stop|save|inspect|actions|models|connections|preferences))\s*,[^)]*?iconOnly:\s*(?!\s*false\b)\S+"#,
        except: nil, message: "Keep destination, preference and consequential command labels visible."),
    Rule(
        pattern:
            #""[^"\n]*(?:Settings\s*→\s*(?:Overview|Shortcuts)|Preferences\s*→\s*Credential helper|Models & Actions|Switching actions clears the draft)"#,
        except: nil, message: "Use current Settings routes and draft behavior from docs/surfaces.md."),
    Rule(
        pattern:
            #"\b(?:Text|Button|Label|Toggle|DisclosureGroup|controlHint|accessibilityLabel)\(\s*"(?:Recipe|Recipes|Quick Look)\b"#,
        except: nil,
        message: "Use Action and Quick Lookup in visible controls. Keep stored identifiers stable."),
    Rule(
        pattern: #"\#(textFont)\s*\#(secondary)|\#(secondary)\s*\#(textFont)"#,
        except: nil, message: "Use AppStyle.secondaryText for readable text in both appearances."),
    Rule(
        pattern:
            #"\bColor\.(?:\#(palette))\b|\.(?:\#(colorModifiers))\(\s*(?:[\w.]+,\s*)*\.(?:\#(palette))\b"#,
        except: "DesignTokens.swift", message: "Use a semantic color role from DesignTokens or AppStyle."),
    Rule(
        pattern: #"Image\(\s*systemName:|systemImage:\s*""#, except: "NativeSymbol.swift",
        message: "Use ControlLabel for shared symbols or NativeSymbol for macOS chrome."),
    Rule(
        pattern: #"\.font\(\s*\.(caption|headline)\b"#, except: nil,
        message: "Use a typography role from AppStyle."),
]
guard let files = FileManager.default.enumerator(at: source, includingPropertiesForKeys: nil) else {
    throw CocoaError(.fileReadNoSuchFile)
}
var failures = 0
for case let file as URL in files where file.pathExtension == "swift" {
    let contents = try String(contentsOf: file, encoding: .utf8)
    for rule in rules where rule.except != file.lastPathComponent {
        let regex = try NSRegularExpression(pattern: rule.pattern)
        for match in regex.matches(in: contents, range: NSRange(contents.startIndex..., in: contents)) {
            guard let range = Range(match.range, in: contents) else { continue }
            let line = contents[..<range.lowerBound].reduce(1) { $1 == "\n" ? $0 + 1 : $0 }
            FileHandle.standardError.write(Data("\(file.path):\(line): error: \(rule.message)\n".utf8))
            failures += 1
        }
    }
}
exit(failures == 0 ? 0 : 1)
