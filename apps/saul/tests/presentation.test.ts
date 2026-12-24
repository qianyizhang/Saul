import { describe, expect, it } from 'vitest';
import fixture from '../../../contracts/fixtures/presentation.json';
import { controlSymbols } from '../browser/control-symbols';
import { SETTINGS_SECTIONS } from '../src/settings/ui/settings-sections';
import { formatOption, formatSeconds, requestedSpeed, servedTier } from '../src/ui/format';
import { attemptStatus, saveState } from '../src/ui/status';

describe('shared presentation', () => {
  it('names and orders Settings destinations consistently with EZ', () => {
    expect(SETTINGS_SECTIONS.map(({ symbol }) => controlSymbols[symbol].label)).toEqual(
      fixture.settingsSections,
    );
  });

  it.each(fixture.executionStatus.filter(({ app }) => !app || app === 'saul'))(
    'reports $state with a shared label and tone',
    ({ state, label, tone }) => {
      expect(attemptStatus(state as Parameters<typeof attemptStatus>[0])).toEqual({ label, tone });
    },
  );

  it.each(fixture.saveState)('reports save state $state', ({ state, label, tone }) => {
    expect(saveState(state as Parameters<typeof saveState>[0])).toEqual({ label, tone });
  });

  it.each(fixture.options)('formats $kind $value', ({ kind, value, label }) => {
    expect(formatOption(value, kind as Parameters<typeof formatOption>[1])).toBe(label);
  });

  it.each(fixture.seconds)('formats $value as seconds', ({ value, label }) => {
    expect(formatSeconds(value)).toBe(label);
  });

  it.each(fixture.tiers)('distinguishes the request from the served $value tier', (row) => {
    expect(requestedSpeed(row.value)).toBe(row.requested);
    expect(servedTier(row.value)).toBe(row.served);
  });
});
