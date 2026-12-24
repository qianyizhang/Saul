# Agent-native CLI and API design

**Goal:** Give an AI agent full, safe, programmatic access to Saul and EZ — covering **both** live application surface manipulation (windows, drafts, selections, focus, panels, tabs) **and** the underlying domain data model (Actions, Model Presets, History, Annotations, Reading Context, Settings) — without brittle pixel clicking or bypassing app invariants.

Exploratory research for the [agent-native campaign](../agent-native-campaign.md). Sections 1–3 include proposed interfaces. [Section 4](#4-what-the-apps-support-through-4f) summarizes the implemented scope.

## 1. The core problem: two planes of "full access"

Most app integrations expose only half of an application:

- **API-only / database-only tools** expose persisted records (settings, history, documents) but cannot observe or drive what is currently on screen — for example, preparing a draft in EZ's Quick Lookup window (choosing an Action, model preset, effort/fast toggle, and filling `text`), switching tabs, or showing a result in the app the user is looking at.
- **GUI automation / computer-use tools** (screenshots, Accessibility trees, DOM scraping) can click widgets, but they are slow, non-deterministic, blind to domain invariants (revisions, IDs, hidden fields, truncation), and break whenever layout or copy changes.

True agent-native access treats the app as **one semantic system with two coordinated planes** over a shared ownership boundary:

1. **Domain data model** — durable entities, queries, mutations, and execution workflows (e.g., Actions, Presets, History, Annotations, Reading Context, Calls).
2. **Live surface state** — ephemeral UI/runtime objects currently open for the human (windows, active drafts, selections, focus, open panels, active streaming attempts/batches).

## 2. Prior art survey

### Rex (`rex` CLI — Superlogical)

Primary reference: [Rex changelog](https://www.superlogical.com/rex/changelog) and installed `rex __internal skill`.

Rex is the clearest modern blueprint for unifying **domain object control** and **live GUI client manipulation** in one CLI:

- **Explicit separation of server/domain state vs. GUI client state.** Domain commands operate on durable objects (`session`, `window`, `block`) addressed by stable full IDs (`session_id`, `window_id`, `block_id`). Live GUI control goes through a distinct client channel (`rex client ls`, `rex -C CLIENT actions --json`, `rex -C CLIENT do <action> key=value`), gated by an explicit user toggle (**Remote Control**, off by default).
- **Three-tier interface depth (porcelain + generic RPC + client dispatch):**
  1. _Ergonomic porcelain_ for frequent verbs (`rex new`, `rex split`, `rex run`, `rex wait`, `rex capture`).
  2. _Introspectable low-level API escape hatch_ (`rex api list`, `rex api describe METHOD --json`, `rex api call`, `rex block inspect`, `rex block call`) so agents are never blocked when a porcelain subcommand does not exist yet.
  3. _Dynamic client action catalog_ (`rex -C CLIENT actions --json` returning JSON Schema per action), including a convention marking UI-blocking dialogs/pickers with `…` in their title so agents know an action requires human interaction.
- **Explicit target identity vs. human focus.** Rex distinguishes "where the caller is" (`$REX_BLOCK`) from "what the user is looking at" (`session inspect` -> `active_window_id` -> `focused_block_id`) and explicit named targets. Commands never silently guess when multiple clients or sessions match.
- **Self-describing runtime & event streaming.** The binary prints its own up-to-date agent guide (`rex __internal skill`), emits structured `--json` outputs returning created IDs for chaining, streams live state changes (`rex events --json`), and serves `.md` / `llms.txt` docs.

### Omarchy CLI (`omarchy`)

Primary reference: [Omarchy CLI manual](https://github.com/omacom/omarchy/blob/quattro/manual/14-omarchy-cli.md).

- **Menu-as-CLI parity.** Every action in the graphical Omarchy Menu is backed by a discoverable CLI command organized by subsystem noun (`omarchy <group> <verb>`). The GUI menu does not own separate business logic; it invokes the same command tree an agent invokes.
- **Machine-readable command catalog with self-verification.** `omarchy commands [--all] [--json] [--check]` turns command coverage into a testable contract rather than stale documentation.

### Kyle Kukshtel — _Your Game is a Harness_

Primary reference: [Your Game is a Harness](https://www.yewknee.com/blog/your-game-is-a-harness).

Though written for game development, Kukshtel's thesis generalizes directly to interactive desktop and browser applications:

- **Invert the relationship: the app itself is the harness.** Instead of bolting an agent onto an opaque GUI, architect the application so state is legible, queryable, and scriptable without a human visually driving it.
- **Data-oriented legibility over opaque OOP/UI trees.** State trapped inside view hierarchies or private widget controllers is invisible to agents. When state lives in explicit, serializable models with narrow inspection endpoints, agents can observe, act, and verify in seconds.
- **Determinism and reproducibility.** Explicit seeds/inputs and replayable state transitions turn flaky GUI interactions into inspectable, verifiable loops.
- **Unify the developer verification harness and the runtime agent harness.** The exact primitives that let an agent test, debug, and verify an app (headless/fixture execution, state inspection, deterministic action injection, screenshot/state capture) are structurally the same primitives that let an agent operate the app cleanly for a user.

### Every — _Agent-Native Architectures_

Primary reference: [Agent-Native Architectures](https://every.to/guides/agent-native) (Dan Shipper & Kieran Klaassen).

- **Parity:** Whatever a human can do in the UI, the agent should be able to achieve through tools. Any human-only action should be an explicit, documented boundary (e.g., signing in, entering secrets), not an accidental omission.
- **Granularity:** Prefer atomic, composable primitives over monolithic workflow tools. Monolithic tools lock reasoning into hard-coded scripts; granular primitives let agents compose behaviors the designer did not anticipate.
- **Shared workspace:** Humans and agents should work in the same live data space (same Actions, same Library, same open draft) so edits from either side are immediately visible to the other rather than forked into separate "AI state."

### Justin Poehnelt — _You Need to Rewrite Your CLI for AI Agents_

Primary reference: [You Need to Rewrite Your CLI for AI Agents](https://justin.poehnelt.com/posts/rewrite-your-cli-for-ai-agents/) (`gws` / Google Workspace CLI).

- **Dual-audience discipline:** Non-interactive by default (never hang on TTY prompts or arrow-key pickers); structured `--json` / NDJSON output; explicit flags or raw JSON payloads over fragile positional syntax.
- **Runtime schema introspection:** Expose structured input/output schemas directly from the CLI (`schema` / `--describe`) instead of forcing agents to scrape human prose from `--help`.
- **Context-window discipline:** Support field selection (`--fields`) and bounded pagination/cursors so large records do not flood the agent's context window.
- **Defense in depth:** Support `--dry-run` preview-by-default for mutations, strict input validation against agent hallucinations, idempotent retries, and actionable structured errors that tell the agent how to recover.

### Classic & adjacent "full surface + data model" systems

| System                                                          | Core mechanism                                                                                                                                                                            | What to borrow                                                                                                                                                                                          | What to avoid                                                                                         |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Plan 9 / Acme (9P)**                                          | Synthetic filesystem exposing both live UI (`ctl`, `tag`, `body`, `addr`, `event`) and data as uniform readable/writable paths.                                                           | Treating ephemeral UI state (like an open draft or selection) as a first-class readable/writable resource alongside persisted files/records.                                                            | Unstructured string protocols where quoting/parsing errors replace schema validation.                 |
| **macOS AppleScript / SDEF & App Intents**                      | Typed **Object Model** (addressable nouns: `window`, `document`, `selection`, properties, verbs) + introspectable XML dictionary.                                                         | Clear noun/property/verb hierarchy for native macOS apps (especially EZ) where windows, drafts, and records are addressable objects.                                                                    | English-like AppleScript syntax fragility and coarse macOS TCC all-or-nothing app automation prompts. |
| **Neovim RPC (`msgpack-rpc`) / Emacs / Kitty (`kitty @`)**      | Every UI command is an addressable function/RPC method over live state, with runtime introspection and event subscriptions.                                                               | One command dispatcher shared by keyboard shortcuts, menus, and remote callers; live state-change notifications.                                                                                        | Exposing raw internal mutation hooks with no permission boundary or revision safety.                  |
| **Cloudflare Code Mode / WebMCP / CLI-Anything / Obsidian CLI** | Progressive capability discovery (`search` / `describe` / CLI catalog) and semantic app-declared operations instead of pre-loading 100+ static MCP tool schemas or clicking DOM elements. | Keeping the initial agent context tiny (discovery on demand) while still giving access to the entire app surface; letting CLI + scripts compose multi-step loops without N round-trips through the LLM. | Dumping every internal endpoint into one giant static MCP `tools/list` payload.                       |

## 3. A 4-layer model for full agent access

Synthesizing these sources produces four distinct layers. Keeping them separate avoids mixing persisted data guarantees with ephemeral UI focus or security policy:

| Layer                               | Responsibility                                                                    | Examples in Saul & EZ                                                                                                                                                                                                                                                                                                                                                | Key design rules                                                                                                                                                                                                                                                                        |
| ----------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Domain data model**            | Durable records, configuration, and feature execution owners.                     | Shared & local Actions, Model Presets, Connections (status only, never secrets), Preferences, History records/attempts, Annotations, Reading Context, Custom Scripts.                                                                                                                                                                                                | CRUD + query with `--fields` / cursors; preview-by-default (`--dry-run`) or explicit preview+apply; optimistic concurrency (`revision` + `operationId`); never bypass app owners with raw SQLite/JSON file edits.                                                                       |
| **2. Live surface manipulation**    | Ephemeral UI/runtime objects currently open for the user.                         | **EZ:** windows (`quick-lookup`, `main`, `history`, `settings`), active draft (`actionId`, `presetId`, `effort`, `fast`, field values like `text`), selected History row, active attempt progress/Stop. **Saul:** Chrome sessions/profiles, windows, groups, tabs, pinned article captures, active reading card / annotation panel / Call Saul review & batch state. | Explicit object IDs (never silently assume focus when ambiguous); inspectable live snapshot (`surface inspect`); separate **prepare/stage** (populate draft or open review UI for human) from **submit/commit**; mark human-interactive actions (dialogs, pickers, sign-in) explicitly. |
| **3. Observability & harness loop** | Waiting, streaming, inspecting outcomes, and verifying invariants.                | `wait` / `events --json` for streaming generations, Call batches, or draft edits; metadata-only diagnostics; parity checks in CI (`commands --check`).                                                                                                                                                                                                               | Same semantic interface powers both automated verification harnesses (_Your Game is a Harness_) and live agent control; bounded payloads; never leak private content or secrets into diagnostics.                                                                                       |
| **4. Discovery, transport & trust** | How agents find operations, compose them, and stay within user-granted authority. | CLI + MCP backed by one registry; runtime `capabilities` + schema `describe` + binary-generated skill guide; paired per-client keys and granular grants.                                                                                                                                                                                                             | Progressive discovery (small base surface, drill down via `describe`/`tools`); separate grants for read, domain write, execute (model spend / side effects), and UI remote control; credentials & OAuth stay human-only; untrusted page/history text can never authorize actions.       |

### Key architectural tensions to decide deliberately

1. **Porcelain CLI vs. generic RPC escape hatch (Rex pattern):**
   - Focused commands such as `saul documents read` and `ez draft prepare` make common workflows easier to discover. New features still need explicit commands.
   - _Adding a generic introspectable escape hatch_ (`api list` / `api describe <op>` / `api call <op>`) guarantees **100% parity** with the internal command/data model without maintaining bespoke flag parsers for every rare operation.
2. **CLI + skill vs. MCP vs. Code Mode:**
   - **MCP** gives zero-shell clients structured tool calls, but large flat tool lists bloat context.
   - **CLI** (with `--json`, stdin `-`, `--compact`, `--fields`, and a binary-generated skill guide like `rex __internal skill`) lets coding agents compose loops, `jq`, pipes, and files natively with tiny upfront token cost.
   - **Best fit:** One typed operation registry per app that generates **both** the CLI (with `tools` / `describe` / `skill`) and a compact or progressively-discovered MCP surface.
3. **Live UI manipulation: "stage for human" vs. "act directly":**
   - Opening EZ's Quick Lookup pre-filled with `Action: Article check`, `Run with: lite / Fast`, and `text: ...` without pressing Run is low-risk and collaborative (shared workspace!).
   - Pressing Run (spending tokens / external network call) or editing/deleting persistent data crosses a stronger authorization boundary. Separating **surface staging** from **execution/commit** preserves user agency without crippling manipulation.
4. **Shared data, independent native runtimes:**
   - Saul (Chrome + Node helpers) and EZ (native Swift macOS app) share data contracts (`contracts/`) and storage (`History`, `shared presets/actions`), while staying independently installable with no shared Agent Bridge daemon ([architecture](../architecture.md)).
   - EZ uses a [native CLI and authenticated socket](../../apps/ez/docs/adr/0004-pair-the-running-app.md). The running app owns access even when both windows are hidden.

## 4. What the apps support through 4F

The [campaign](../agent-native-campaign.md) records what is implemented in source. Check the installed app with `status`, then check the selected pairing with `capabilities`. The [Saul registry](../../apps/saul/shared/protocol/protocol.mts) and [EZ registry](../../apps/ez/Sources/EZAgent/Operations.swift) drive CLI and MCP discovery.

| Increment | Available operation                                                                         | Boundary                                                                                                                                                                            |
| --------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 4A        | [Inspect Saul settings](../../apps/saul/docs/native-messaging.md#inspect-settings)          | Read saved Actions, prompts, Model Presets and selected preferences. Credentials stay private.                                                                                      |
| 4B        | [Review and apply edits](../../apps/saul/docs/native-messaging.md#authorize-edits-and-runs) | Create and edit text Actions and change selected Saul preferences. Local edits and shared Action edits have separate permissions.                                                   |
| 4C        | Organize the shared Library                                                                 | List, search, read, bookmark, unbookmark, delete and restore entries. Permanent deletion stays in the UI.                                                                           |
| 4D        | Run a shared text Action in Saul                                                            | Preview a captured article, submit the reviewed input, check status or stop. Results go to Calls.                                                                                   |
| 4E        | [Use EZ independently](../../apps/ez/docs/agent-access.md)                                  | The bundled `ez-cli` exposes `ez` and stdio MCP. Prepare a draft, show a window, review and run text Actions, create and edit Actions and organize the Library. EZ must be running. |
| 4F        | [Guide agents through both apps](../../.agents/skills/saul-ez/SKILL.md)                     | One skill covers discovery and verification. Each app requires its own pairing.                                                                                                     |

Paired settings and Library changes use preview and apply with a review token. The `--apply` switch belongs to supported tab and page commands. Model runs have their own permission and review step. Neither app offers unrestricted record editing or remote control of every window.

## 5. Questions for future work

The [remaining access decisions](../agent-native-campaign.md#remaining-access-decisions) separate planned work from broader possibilities.

1. Which live states would help with a concrete task, such as identifying the selected History entry or following a Call batch?
2. When would a bounded wait or event stream improve on checking run status?
3. Which UI and state checks can use the same operations as a paired client, and which still require direct interaction with the rendered app?
4. Would field selection or a generic discovery interface justify its extra complexity for either app?
