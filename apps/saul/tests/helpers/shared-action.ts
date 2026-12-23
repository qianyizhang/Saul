import { readFileSync } from 'node:fs';
import { sharedAction } from '../../shared/model/action.ts';
const fixture = JSON.parse(
  readFileSync(
    new URL('../../../../contracts/fixtures/shared-actions.json', import.meta.url),
    'utf8',
  ),
) as { action: unknown; text: string; prompt: string };
export const sample = { ...fixture, action: sharedAction.parse(fixture.action) };
