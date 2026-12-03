import EZCore
import SaulNativeValues
import SwiftUI

struct RetryAttemptNotice: View {
    @ObservedObject var lookup: LookupSession
    let entry: HistoryEntry
    var onReview: () -> Void = {}

    var body: some View {
        if entry.isRetryable {
            VStack(alignment: .leading, spacing: 8) {
                if lookup.retryPreparingID == entry.id {
                    HStack {
                        ProgressView().controlSize(.small)
                        Text("Loading saved input image…")
                        Button {
                            lookup.stop()
                        } label: {
                            ControlLabel(symbol: .stop, iconOnly: false)
                        }
                    }
                } else {
                    Button {
                        lookup.retry(entry.id)
                    } label: {
                        ControlLabel(
                            symbol: .retry, title: "Retry same request",
                            iconOnly: false, showsIconWithTitle: true)
                    }
                    .disabled(!lookup.canRetry(entry))
                    .help("Start a new request with the original inputs and preset")
                }
                if let failure = lookup.retryFailure, failure.entryID == entry.id {
                    AppNotice(message: failure.message, tone: .danger)
                    Button("Review request") {
                        lookup.reuse(entry)
                        lookup.showsMainComposer = true
                        onReview()
                    }.disabled(!lookup.canRetry(entry))
                }
            }.font(AppStyle.caption).controlSize(.small)
        }
    }
}
