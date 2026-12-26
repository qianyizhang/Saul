let creatingOffscreen: Promise<void> | null = null;
export async function ensureOffscreenDocument(): Promise<void> {
  if (!chrome.offscreen) throw new Error('Offscreen storage requires Chrome.');
  if (creatingOffscreen) return creatingOffscreen;
  creatingOffscreen = (async () => {
    if (await chrome.offscreen.hasDocument()) return;
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: [chrome.offscreen.Reason.WORKERS],
      justification: 'Run reading, Calls and annotation replies and process PDFs in a worker',
    });
  })();
  try {
    await creatingOffscreen;
  } finally {
    creatingOffscreen = null;
  }
}
