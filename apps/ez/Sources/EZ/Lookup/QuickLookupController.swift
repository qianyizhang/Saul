import AppKit
import Carbon
import EZCore
import SaulNativeValues
import SwiftUI

@MainActor final class QuickLookupController: ObservableObject {
    static let shortcutDisplay = "⌃⌥Space"

    @Published private(set) var shortcutError: String?
    @Published private(set) var presentation = 0
    @Published private(set) var isVisible = false
    private let model: AppModel
    private var panel: QuickLookupPanel?
    private var resizedAnswer: UUID?
    private var lastLayout: QuickLookupLayout?
    private var hotKey: EventHotKeyRef?
    private var eventHandler: EventHandlerRef?
    private var keyMonitor: Any?
    private var openMain: (() -> Void)?
    private var started = false
    private var selectionTask: Task<Void, Never>?

    init(model: AppModel) { self.model = model }

    func setOpenMain(_ openMain: @escaping () -> Void) { self.openMain = openMain }

    func start() {
        guard !started else { return }
        started = true
        installKeyMonitor()
        var type = EventTypeSpec(
            eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        let status = InstallEventHandler(
            GetApplicationEventTarget(),
            { _, event, context in
                guard let event, let context else { return OSStatus(eventNotHandledErr) }
                var id = EventHotKeyID()
                let status = GetEventParameter(
                    event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID),
                    nil, MemoryLayout<EventHotKeyID>.size, nil, &id)
                guard status == noErr, id.signature == 0x455A_514C, id.id == 1 else {
                    return OSStatus(eventNotHandledErr)
                }
                // Application event handlers run on the main event loop.
                MainActor.assumeIsolated {
                    Unmanaged<QuickLookupController>.fromOpaque(context).takeUnretainedValue().toggle()
                }
                return noErr
            }, 1, &type, Unmanaged.passUnretained(self).toOpaque(), &eventHandler)
        guard status == noErr else {
            shortcutError =
                "Could not enable \(Self.shortcutDisplay) (\(status)). Use Quick Lookup in the menu bar."
            return
        }
        let registration = RegisterEventHotKey(
            UInt32(kVK_Space), UInt32(controlKey | optionKey),
            EventHotKeyID(signature: 0x455A_514C, id: 1), GetApplicationEventTarget(), 0, &hotKey)
        if registration != noErr {
            shortcutError =
                "\(Self.shortcutDisplay) is unavailable (\(registration)). It may be in use by another app. Use Quick Lookup in the menu bar."
        }
    }

    func toggle() {
        if panel?.isVisible == true && panel?.isKeyWindow == true { hide() } else { showFreshLookup() }
    }

    func showFreshLookup() {
        let source = NSWorkspace.shared.frontmostApplication
        newQuery()
        show()
        guard model.allowsExternalServices, !model.lookup.busy,
            !model.signingIn,
            !model.showSettings, SelectedTextCapture.isAllowed,
            let source, source.processIdentifier != ProcessInfo.processInfo.processIdentifier
        else { return }
        let revision = model.lookup.draftRevision
        selectionTask = Task { [weak self] in
            let text = await SelectedTextCapture.read(from: source.processIdentifier)
            guard !Task.isCancelled, let self, self.isVisible,
                self.model.lookup.draftRevision == revision
            else { return }
            self.model.lookup.fillQuickLookupSelection(text)
        }
    }

