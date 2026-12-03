import SwiftUI

/// Shared glyphs keep their complete names even when the visible title is omitted.
struct ControlLabel: View {
    let symbol: ControlSymbol
    var title: String? = nil
    var iconOnly = true
    var showsIconWithTitle = false
    var body: some View {
        if iconOnly {
            Label(title ?? symbol.label, systemImage: symbol.systemImage).labelStyle(.iconOnly)
        } else if showsIconWithTitle {
            Label(title ?? symbol.label, systemImage: symbol.systemImage).labelStyle(.titleAndIcon)
        } else {
            Text(title ?? symbol.label)
        }
    }
}
