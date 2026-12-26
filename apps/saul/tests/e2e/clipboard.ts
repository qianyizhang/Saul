import type { Page, Worker } from '@playwright/test';

// Replace only the copy adapter's platform boundary. Never read the system pasteboard.
export async function captureClipboard(page: Page, contentWorker?: Worker) {
  if (contentWorker) {
    // Article widgets run in the extension's isolated world, outside page.evaluate.
    await contentWorker.evaluate(async (url) => {
      const tab = (await chrome.tabs.query({})).find((tab) => tab.url === url);
      if (!tab?.id) throw new Error('Missing article tab');
      const [installed] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          Object.defineProperty(navigator, 'clipboard', {
            value: {
              async writeText(text: string) {
                document.documentElement.dataset.testCopy = text;
              },
            },
          });
          return true;
        },
      });
      if (!installed?.result) throw new Error('Missing widget clipboard fixture');
    }, page.url());
  } else {
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          async writeText(text: string) {
            document.documentElement.dataset.testCopy = text;
          },
        },
      });
    });
  }
  return () => page.evaluate(() => document.documentElement.dataset.testCopy);
}
