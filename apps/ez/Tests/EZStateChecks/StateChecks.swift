import Foundation
import SaulTestSupport

@testable import EZApplication

@main struct StateChecks {
    @MainActor static func main() async {
        exit(
            await CheckRunner.run(
                recipeStateChecks() + historyStateChecks() + historyPagingStateChecks()
                    + presentationStateChecks()
                    + configurationStateChecks()
                    + shortcutStateChecks() + selectedTextChecks() + quickLookupStateChecks()
                    + connectionSetupStateChecks() + connectionEditorStateChecks()
                    + attemptStateChecks() + illustrationStateChecks()
                    + searchImageStateChecks()))
    }
}
