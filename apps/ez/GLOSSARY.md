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
One independent request and its answer, using an action, input values, and a preset.


**Model Preset override**:
A temporary preset choice for the current lookup, replacing the action's default.