    func show() {
        installKeyMonitor()
        if panel == nil {
            let panel = QuickLookupPanel(
                contentRect: NSRect(
                    x: 0, y: 0, width: QuickLookupLayout.defaultWidth, height: QuickLookupLayout.initialHeight
                ),
                styleMask: [.titled, .fullSizeContentView, .nonactivatingPanel, .resizable],
                backing: .buffered, defer: false)
            panel.title = "EZ Quick Lookup"
            panel.titleVisibility = .hidden
            panel.titlebarAppearsTransparent = true
            panel.standardWindowButton(.closeButton)?.isHidden = true
            panel.standardWindowButton(.miniaturizeButton)?.isHidden = true
            panel.standardWindowButton(.zoomButton)?.isHidden = true
            panel.level = .floating
            panel.isFloatingPanel = true
            panel.hidesOnDeactivate = false
            panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
            panel.isReleasedWhenClosed = false
            panel.delegate = panel
            panel.onManualResize = { [weak self] in
                self?.resizedAnswer = self?.model.lookup.selectedEntry?.id
            }
            self.panel = panel
            let host = NSHostingView(
                rootView: QuickLookupView(model: model, lookup: model.lookup, controller: self))
            // A root NSHostingView writes its own window constraints on each layout
            // pass. Embed it so the panel keeps the measured, screen-clamped minimum.
            host.sizingOptions = []
            if let content = panel.contentView {
                host.frame = content.bounds
                host.autoresizingMask = [.width, .height]
                content.addSubview(host)
            }
        }
        guard let panel else { return }
        if !panel.isVisible {
            let screen =
                NSScreen.screens.first { NSMouseInRect(NSEvent.mouseLocation, $0.frame, false) }
                ?? NSScreen.main
            let layout = lastLayout ?? QuickLookupLayout(height: 0, readerHeight: nil, showsInputs: true)
            apply(layout, to: panel, on: screen, center: true)
        }
        isVisible = true
        panel.makeKeyAndOrderFront(nil)
        presentation += 1
    }

    private func installKeyMonitor() {
        guard keyMonitor == nil else { return }
        keyMonitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
            let handled = MainActor.assumeIsolated { self?.handleKey(event) ?? false }
            return handled ? nil : event
        }
    }

    private func handleKey(_ event: NSEvent) -> Bool {
        guard let window = NSApp.keyWindow, !model.showSettings,
            window.attachedSheet == nil, NSApp.modalWindow == nil, !ChoiceAnchor.hasOpenChooser
        else { return false }
        let binding = LookupKeyBinding(event: event)
        if window === panel {
            if (event.keyCode == 53 && binding.modifiers == 0)
                || binding == LookupKeyBinding(key: "w")
            {
                hide()
                return true
            }
            if binding == LookupKeyBinding(key: ",") {
                showMain(settings: true)
                return true
            }
        }
        guard
            let command = LookupCommand.allCases.first(where: {
                model.shortcuts.binding(for: $0) != .unassigned
                    && model.shortcuts.binding(for: $0) == binding
            })
        else { return false }
        guard !event.isARepeat else { return true }
        perform(command)
        return true
    }

    func perform(_ command: LookupCommand) {
        if command == .newLookup { newQuery() } else { model.lookup.performLookupCommand(command) }
    }

    func hide() {
        selectionTask?.cancel()
        ChoiceAnchor.dismissChooser(in: panel)
        isVisible = false
        panel?.orderOut(nil)
    }

    func resizeContent(_ layout: QuickLookupLayout) {
        guard let panel else { return }
        apply(layout, to: panel, on: panel.screen ?? NSScreen.main)
        lastLayout = layout
    }

    private func apply(
        _ layout: QuickLookupLayout, to panel: NSPanel, on screen: NSScreen?, center: Bool = false
    ) {
        let sizing = layout.resolve(
            current: panel.contentRect(forFrameRect: panel.frame),
            display: screen.map { panel.contentRect(forFrameRect: $0.visibleFrame) },
            previous: lastLayout, center: center,
            manuallyResized: resizedAnswer != nil && resizedAnswer == model.lookup.selection)
        panel.contentMinSize = sizing.minimum
        let frame = panel.frameRect(forContentRect: sizing.frame)
        if panel.frame != frame { panel.setFrame(frame, display: true) }
    }

    func newQuery() {
        selectionTask?.cancel()
        guard model.lookup.commandEnabled(.newLookup) else { return }
        model.lookup.newQuery()
        presentation += 1
    }

    func showMain(settings: Bool = false, section: SettingsSection = .actions) {
        hide()
        openMain?()
        NSApp.activate(ignoringOtherApps: true)
        if settings { model.openSettings(section) }
    }

    func shutdown() {
        selectionTask?.cancel()
        if let hotKey { UnregisterEventHotKey(hotKey) }
        if let eventHandler { RemoveEventHandler(eventHandler) }
        if let keyMonitor { NSEvent.removeMonitor(keyMonitor) }
        hotKey = nil
        eventHandler = nil
        keyMonitor = nil
        panel?.orderOut(nil)
        panel?.contentView = nil
        panel = nil
        lastLayout = nil
    }
}

private final class QuickLookupPanel: NSPanel, NSWindowDelegate {
    var onManualResize: (() -> Void)?
    func windowDidEndLiveResize(_ notification: Notification) { onManualResize?() }
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }
}
