import { expect, it } from 'vitest';
import { validateRunnerRequest } from '../src/platform/chrome/runner';

it('rejects the legacy clear envelope and accepts only scoped record deletion', () => {
  const clear = { target: 'saul-offscreen', operation: 'delete' };
  expect(() => validateRunnerRequest(clear)).toThrow();
  expect(() => validateRunnerRequest({ ...clear, selectionID: 'record' })).toThrow();
  expect(() => validateRunnerRequest({ ...clear, selectionId: null })).toThrow();
  expect(() => validateRunnerRequest({ ...clear, selectionId: 'record' })).not.toThrow();
});

it('rejects a malformed storage payload before dispatch to the runner', () => {
  expect(() =>
    validateRunnerRequest({
      operation: 'db',
      message: { type: 'DB_ANNOTATION', payload: { operation: { action: 'change', changes: [] } } },
    }),
  ).toThrow();
});

it('admits a frozen model on both runner routes and rejects credentials inside it', () => {
  const model = {
    provider: 'openai-compatible',
    remote: { baseUrl: 'https://example.test/v1', model: 'fixture', temperature: 0.3 },
  };
  const routes = [
    (choices: unknown) => ({
      operation: 'annotation',
      message: {
        action: 'respond',
        url: 'https://example.test/',
        targets: [],
        presetId: 'preset',
        textOnly: true,
        current: false,
      },
      prepared: { credential: '', choices },
    }),
    (currentModel: unknown) => ({
      operation: 'digest',
      message: { action: 'resolve', id: 'example' },
      snapshot: { items: [], currentModel },
    }),
  ];
  for (const route of routes) {
    expect(() => validateRunnerRequest(route(model))).not.toThrow();
    expect(() => validateRunnerRequest(route({}))).toThrow();
    expect(() =>
      validateRunnerRequest(
        route({ ...model, remote: { ...model.remote, apiKey: 'fixture-key' } }),
      ),
    ).toThrow();
  }
});
