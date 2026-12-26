# Product behavior

Saul is a Chrome MV3 extension. See [Calls and summaries](calls.md) for pages
and PDFs, [annotations](annotations.md) for saved evidence and replies, and
[agent access](native-messaging.md) for sharing and platform support.

## Reading

| Goal                             | Outcome                                                                                                                                                                     |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Open an answer for selected text | The run button names the selected action and opens its card after acceptance, including saved reuse. Use the chevron to choose another action.                              |
| Repair an action on the page     | **Choose preset** opens the affected action in Settings. Save a compatible preset and choose **Selection** to return to the page. Choose another action to run immediately. |
| Repair a missing API key         | **Add API key** opens the endpoint profile used by the failed request. Save the repair and choose **Selection** to return to the page and retry.                            |
| Submit quietly                   | **Alt+Shift+E** or **Command/Ctrl+Enter** queues the selected or default action. Repeated keyboard requests stay quiet.                                                     |
| Return to a request              | Use the persistent marker, **View** from a completion notification, or **Alt+Shift+L** for the page list.                                                                   |
| Keep reading while work runs     | Card closure, refresh, navigation and tab closure leave work active while the extension runtime remains available. Completion never reopens the card.                       |
| Stop or continue                 | **Stop** cancels queued or running work and retains partial text. **Regenerate** and follow-ups create new attempts. Later failures preserve the last successful answer.    |
| Clear unread state               | Open the completed answer. Dismissing the notification leaves it unread.                                                                                                    |
| Mute errors                      | Mute error notifications in Settings or from a notification. Success notifications and inline errors stay visible.                                                          |

### Illustrate and reading activity

- **Image attempt** — Choose Illustrate and PNG/GIF in the selection widget. **Illustrate & open** starts the attempt. Existing libraries can add the starter under Settings → Actions.
- **Saved image** — Each attempt keeps its own image. Download preserves original bytes. GIF Play/Pause respects Reduce Motion. Reading an image leaves the request unchanged.
- **Activity** — [Answer divider](../assets/primitives.css) shows warning while waiting, green on a provider thinking signal and a static light under Reduce Motion. Retain its space. Clear the light at answer/refusal text. Active and failure status stay visible in both modes. The card announces completion through its accessible status.

### Page markers

- Saved passages restore on the same URL when quote context identifies one occurrence.
- Queries and hash routes remain part of page identity.
- Markers do not replace page text or intercept native links.
- Changed, missing, overlapping, or ambiguous text remains available in the page list and library.
- Shadow roots, frames, browser-restricted pages, and oversized text maps are outside the current capture surface.

### Explanation card

