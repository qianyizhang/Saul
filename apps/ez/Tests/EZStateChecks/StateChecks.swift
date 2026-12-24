import Foundation
import SaulTestSupport

@testable import EZApplication

@main struct StateChecks {
    @MainActor static func main() async {
        exit(
            await CheckRunner.run(
                agentChecks() + recipeStateChecks() + historyStateChecks() + historyPagingStateChecks()
                    + presentationStateChecks() + settingsLayoutChecks()
                    + configurationStateChecks()
                    + shortcutStateChecks() + selectedTextChecks() + quickLookupStateChecks()
                    + connectionSetupStateChecks() + connectionEditorStateChecks()
                    + attemptStateChecks() + illustrationStateChecks()
                    + searchImageStateChecks()))
    }
}
