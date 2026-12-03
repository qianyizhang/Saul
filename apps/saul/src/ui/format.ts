export function safeSource(url: string) {
  try {
    const u = new URL(url);
    return ['http:', 'https:'].includes(u.protocol) ? u.href : undefined;
  } catch {
    return undefined;
  }
}

const providers: Record<string, string> = {
  'chatgpt-plan': 'ChatGPT plan',
  'openai-compatible': 'OpenAI compatible',
  'openai-api': 'OpenAI API',
  'chrome-ai': 'Chrome on-device',
};

export const formatProvider = (provider: string) =>
  Object.hasOwn(providers, provider) ? providers[provider]! : provider;
export function downloadMarkdown(markdown: string) {
  const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `saul-reading-${new Date().toISOString().slice(0, 10)}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type PresentationOption =
  'capability' | 'effort' | 'outputFormat' | 'imageSize' | 'imageQuality' | 'voice';

const sentenceCase = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

export function formatOption(value: string, kind: PresentationOption): string {
  if (!value) return 'Default';
  switch (kind) {
    case 'outputFormat':
      return value.toUpperCase();
    case 'imageSize':
      return /^\d+x\d+$/.test(value) ? value.replace('x', ' × ') : sentenceCase(value);
    default:
      return sentenceCase(value);
  }
}

export function formatSeconds(seconds?: number | null): string {
  return seconds == null || !Number.isFinite(seconds) || seconds < 0
    ? '—'
    : `${seconds.toFixed(1)} s`;
}

export function requestedSpeed(tier?: string | null): string {
  switch (tier?.toLowerCase()) {
    case undefined:
    case '':
    case 'default':
    case 'standard':
      return 'Standard';
    case 'priority':
    case 'fast':
      return 'Fast';
    default:
      return sentenceCase(tier ?? '');
  }
}

export function servedTier(tier?: string | null): string {
  return tier ? sentenceCase(tier) : 'Not reported';
}
