// Surface, file stem, journey, page, appearance, mode, layout, viewport.
// "both" emits the light and dark suffixes.
// prettier-ignore
export const nativeCaptures = [
  ["notebook", "answer", "compose-notebook-lookup", "answer", "both", "min", "default", [960, 700]],
  ["notebook", "article-draft", "compose-notebook-lookup", "article", "both", "min", "default", [960, 700]],
  ["notebook", "empty", "compose-notebook-lookup", "compose", "both", "min", "default", [960, 700]],
  ["notebook", "long-query-narrow", "compose-notebook-lookup", "long-query", "both", "min", "narrow", [780, 640]],
  ["notebook", "meme-blank", "compose-notebook-image", "compose", "both", "min", "default", [960, 700]],
  ["notebook", "reader-details", "compose-notebook-lookup", "details", "both", "min", "default", [540, 650]],
  ["notebook", "reader-inspect", "compose-notebook-lookup", "inspect", "both", "min", "default", [540, 650]],
  ["notebook", "recently-deleted", "restore-ez-history", "recently-deleted", "both", "min", "default", [650, 530]],
  ["notebook", "shared-native-answer", "shared-saved-answer", "answer", "both", "min", "default", [540, 520]],
  ["notebook", "shared-native-details", "shared-saved-answer", "details", "both", "min", "default", [540, 520]],
  ["notebook", "shared-native-inspect", "shared-saved-answer", "inspect", "both", "min", "default", [540, 520]],
  ["notebook", "two-inputs", "compose-notebook-lookup", "inputs", "both", "min", "default", [960, 700]],
  ["quick-lookup", "answer", "compose-quick-lookup", "answer", "both", "min", "default", [440, 600]],
  ["quick-lookup", "article-draft", "compose-quick-lookup", "article", "both", "min", "default", [440, 600]],
  ["quick-lookup", "edit-draft-minimum-narrow", "compose-quick-lookup", "edit-draft", "both", "min", "narrow", [420, 500]],
  ["quick-lookup", "empty", "compose-quick-lookup", "compose", "both", "min", "default", [440, 600]],
  ["quick-lookup", "meme-blank", "compose-quick-image", "compose", "both", "min", "default", [440, 600]],
  ["quick-lookup", "retained-draft-minimum-narrow", "compose-quick-lookup", "draft", "both", "min", "narrow", [420, 500]],
  ["quick-lookup", "retained-draft-standard-narrow", "compose-quick-lookup", "draft", "both", "standard", "narrow", [420, 650]],
  ["quick-lookup", "two-inputs", "compose-quick-lookup", "inputs", "both", "min", "default", [440, 600]],
  ["quick-lookup", "undo-new-minimum-narrow", "compose-quick-lookup", "undo-new", "both", "min", "narrow", [420, 500]],
  ["settings", "actions", "configure-ez", "actions", "both", "min", "default", [900, 750]],
  ["settings", "agent-access", "configure-ez", "agent-access", "both", "min", "default", [900, 750]],
  ["settings", "agent-pair", "configure-ez", "agent-pair", "both", "min", "default", [900, 750]],
  ["settings", "agent-permissions", "configure-ez", "agent-permissions", "both", "min", "default", [900, 750]],
  ["settings", "connections", "configure-ez", "connections", "both", "min", "default", [900, 750]],
  ["settings", "models", "configure-ez", "presets", "both", "min", "default", [900, 750]],
  ["settings", "preferences", "configure-ez", "preferences", "both", "min", "default", [900, 750]],
  ["settings", "preset-editor", "configure-ez", "preset-editor", "both", "min", "default", [900, 750]],
  ["settings", "shared-action", "configure-ez", "shared-action", "both", "min", "default", [900, 750]],
  ["settings", "shared-action-repair", "configure-ez", "shared-action-repair", "both", "min", "default", [900, 750]],
  ["settings", "shortcuts", "configure-ez", "shortcuts", "both", "min", "default", [900, 750]],
  ["settings", "shortcuts-standard-overridden", "configure-ez", "override", "both", "standard", "default", [900, 750]],
] as const;

// The --actions and --connection-recovery preview modes opt into these fixtures.
// prettier-ignore
export const optionalNativeCaptures = [
  ["quick-lookup", "current-streaming-standard-narrow", "compose-quick-lookup", "streaming", "both", "standard", "narrow", [420, 650]],
  ["quick-lookup", "current-unsaved-standard-narrow", "compose-quick-lookup", "unsaved", "both", "standard", "narrow", [420, 650]],
  ["settings", "connection-recovery", "ez-settings-connection-recovery", "capture", "both", "min", "default", [900, 750]],
] as const;
