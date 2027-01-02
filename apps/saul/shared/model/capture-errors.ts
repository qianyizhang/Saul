// The History projection accepts the category only. Free-form errors stay in the Call.
export const captureErrors = {
  navigation: 'The tab navigated. Check the current page and try again.',
  changed: 'Source tab changed or is unavailable. Try again.',
  loading: 'Tab is unloaded or still loading. Load it, then retry.',
  empty: 'Chrome returned no page content. Reload the tab and retry.',
  dialog: 'A dialog is blocking the page. Dismiss it in the source tab and retry.',
  short: 'Saul found fewer than 100 readable characters. Let the page load and retry.',
  oversize:
    'This page exceeds the single-request capture limit. Open a smaller section and start a new run. No summary was sent.',
  timeout: 'Page capture timed out after 30 seconds. Reload the source tab and retry.',
  pdfTimeout: 'PDF capture timed out after 30 seconds. Retry explicitly.',
};
export function captureReason(message?: string) {
  for (const key of Object.keys(captureErrors) as (keyof typeof captureErrors)[]) {
    if (message?.startsWith(captureErrors[key]))
      return key === 'changed' ? 'navigation' : key === 'pdfTimeout' ? 'timeout' : key;
  }
  return 'other' as const;
}
