import { expect, it } from 'vitest';
import { validatePlanRequest, validatePlanResult } from '../shared/protocol/credential-plan.mts';

const generate = {
  action: 'generate',
  accountId: 'oaiapp_one',
  model: 'eligible-model',
  systemPrompt: 'Explain briefly.',
  userPrompt: 'A gradient.',
};
it('rejects unsupported bridge operations and caller-supplied endpoints or tokens', () => {
  for (const request of [
    { ...generate, apiKey: 'secret' },
    { ...generate, baseUrl: 'https://evil.test' },
    { action: 'shell' },
    { ...generate, model: '' },
    { ...generate, effort: 3 },
    { ...generate, fast: 'yes' },
    { ...generate, serviceTier: 'priority' },
    { ...generate, systemPrompt: null },
  ])
    expect(() => validatePlanRequest(request)).toThrow();
  expect(() => validatePlanRequest(generate)).not.toThrow();
  expect(() => validatePlanRequest({ ...generate, systemPrompt: '' })).not.toThrow();
});
it('accepts bounded PDF URLs and rejects embedded files and unsupported schemes', () => {
  const attachment = { type: 'pdf-url' as const, url: 'https://example.com/download?id=49' };
  const request = { ...generate, attachments: [attachment] };
  expect(() => validatePlanRequest(request)).not.toThrow();
  for (const attachments of [
    [],
    [attachment, attachment],
    null,
    'url',
    [{ ...attachment, url: 'file:///private.pdf' }],
    [{ ...attachment, url: 'javascript:alert(1)' }],
    [{ ...attachment, url: 'https://name:secret@example.com/a.pdf' }],
    [{ ...attachment, url: 'https://example.com/' + 'x'.repeat(16384) }],
    [{ ...attachment, file_data: 'bytes' }],
    [{ type: 'image', url: attachment.url }],
  ])
    expect(() => validatePlanRequest({ ...generate, attachments })).toThrow();
});
it('validates replies by operation instead of treating missing fields as empty results', () => {
  expect(() => validatePlanResult({ action: 'accounts' }, { type: 'result' })).toThrow(
    'invalid reply',
  );
  expect(() =>
    validatePlanResult(
      { action: 'models', accountId: 'fixture' },
      { type: 'result', accounts: [] },
    ),
  ).toThrow('invalid reply');
  expect(() =>
    validatePlanResult(
      { action: 'models', accountId: 'fixture' },
      { type: 'result', models: [null] },
    ),
  ).toThrow('invalid reply');
  expect(() =>
    validatePlanResult({ action: 'login' }, { type: 'result', account: { id: 'account' } }),
  ).toThrow('invalid reply');
  expect(() =>
    validatePlanResult({ action: 'accounts' }, { type: 'result', accounts: [] }),
  ).not.toThrow();
  expect(() =>
    validatePlanResult(
      { action: 'accounts' },
      { type: 'result', accounts: [], token: 'unexpected' },
    ),
  ).toThrow('invalid reply');
  expect(() => validatePlanRequest({ action: 'toString' })).toThrow('Unsupported');
});

it('uses the same account and model fields at both credential reply boundaries', async () => {
  const { validateCredentialEvent } = await import('../shared/protocol/credentials-contract.mts');
  const account = { id: 'a', label: 'x'.repeat(2000), signedIn: true, planEnabled: true };
  const model = {
    slug: 'm',
    display_name: 'Model',
    isDefault: true,
    defaultReasoningEffort: '',
    supportedReasoningEfforts: [{ effort: 'low', description: '' }],
    fastTier: 'priority',
  };
  for (const [value, valid] of [
    [account, true],
    [{ ...account, label: 'x'.repeat(2001) }, false],
    [{ ...account, token: 'private' }, false],
  ] as const) {
    const reply = { type: 'result', accounts: [value] };
    for (const check of [
      () => validateCredentialEvent(reply),
      () => validatePlanResult({ action: 'accounts' }, reply),
    ]) {
      if (valid) expect(check).not.toThrow();
      else expect(check).toThrow();
    }
  }
  for (const [value, valid] of [
    [model, true],
    [{ ...model, fastTier: 'express' }, false],
    [
      {
        ...model,
        supportedReasoningEfforts: [{ effort: 'low', description: '', token: 'private' }],
      },
      false,
    ],
    [
      { ...model, supportedReasoningEfforts: Array(101).fill({ effort: 'low', description: '' }) },
      false,
    ],
  ] as const) {
    const reply = { type: 'result', models: [value] };
    for (const check of [
      () => validateCredentialEvent(reply),
      () => validatePlanResult({ action: 'models', accountId: 'a' }, reply),
    ]) {
      if (valid) expect(check).not.toThrow();
      else expect(check).toThrow();
    }
  }
});
