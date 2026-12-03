export const explainSelectionShortcuts = [
  {
    label: '⌘ / Ctrl + Enter',
    matches: (event: KeyboardEvent) =>
      (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key === 'Enter',
    outsideSaul: true,
  },
  {
    label: 'Alt + Shift + E',
    matches: (event: KeyboardEvent) => event.altKey && event.shiftKey && event.code === 'KeyE',
    outsideSaul: false,
  },
] as const;

export const togglePageExplanationsShortcut = {
  label: 'Alt + Shift + L',
  matches: (event: KeyboardEvent) => event.altKey && event.shiftKey && event.code === 'KeyL',
};
