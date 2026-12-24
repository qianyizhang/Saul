import AppKit
import SaulTestSupport
import SwiftUI

@testable import EZApplication
@testable import EZFixtureSupport

/// Measure foreground bounds in points. Comparing siblings tolerates changes to glyphs, colors
/// and backing scale without storing screenshots or adding measurement hooks to the app.
@MainActor private struct RenderedLayout {
    let bitmap: NSBitmapImageRep
    let scale: CGFloat
    let background: CGFloat

    init(_ view: some View, size: CGSize, scheme: ColorScheme) throws {
        _ = NSApplication.shared
        let bounds = CGRect(origin: .zero, size: size)
        let host = NSHostingView(
            rootView: view.frame(width: size.width, height: size.height)
                .background(Color(nsColor: .windowBackgroundColor)).environment(\.colorScheme, scheme))
        let window = NSWindow(contentRect: bounds, styleMask: .borderless, backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        defer { window.close() }
        window.appearance = NSAppearance(named: scheme == .dark ? .darkAqua : .aqua)
        host.appearance = window.appearance
        window.contentView = host
        host.layoutSubtreeIfNeeded()
        guard let image = host.bitmapImageRepForCachingDisplay(in: bounds) else {
            throw CheckFailure("No Settings image")
        }
        host.cacheDisplay(in: bounds, to: image)
        bitmap = image
        scale = CGFloat(image.pixelsWide) / size.width
        guard let sample = image.colorAt(x: 1, y: 1)?.usingColorSpace(.sRGB) else {
            throw CheckFailure("Cannot sample the window background")
        }
        background = sample.brightnessComponent
    }

    func ink(in area: CGRect, named name: String, contrast: CGFloat = 0.075) throws -> CGRect {
        var result = CGRect.null
        for y in Int(area.minY * scale)..<Int(area.maxY * scale) {
            for x in Int(area.minX * scale)..<Int(area.maxX * scale) {
                guard let color = bitmap.colorAt(x: x, y: y)?.usingColorSpace(.sRGB),
                    abs(color.brightnessComponent - background) > contrast
                else { continue }
                result = result.union(CGRect(x: x, y: y, width: 1, height: 1))
            }
        }
        guard !result.isNull else { throw CheckFailure("No visible \(name) in \(area)") }
        return result.applying(.init(scaleX: 1 / scale, y: 1 / scale))
    }
}

private func expectAligned(_ name: String, _ positions: [CGFloat], tolerance: CGFloat = 2) throws {
    guard let low = positions.min(), let high = positions.max(), positions.count > 1 else {
        throw CheckFailure("Missing measurements for \(name)")
    }
    try expect(high - low <= tolerance, "Misaligned \(name) in points: \(positions)")
}

@MainActor func settingsLayoutChecks() -> [CheckCase] {
    [ColorScheme.light, .dark].flatMap { scheme in
        [true, false].map { minimum in
            CheckCase("layout: Preferences columns in \(scheme), Min Mode \(minimum)") { directory in
                let model = fixtureModel(directory: directory, includesLibrary: true)
                defer { model.shutdown() }
                model.agents = AgentAccess(model: model, home: directory) { _ in }
                model.minimumMode = minimum
                model.settingsSection = .preferences
                let image = try RenderedLayout(
                    SettingsView(model: model), size: CGSize(width: 880, height: 720), scheme: scheme)
                // Generous search regions around the four rows, excluding their dividers.
                var icons: [CGFloat] = []
                var labels: [CGFloat] = []
                var controls: [CGFloat] = []
                for (index, name) in ["Min Mode", "History file", "Shortcuts", "Agent access"].enumerated() {
                    let y = CGFloat(167 + 57 * index)
                    let icon = try image.ink(
                        in: CGRect(x: 161, y: y - 22, width: 44, height: 44), named: "\(name) icon")
                    let label = try image.ink(
                        in: CGRect(x: 205, y: y - 22, width: 125, height: 44), named: name)
                    let control = try image.ink(
                        in: CGRect(x: 665, y: y - 22, width: 52, height: 44), named: "\(name) control")
                    icons.append(icon.midX)
                    labels.append(label.minX)
                    controls.append(control.midX)
                    try expect(
                        abs(icon.midY - label.midY) <= 3.5 && abs(control.midY - label.midY) <= 3.5,
                        "\(name) row is not centered")
                }
                try expectAligned("label starts", labels)
                try expectAligned("icon centers", icons)
                try expectAligned("control centers", controls)

                let titles = try SettingsSection.allCases.enumerated().map { index, section in
                    try image.ink(
                        in: CGRect(x: 197 + 124 * index, y: 18, width: 114, height: 24),
                        named: section.title, contrast: 0.25)
                }
                try expectAligned("section title centers", titles.map(\.midY))
                try expectAligned(
                    "section spacing", zip(titles, titles.dropFirst()).map { $1.midX - $0.midX }, tolerance: 3
                )
            }
        }
    }
}
