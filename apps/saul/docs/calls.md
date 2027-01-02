# Calls and summaries

**Run Action…** opens the page Action picker. The [custom Call guide](custom-actions.md)
owns the optional Script builder, module API and host trust rules.

## Start, stop and reopen

Right-click a page, use the **Run Action…** shortcut or select tabs in
**Window** and choose **Run Action…**. Review the source, Action and model
in the side panel. The clicked page supplies the input even over a link or
selection. A batch preserves tab order and produces one result per page.

- **Summarize** produces the structured bilingual result.
- A **shared Action** takes the captured text. PDFs need local text processing.
  Each app supplies its own input. See the [shared draft journey](../../../contracts/presentation.md#shared-action-input).
- An approved **Script** keeps its saved revision and bound Model Preset.

The picker starts with the saved choice from **Settings → Actions → Page**. Changing
the Action or **Run with** here affects this run only. Press **Run** to
look for a saved result or start work. **Run again** uses current settings.
**Share article with …** gives that integration temporary read access and
starts no generation.

Native and Tab board commands retain their existing full reader workflow.
These use the saved Call choice and may open setup to choose a default
Write Model Preset. The reader identifies when starting also saves a choice.

Choose a Write preset again if you only saved a pre-Action summary choice.
Historical routes remain available through **Retry unfinished** when their
saved bindings still resolve.

Different page URLs can run concurrently, including on the same site. Start
and Retry exclude exact URLs already queued, capturing, generating or saving
in another batch. Each batch runs up to two pages at a time. Provider and
custom-script failures pause unstarted pages; capture failures or a malformed
built-in summary affect only that page. Stop cancels active streams and retains
saved or partial output when possible. Save failure stops the batch without
overwriting completed rows or replaying inference.

The reader is disposable; closing it does not Stop, delete or regenerate.
Restart marks unfinished work interrupted. History separates **Passages** and
**Summaries**. In Min Mode, **← Summaries** returns to the saved summaries list.
The main **History** button opens Passages. [Return link test](../tests/e2e/summary-context-menu.spec.ts)
Moving all Library history to **Recently deleted** leaves Call runs in their own collection. Saved summaries use
the first selected page’s title and show how many more pages the batch contains.
The [reader and side panel](../tests/e2e/summary-context-menu.spec.ts) show
elapsed time and the current step, including account and model checks before
a run exists. **Waiting for model** starts when the executor requests generation.
**Thinking** requires a provider signal. The first text switches to **Writing
summary** with the amount received, including structured formatting. Only a
successful History write earns **Saved**. Multiple pages show settled progress
and individual states. Short steps can finish between status reads.

Keep progress, Stop, Retry unfinished, coverage, errors and Export HTML available
in the reader. Open **More** beside the answer to export or delete a saved summary. The export is self-contained and includes incomplete
states. Tab surfaces show a compact active link. Completion never moves focus.

If a reader or the Call builder temporarily loses status, it keeps the last
known result and shows a separate read error. The view retries that read with
a delay, or you can select **Refresh status** to read immediately. Neither
starts, stops, or repeats inference. Checks end when the attempt settles or
the view closes.

The executor retains every output delta and publishes regular detached progress
at most every 50 ms, with an immediate final flush on success, failure or Stop. It rebuilds combined
transcripts only when publishing or settling. This does not change the runner's
500 ms custom-Call checkpoints or the requirement to save before reporting success.

For one page, lead with its title, source link and plain progress. A successful
batch shows one total. Mixed results show the outcome counts that differ.
Show the saved preset/model in reader and export. Built-in output gives English
then equivalent Simplified Chinese, with one lead, two to four points and visible
limitations; disclose deeper material and intermediate output on demand.

## Source capture and PDFs

**Summarize** reads the loaded, visible text of the whole main document in
page order, including discussion, navigation and sidebars. Expand comments and
load more replies before starting. Saul does not focus or reload the tab, open
links or read frames, images, audio, video, hidden or editable text. It checks
the original tab and URL across capture. Shared Actions and Scripts retain
article selection and the 120,000-character limit.

One summary uses one model request per page. [Long inputs](../src/calls/execution/summary.ts)
use ordered user messages. Inspect shows the messages and the original capture.
The browser stops at 2,097,152 UTF-16 units of source text. The
[request limits](../../../contracts/credentials.md#long-page-input) include
formatting. If the full text exceeds a limit, the page fails before inference.
The provider can still reject a smaller request. Saul never automatically
retries with less text or a second generation. Older saved summaries retain
their capture. Choose **Run again** for a new full-page capture.
[Whole-page test](../tests/e2e/digest.spec.ts)

If a dialog blocks capture, dismiss it in the source tab and choose **Retry**.
Saul recognizes a PDF by its `.pdf` path or the browser’s PDF viewer. A viewer
without those signals can look like a page with fewer than 100 readable
characters. If loading the page fully and retrying still fails, open a direct
`.pdf` link or the HTML article and start a new run. [Capture and retry test](../tests/e2e/pdf-attachment.spec.ts)

Settings → Actions → Page → **PDF processing** is independent of model presets. Saving
changes the default for new runs and Run again; Retry retains the saved method.

| Mode                                      | Input and limits                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **PDF URL attachment (server)** · default | Use an eligible ChatGPT plan preset. Saul saves a validated URL without viewer fragment and sends it as `input_file.file_url` alongside text; it does not download, upload or store PDF bytes. OpenAI must be able to reach it without the browser's cookies. Local cutoffs do not apply. Private, expired, password-protected or unsupported inputs may fail without fallback. |
| **Local parsing · send text**             | Download the current document using available cookies and extract text with bundled PDF.js. Stop at 20 MiB, 200 pages, 120,000 characters or 30 seconds. No OCR, image interpretation, linked traversal, local files or automatic retry. Downloaded bytes are temporary; saved text can be retried.                                                                             |

Local parsing counts pages read, pages without text and truncation under
**Source coverage**. Order can be imperfect and the last page partial; the
download may differ from Chrome's open copy. Password, invalid-file, access
and OCR-required errors are explicit. Stop or source changes reject late capture.
Where injection is denied, only local mode may identify an extensionless PDF
via a bounded signature-checked download. HTML is not a PDF fallback.

An attachment's prepared time and exact URL are inspectable; text, character
counts, or page coverage are unavailable. The saved URL freezes the request,
not the document. Retry may read a newer file. Existing text-mode batches keep
their local capture and retry behavior. Attachment mode asks OpenAI to process text and page images,
subject to model and provider limits. See the [plan request contract](chatgpt-plan.md#pdf-url-attachments)
and [PDF checks](testing.md#pdf-summaries).

## Reuse, Retry and Run again

The accepted [History interface](../../../contracts/history.md#accepted-interface) excludes masked results from automatic reuse after the cutover.

A repeated exact ordered URL selection reopens its active or latest saved
result. For custom Calls, the lookup also matches approved revision and preset ID.
Changed built-in choices are disclosed without silently rerunning. Before any model call,
show **Saved summary reused**, the original date and current-input comparison.
Distinguish exact matches, whitespace changes, token additions/removals,
changed request fields and unavailable input. A lexical estimate says nothing
about meaning or content outside the capture. Attachment URLs compare metadata
only; no “Text unchanged” verdict. Comparing or reopening does not call a model.

**Compare** reads the current source on demand and may download a
local PDF. Temporary current captures are discarded. Inspection shows coverage,
prepared instructions, the exact assembled prompt and raw output. Open
**Captured source** for stored fields and page text or the PDF attachment. Large blocks are displayed in bounded
sections with search and full-text Copy. **Run again** creates a fresh capture
and saved identity using the current choices. **Retry unfinished** keeps
completed results and uses frozen choices and captured input. If the saved route
is unavailable, Retry reports that failure. When launch settings, the chosen
route, or any source tab changes after inspection, the reader shows the new
route and ordered sources. The review shows the operation and page count beside
the action. No age or change threshold starts generation.

## Diagnosing a Call

Find the **Run ID** in **Details**. An agent with [Calls Read](native-messaging.md#read-call-traces)
can check launch, reuse, capture size, model activity and save results. A launch
that never created a run can still have a trace. [History retention](../../../contracts/history.md#call-traces)

## Runtime owners

| Boundary                       | Owner                                                                                                                                                                                                                                                                                                                 |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Saved choice and builder draft | The [Call editor](../src/calls/editor.ts) owns the current build and launch selection. The [Custom Actions store](../src/custom-actions/store.ts) persists the library and keeps draft writes separate from saved choices.                                                                                            |
| Admission                      | [Call admission](../src/calls/admission.ts) owns launch review, launch-time preset selection and validation, and freezes the current or saved retry inputs before execution.                                                                                                                                          |
| One page                       | [Call executor](../src/calls/execution/executor.ts) consumes a frozen Call, captured page and transient credential; detached progress never exposes DB state or secrets. It settles with validated output, failure or cancellation and publishes no later progress.                                                   |
| Capture                        | [Tab validation](../src/calls/capture/capture.ts), [source dispatch](../src/calls/capture/source.ts) and [local PDF](../src/calls/capture/pdf.ts). The explicit bundled PDF worker avoids blob/fake-worker fallback under CSP and terminates on completion or Stop.                                                   |
| Scheduling and durable results | [Runner](../src/calls/execution/batch-runner.ts) owns exclusion, cancellation and saves. Custom Calls checkpoint every 500 ms; built-in summaries save terminal output. Stop releases the control queue while workers settle. Save acknowledgments and interrupted rows remain distinct.                              |
| Reader                         | [Panel routing](../src/calls/panel-route.ts) opens during the initiating gesture, keeps a trusted per-window route and preserves the resolved saved ID. The [reader session](../src/calls/summary-session.ts) submits launch intent, displays review, adopts saved or reused results and observes the visible result. |

If site-based selection is ever added, freeze it at admission; site-specific DOM
extraction belongs to capture. Neither is an implicit URL rule today.

Only the trusted background snapshots selected tabs; only the offscreen runner
requests their captures. Content scripts cannot start or inspect summaries.
New Summarize batches store the frozen Write preset. Retry can read an older
batch’s original plan route. Both PDF modes run independently of the custom Call host. Source text and credentials never
pass through the Tab board. Keep the persisted `digest` and `action` names and
host identities stable without an explicit upgrade.
