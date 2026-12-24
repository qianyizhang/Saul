# EZ language

EZ has two lookup surfaces in one app. Their responsibilities are defined in
[the surface contract](docs/surfaces.md).

See the [shared vocabulary](../../GLOSSARY.md) for actions, presets and inspection.

[Reading Context](../saul/docs/native-messaging.md#read-saved-context) currently covers saved Saul work. EZ lookups stay outside this permission.

## Language

**Main window**:
The full EZ workspace for lookups, history, and configuration.
_Avoid_: Full app

**Quick Lookup panel**:
The compact lookup surface available while working in another app.
_Avoid_: Lite app, quick app, Quick Look


**Lookup**:
One independent request and its answer, using an Action, input values and a Model Preset.

**Model Preset override**:
A temporary preset choice for the current lookup, replacing the Action's default.

**Lookup view** describes the shared task in both windows. Compose prepares a
new lookup. Read shows the selected answer. Edit draft opens the retained
inputs. Back to answer keeps edits. Reuse request loads recorded inputs.
The [agent guide](docs/agent-access.md#draft-state) maps these names to wire values.

**EZ only** and **Shared** name Action scope. **Models** lists Model Presets.
**History** shows entries from the **Library**. CLI operations keep the
`library` noun because they also address records outside the current History list.
