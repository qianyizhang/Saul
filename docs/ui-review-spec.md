# UI Review

UI Review lets a person or agent open the same product case, select the same page and compare the same two captures. Keep `make ss` and its app and surface selection as the capture entry point. The [artifact guide](artifacts.md#screenshot-review) owns operating instructions.

## Accepted design

- **Organization.** Open by task or case, with an explicit page order. For example, History → Shared saved answer contains Answer, Details and Inspect. Give each case, page and variant a stable identity shared by the capture producers, viewer and agents. One-off platform cases can exist.
- **Pairing.** Show two panes comparing one dimension at a time, including Saul/EZ, light/dark and before/after. Keep other selected dimensions constant, including mode and fixture. Support the native shapes and logical sizes of two different surfaces; fit images without altering aspect ratios. If a variant is unavailable, identify the missing counterpart in that pane. Never substitute an unrelated capture.
- **Navigation.** Previous and Next follow page order in the current case. Keep the comparison axis, selected app/theme/mode, filters and zoom when paging. A reproducible link identifies the requested pair and exact captured versions. When an older capture has been retired, identify it as unavailable.
- **State and promotion.** Before stays pinned until explicitly promoted. Partial recaptures update the requested After pages; retain the other pages and the pinned baseline. Keep revision and capture provenance per frame so a partial refresh can describe mixed revisions honestly. Preserve readable state and report failed captures on interrupted or failed runs. Document first-run initialization, promotion and retention.
- **Evidence format.** Save one content-addressed WebP per distinct review image. Downsample Retina captures to logical pixels, cap width at 1,400 px, scale height proportionally and preserve the whole long page. Avoid upsampling smaller captures. Keep original PNGs with the source test runs as needed for pixel-level evidence. Keep artifacts and review cleanup within the existing retention policy.
- **Agent access.** Use the same versioned, machine-readable manifest as the viewer. Expose case, page, order, app/surface, fixture, theme, mode where applicable, viewport, image dimensions, revision and image identity/path. An agent can enumerate and resolve comparisons without parsing the viewer HTML or guessing relationships from filenames.

## Acceptance

1. Open Shared saved answer and compare Saul and EZ at Answer. Select Dark for both, then go to Details and Inspect and back. Verify the pairing, zoom and page context survive. Reopen the deep link and resolve the same captures directly from the manifest.
2. Compare themes and revisions for the same surface. Capture one app/surface again, verify the unrelated frames and pinned Before still resolve, then explicitly promote. Previously issued links retain their identity.
3. Verify missing counterparts, partial failure, a narrow native panel, a wide desktop surface, a long page, and duplicate WebP reuse. Check visible image quality and successful decoding at the delivered size.
4. Migrate the current gallery's usable cases and preserve the earlier review evidence. Document the old format's limits and the recovery route. Keep capture, command and packaging checks appropriate to the changed paths.

## Manifest and links

The version 1 manifest has these records. The viewer uses this file directly.

| Record                         | Meaning                                                                                                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cases`                        | Task groups and ordered pages. Each page names its fixture.                                                                                                         |
| `variants`                     | Case, page, app, surface, fixture, theme, mode and layout for one comparable slot.                                                                                  |
| `before`, `after`              | Variant ID to current frame ID.                                                                                                                                     |
| `frames`                       | Immutable capture instances. Each links to its variant, run, WebP and source PNG, and records the checkout revision, capture start, viewport and source pixel size. |
| `images`                       | SHA-256 of the encoded WebP to relative path, pixel dimensions and byte size.                                                                                       |
| `runs`, `promotions`, `legacy` | Capture status by selected surface, explicit promotions and the legacy import result.                                                                               |

An exact link holds the case, page, comparison axis, app, theme, mode, layout
and zoom in the URL fragment. `left` and `right` are frame IDs on that page.
Look up each ID in `frames`, follow `variant` into `variants` and `image` into
`images`. Resolve the image path relative to the manifest. The literal
`none` marks a pair with a missing side. An absent frame or image means the
requested version is unavailable. For a current pair, use the page fixture and
the selected dimensions to find each slot, then resolve its pointer. The
[comparison function](../scripts/ui-review/model.mts) is shared by the viewer
and tooling tests.

Source paths are relative to the repository. A clean capture records the full
Git commit. A capture with checkout changes also records a worktree fingerprint.
A null revision or capture time means the historical producer did not record it.
Some older or element-only captures have no verified logical viewport. Their
source and delivered pixel dimensions are still available. The catalog lives
with the [capture adapters](../scripts/ui-review/catalog.mts).
