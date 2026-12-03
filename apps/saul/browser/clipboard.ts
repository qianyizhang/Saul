export const clipboardFeedbackMs = 1500;

/** Keep the platform write in one adapter for extension views and the Tab board. */
export async function writeClipboard(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
}
