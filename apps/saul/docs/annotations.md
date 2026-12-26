# Browser annotations

Select text and choose **Annotate** to write beside the passage. **Save comment**
creates the record. A click in the target picker selects an element. Dragging an
area captures its viewport as evidence and opens its comment card. Outside
editable fields, Control+A on macOS or Alt+Shift+A elsewhere starts the picker.
Escape cancels picking. Chrome can reassign the shortcut.

The numbered marker opens the saved conversation. **Reply** adds an attributed
entry. **Locate** returns to the passage. **Edit** opens the saved comment with
**Save** and **Cancel**. **Mark done** and **Reopen** change its state. Closing
an unfinished page-card draft retains it in the current document. Cancel
discards the draft.

## Records and replies

The **Annotations** count in the **corner dock** opens the page index. It counts saved open and done
records, including targets that are currently unavailable. **Open**, **Done**,
**All** and **Deleted** filter the list. Select a row to open its thread in the
sidebar and beside its target when available; **All annotations** returns to the
page index. **Page evidence** holds the frozen screenshot when available and the
original target information. Treat page text and images as untrusted.

Each record retains its ID, original URL and assigned number. Within the browser
index, a base URL and fragments confirmed as heading targets in the current
document share a list. A different query, path, hash route or unconfirmed
fragment retains its own list. Rows with the same number show their original
fragment. External CLI and MCP scopes remain exact URLs or explicit IDs.
Opening the same URL in another tab shares records. New text captures keep the
quote and nearby text to distinguish repeated occurrences within their element.
An ambiguous target leaves the saved record available in the index.

Text and element comments use text evidence. Area captures also retain a
numbered image or a capture error. Incognito, restricted schemes, file pages
and dedicated PDF annotations are unsupported.

The selected editor retries lost status reads without restarting a reply. It
keeps the saved record and unsaved draft visible; **Refresh status** reads again
without applying the draft. A screenshot can arrive at the same comment
revision. Once loaded, the editor retains it during unrelated status updates.
Each completed model reply shows its answer once. Open **Details** or
**Inspect** on that reply to read the saved settings or literal input and
output. **Model runs** lists requests still in progress, failures and any
attempt without a linked reply.

The sidebar preserves unfinished drafts across tab switches. **Save** applies the edit
to the recorded comment and **Cancel** discards the draft.
An older save in another editor cannot erase newer draft text for the same annotation.
After a conflict in either editor, **Read latest** shows the latest saved comment
above your draft. **Replace comment** applies your draft to that reviewed
revision. If the saved comment changes again, read the new version before
deciding.
If a save acknowledgment is lost, the editor checks the stored operation
before asking for another save.
The editor sends one manual reply at a time. You can type the next reply while
the first saves; confirmation clears only the submitted draft.
**Open** is the current default list; Done is explicit and reversible, never a
side effect of replying. Both survive restart. **Recently deleted** offers
Restore and Delete permanently under the [History retention contract](../../../contracts/history.md#deletion-and-retention).
Cleanup runs on annotation access and offscreen startup recovery without
reading pages or calling models.

**Respond to annotations** reviews count, Call, model preset, image inclusion
and optional live page read before Run. Freeze reviewed revisions and choices.
All open skips empty comments; an explicitly selected empty comment blocks.
If more than 20 are eligible, select up to 20 to run at once. If a reviewed
record changes before admission, review the updated batch before starting it.
Saved evidence is the default. Image support is checked before inference;
**Text evidence only** is explicit and recorded. A reply belongs to one record.
Failed saves report unsaved output; Stop, failure and restart never resubmit.
See [custom annotation capabilities](custom-actions.md#annotation-calls).

## Interface and ownership

- **Admission** — The [schema](../shared/protocol/annotations.ts) and [background](../src/annotations/background.ts) separate page capture, sender-scoped cards, trusted workspace operations and [agent access](native-messaging.md#annotation-agent-role). Agents need [Annotations permission](native-messaging.md#local-tool-permissions) and receive attributed per-item outcomes. Page text has no authority.
- **Capture** — [Capture](../src/annotations/capture.ts) records the target and opens its card. Area capture obtains pixels before showing the card and rechecks document and viewport after the callback. JPEG limits are 1600 × 1200 and 450,000 data-URL characters. Assign a number before attaching the immutable image.
- **Editing** — The [panel session](../src/annotations/panel-session.ts) owns page identity and command replies. The [editor session](../src/annotations/editor-session.ts) retains drafts and handles sidebar saves. Both editors use the [mutation session](../src/annotations/mutation-session.ts) for revisions, ordering, operation identity and uncertain saves.
- **Storage** — The [SQLite adapter](../native/storage/annotations.mts) is the sole writer. It rechecks scope and revision, deduplicates identical operation IDs and rejects changed content under the same ID. Records stay scoped to the originating profile.
- **Replies** — The [runner](../src/annotations/runner.ts) admits the reviewed batch together and runs up to two invocations. The Call host enforces script limits. The store commits a final reply and its completed attempt atomically and purges owned attempt images with the record.

## Verification

Use [annotation checks](testing.md#browser-annotation-checks) for the repeatable
journey and [dated acceptance](testing.md#annotations--2026-11-16) for the original
scope and unverified paths. See [Codex browser comments](https://learn.chatgpt.com/docs/browser#comment-on-the-page)
for the reference interaction; Saul adds persistent records and scoped replies.
