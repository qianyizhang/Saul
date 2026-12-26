import { expect, it } from 'vitest';
import { validateWorkspace } from '../src/contracts/workspace';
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

it('keeps workspace visibility and deletion narrower than internal History commands', () => {
  const page = { type: 'DB_HISTORY_PAGE', payload: { visibility: 'all' } };
  expect(() => validateWorkspace(page)).toThrow();
  expect(() => validateRunnerRequest({ operation: 'db', message: page })).not.toThrow();
  const deletion = { type: 'DB_DELETE_SELECTION', payload: { selectionId: 'item' } };
  expect(() => validateWorkspace(deletion)).not.toThrow();
  expect(() => validateRunnerRequest({ operation: 'db', message: deletion })).toThrow();
  expect(() => validateWorkspace({ type: 'toString' })).toThrow();
});

it('checks workspace limits and requires a revision for permanent deletion', () => {
  const purge = (selectionId: string, expectedRevision?: number) =>
    validateWorkspace({ type: 'DB_PURGE_SELECTION', payload: { selectionId, expectedRevision } });
  expect(() => purge('a'.repeat(128), 0)).not.toThrow();
  expect(() => purge('a'.repeat(129), 0)).toThrow();
  expect(() => purge('a')).toThrow();
  expect(() => purge('a', Number.MAX_SAFE_INTEGER + 1)).toThrow();
});