- The card uses the [shared reader controls](../../../contracts/presentation.md#history-reader).
  **Inspect** reveals the selected attempt's saved instructions,
  context fields, assembled user prompt and literal response text on one left edge. Each block can
  be selected or copied. History and past attempts use the same inspector. Status
  distinguishes prepared, completed and incomplete attempts. Missing older input
  is labelled unavailable. Inspection does not send another request.

- The card opens beside its source text. Drag its title to move it, use the arrow keys with the title focused, or click the title to choose a corner. Choose **Return to text** or reopen the explanation to anchor it again.
- Pin keeps the card open while interacting with the page.
- Concept terms expose notes on hover, focus, or click.
- **Simpler**, **Give an example**, and **Go deeper** retain the captured source context and include the previous explanation.
- **Follow up…** starts on one line and expands on focus or while it contains a draft. The accessible name is **Ask a follow-up**. Send or Command/Ctrl+Enter submits the draft with the saved source, earlier exchanges and the same model choices. The question appears with its answer, and earlier answers remain in Past attempts. Closing the card preserves the draft on the page. Stop or failure preserves the last successful answer. The **Regenerate** symbol starts a new attempt from the recorded request.
- When a question or conversation exceeds the [follow-up limits](../../../contracts/actions-and-attempts.md#follow-ups),
  Saul keeps the context intact and rejects the request.
- Copy reports clipboard failures rather than claiming success.

## History

Passages in the popup and workspace use the [shared History reader](../../../contracts/presentation.md#history-reader).
In the popup, open a title to read one passage. **Passages** returns to
the same search, bookmark filter, page and position. The workspace expands
the answer inline. Use **Details** or **Inspect** next to the answer.
**Answer** or Escape returns to the text. Find earlier attempts and Delete under **More**.

Right-click an article and choose **Save & deep dive** to save its link in
**History → Deep dives** and send your instruction and the article URL from a
new background tab in the current Chrome profile. Sign in to ChatGPT in that
profile for automatic sending. Edit the reusable instruction under **Settings →
Preferences → Deep dives**. **Save instruction** applies that edit separately
from the main Settings draft. Closing with changes asks before discarding the instruction. A repeated action on the same URL reuses its record.

The saved chat link appears after Saul sees the matching user message in a
ChatGPT conversation with a stable URL. If the composer needs help, open the
ChatGPT tab and send manually. If delivery is unconfirmed, check that tab before
sending again. Saul keeps the saved article and any confirmed chat link in the
Chrome profile. Removing the saved entry in Saul leaves the chat in ChatGPT.

- **Find saved work** — The popup opens to History. Search selected text, answers, notes, titles and URLs. Bookmark, paginate or reopen the source.
- **Export Library** — Download visible Library history as Markdown, including retained attempts and incomplete labels. Export ignores the search and bookmark filter.
- **Recently deleted** — Restore or delete permanently. **Move all…** confirms a reversible move of visible Library records across both apps. Stop active work before deletion.
- **Reuse** — [Shared History](../../../contracts/history.md) requires the storage helper even for API providers and survives profile removal. Saul identifies reused results. **Run again** captures a new request. **Regenerate** uses the frozen request.

## Settings and models

**Actions** opens first. Toggles and selections save immediately. Editors use
**Save** and **Cancel**. Resolve pending edits before removing an Action or preset.

| Section             | What to change                                                                                                                                                                                                                                                           |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Actions → Selection | Choose the default Action and its Model Preset. Open a row to edit instructions. Explain, Lookup and Nudge are editable starters.                                                                                                                                        |
| Actions → Page      | Choose a page Action, summary preset and PDF processing. [Customize Scripts](custom-actions.md) requires review and **Save and select**.                                                                                                                                 |
| Models              | Bind a [Model Preset](../../../contracts/configuration.md#connections-and-presets) to a connection, capability and options. The default Action’s preset is marked. Inspecting it leaves the account and defaults intact. [Speak preview](chatgpt-plan.md#speech-preview) |
| Connections         | Set up a [ChatGPT plan](chatgpt-plan.md) or API connection. Use the row menu to rename, move presets or delete an unused connection.                                                                                                                                     |
| Preferences         | Manage Access, [shortcuts](../../../design/keyboard.md#saul) and [Min Mode](../../../DESIGN.md#min-mode). Check version and build here. Changes update open surfaces independently of configuration drafts. The board keeps its own mode.                                |

### Text Actions

With a shared Write preset, new text Actions are shared with EZ. Use **Add local**
for Saul only. **Copy to Shared** keeps the original. [Shared Actions](../../../contracts/actions-and-attempts.md#action-preparation)
accept only `{{text}}` as a template field. Instructions set the response language.
Extra selection context starts off.

Local templates require `{{text}}` and also accept `{{context}}`, `{{page title}}`,
`{{page url}}`, `{{heading}}` and `{{paragraph}}`. Language and context changes
affect new requests.

### Browser API profiles

Manage endpoints and keys under **Connections → Browser API profiles**.
Changing the endpoint origin clears the profile’s key. Use the endpoint
profile selector beside a library connection to associate a profile.
In **Models**, select the route under **Connection** and its local **API profile**.

### Recovery

- **Conflicting or uncertain save** — [Review latest](../src/settings/ui/SettingsRecovery.tsx) compares the original, local and saved values. Choose **Mine** or **Latest** for each conflict. **Apply** updates the draft only, keeping non-conflicting changes. **Cancel review** keeps the original draft. Save checks the new revision. Skip a second save if the edits already match. After a conflict or lost reply, Discard reloads saved state. A failed read keeps the draft. [Transaction rules](../../../contracts/configuration.md#unified-configuration-scopes)
- **Missing binding** — Use **Choose preset** in Actions or open **Needs a model** in Models. Missing profiles stay unavailable. Save and connection or generation tests use the current draft.
- **Invalid or obsolete settings** — Review the reported field. Records stay intact until explicit backup and reset. Choose a supported connection before new work.
- **Retry** — A changed credential owner or endpoint preserves saved output and requires a new preset and attempt. [Frozen choices](../../../contracts/actions-and-attempts.md#execution)

## Window and Tab board

| Goal                      | Outcome                                                                                                                                                                                                            |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Pick the scope            | **Window** manages the containing Chrome window. The MCP **Tab board** shows connected normal windows. Incognito is excluded.                                                                                      |
| Select tabs               | Individual selection, Shift ranges or Select all. Order follows displayed windows and tabs. **Group**, **Move to** or **Run Action…**. Pins stay pinned when you run an Action.                                    |
| Arrange manually          | Drags and Group/Move apply immediately. Individual tabs enter or leave groups. Drag group headings to keep groups intact. Cross-window grouping asks for a destination. Keyboard move controls accompany dragging. |
| Recover a manual edit     | Undo applies while the affected arrangement can be restored. Closing the source window prevents Undo. Refresh and inspect partial failures before retrying.                                                        |
| Review a Codex suggestion | [Tab board proposal rules](mcp-app.md#proposal-and-approval-lifetime).                                                                                                                                             |
| Share window names        | [Window label ownership and native Chrome names](mcp-app.md#manual-controls).                                                                                                                                      |
| Share an article          | Pair under Settings → Preferences → Agent access, then right-click the page. Open article reads are a separate opt-in. [Sharing and expiry](native-messaging.md#share-or-read-an-article)                          |
| Grant profile-wide access | Settings → Preferences → Local tool access. Access is off by default. [Native messaging](native-messaging.md#connect-and-verify)                                                                                   |

- **Rows** — Readable titles with hostname fallback and full original title/URL on hover. Standard view shows window counts above the list. Display labels preserve source metadata.
- **Refresh** — Preserve focus, scroll and surviving choices.
