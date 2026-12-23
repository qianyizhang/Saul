# Share text Actions in the settings transaction

Accepted for Increment 3.

A user can edit the same text Action in Saul and EZ. Copying definitions into
both app scopes would require reconciling simultaneous edits and could lose a
Model Preset reference during deletion.

Keep one definition per UUID in the shared document. Both native writers
check and advance the existing Model Preset revision under the settings lock.
This can reject an unrelated concurrent edit. Reloading is acceptable because
the user can review a conflict before submitting the draft again.

Upgrade both writers together. A downgrade can leave a dangling reference.
Keep the Action and require explicit repair. This avoids a second coordination
protocol for older builds that cannot enforce it. See the
[configuration contract](../../contracts/configuration.md#unified-configuration-scopes).
