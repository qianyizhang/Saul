export const OPENAI_API_BASE = 'https://api.openai.com/v1';

export const connectionKeyPattern = /^[a-z][a-z0-9-]{0,63}$/;
export const validConnectionKey = (value: unknown): value is string =>
  typeof value === 'string' && connectionKeyPattern.test(value);

export function isLoopbackHost(host: string): boolean {
  return ['localhost', '127.0.0.1', '[::1]'].includes(host);
}

// Browser profiles allow trailing slashes. Managed connections compare exact endpoints.
export function isOpenAIBase(baseUrl: string): boolean {
  return baseUrl.replace(/\/+$/, '') === OPENAI_API_BASE;
}

// Older chat profiles may specify the full completions path.
export function isOpenAIChatEndpoint(baseUrl: string): boolean {
  const endpoint = baseUrl.replace(/\/+$/, '');
  return endpoint === OPENAI_API_BASE || endpoint === OPENAI_API_BASE + '/chat/completions';
}
