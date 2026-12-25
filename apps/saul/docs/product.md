# Product behavior

- [Saul terms and surfaces](../../../GLOSSARY.md#saul)
- [Calls and summaries](calls.md) covers page capture, the reader, PDFs and retry.
- [Browser annotations](annotations.md) covers capture, replies, evidence and retention.
- Saul targets Google Chrome MV3. See [native bridge support](native-messaging.md) and [testing](testing.md) for platform coverage and evidence limits.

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

| Goal                      | Outcome                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Find saved work           | Popup opens to History. The workspace offers wider reading with the same views. Search selected text, readable answers, notes, titles and URLs. Bookmark, paginate, reopen sources or inspect past attempts.                                                                                                                                                                    |
| Export or delete          | **Export Library** downloads visible Library history as Markdown, including retained attempts and incomplete labels. It ignores the current search and bookmark filter. **Recently deleted** offers Restore and Delete permanently. **Move all…** in Recently deleted confirms a reversible move of visible Library records across both apps. Stop active work before deletion. |
| Use Min Mode              | Main navigation and common commands use icons. Settings destinations, rows and disclosures keep short labels. Hover or focus icon-only controls to see names. Escape dismisses a visible hint. More/Details exposes uncommon operations. [Shared design](../../../DESIGN.md#min-mode)                                                                                           |
| Change presentation       | Preferences save independently of configuration drafts and update open surfaces, including the summary panel. The board keeps its own mode. Current key assignments appear in Settings → Preferences → Shortcuts. [Keyboard reference](../../../design/keyboard.md#saul)                                                                                                        |
| Preserve or reuse history | [Shared history](../../../contracts/history.md) requires the helper even with API providers and survives browser profile removal. Reuse is disclosed. **Run again** captures a new request. **Regenerate** uses the frozen request.                                                                                                                                             |

## Settings and models

| Goal                            | Outcome                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Configure an action             | New text Actions are shared with EZ when a shared Write Model Preset is available. Use **Add local** for Saul only. **Copy to Shared** leaves the original untouched. [Shared Actions](../../../contracts/actions-and-attempts.md#action-preparation) use instructions for language and exclude page context by default. Select a row to change its preset, set it as the default or edit its instructions. Explain, Lookup and Nudge are editable starters.                                                  |
| Edit settings                   | **Actions** opens first. **Selection** shows the default and each preset binding. **Page** holds the page action, summary preset, PDF processing and **Customize scripts**. Models marks the default action’s preset. Preferences includes Access and the version and build. Toggles and selections save immediately. Editors use Save and Cancel. Resolve pending edits before confirming action or preset removal. Scripts require explicit review and **Save and select**.                                 |
| Resolve stale or uncertain save | **Review latest** compares original, saved and local values. Show local edits. Choose **Mine / Latest** for same-field conflicts and keep non-conflicting edits. **Apply to draft** updates only the draft. Save checks the fresh revision. Cancel keeps the draft. An already delivered write needs no second save. After a conflict or lost reply, Discard reloads the saved state. A failed read keeps the draft. [Transaction contract](../../../contracts/configuration.md#unified-configuration-scopes) |
| Prepare text                    | `{{text}}` is required. Other allowed fields are `{{context}}`, `{{page title}}`, `{{page url}}`, `{{heading}}` and `{{paragraph}}`. Response language and context changes affect new requests. [Preparation guarantees](../../../contracts/actions-and-attempts.md#action-preparation)                                                                                                                                                                                                                       |
| Bind a model                    | Model Presets bind connection, capability and options. Inspection leaves account and defaults intact. [Shared preset contract](../../../contracts/configuration.md#connections-and-presets), [ChatGPT plan](chatgpt-plan.md)                                                                                                                                                                                                                                                                                  |
| Use a local API profile         | In Models, **Connection** selects the route and **API profile** selects its local profile. In Connections, **Library connection** picks the shared definition and **Endpoint profile** picks the browser endpoint and credential. Changing the endpoint origin clears the profile’s key. Move or delete a definition under **Manage library connection**.                                                                                                                                                     |
| Repair unavailable settings     | Actions marks missing or incompatible presets with **Choose preset**. Open a preset marked **Needs a model** in Models to repair it. Missing profiles stay unavailable. Invalid or obsolete settings show the field and offer explicit backup-and-reset. Unsupported records stay intact until explicit reset. Save and connection/generation tests use the current draft.                                                                                                                                    |
| Retry a saved attempt           | Frozen choices remain bound. Changed credential owner or endpoint preserves output and asks for a new preset and attempt. [Retry rules](../../../contracts/actions-and-attempts.md#execution)                                                                                                                                                                                                                                                                                                                 |
| Unsupported provider            | Back up and reset invalid settings. Choose a ChatGPT plan or API connection before starting new work.                                                                                                                                                                                                                                                                                                                                                                                                         |

[Shared presets](../../../contracts/configuration.md#connections-and-presets) and
[Speak preview](chatgpt-plan.md#speech-preview) cover capability rules.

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
