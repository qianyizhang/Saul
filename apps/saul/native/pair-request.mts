import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { errorCode } from '../shared/model/value.mts';
import { pairing } from '../shared/protocol/articles.mts';

const pathFor = (home: string) => join(home, '.saul', 'integrations', 'pair-request');
const confirmation = (code: string) =>
  createHash('sha256').update(code).digest('hex').slice(0, 8).toUpperCase();
const expiresInMinutes = 10;

// Only the public code crosses the storage helper. Pairing still needs a click in the target profile.
export function requestPairing(code: string) {
  const path = pathFor(homedir());
  const staged = path + '.' + randomUUID();
  writeFileSync(staged, code, { mode: 0o600, flag: 'wx' });
  renameSync(staged, path);
  return {
    integration: code.split('.')[1],
    confirmation: confirmation(code),
    expiresInMinutes,
    next: 'Saul Settings → Preferences → Integrations → Agent access → Match code',
  };
}

export function pendingPairing(accept?: string, home = homedir()) {
  const path = pathFor(home);
  const expired = () => {
    throw new Error('Pairing request expired or changed. Check again.');
  };
  let code: string;
  try {
    const info = lstatSync(path);
    const age = Date.now() - info.mtimeMs;
    if (
      !info.isFile() ||
      info.uid !== process.getuid!() ||
      info.size > 200 ||
      age < -1 ||
      age >= expiresInMinutes * 60_000
    )
      return accept ? expired() : null;
    code = readFileSync(path, 'utf8');
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return accept ? expired() : null;
    throw error;
  }
  const [version, name, key, ...extra] = code.split('.');
  if (version !== 'saul1' || extra.length || !pairing.safeParse({ name, key }).success)
    throw Error('Invalid pairing request.');
  if (accept !== undefined) {
    if (code !== accept) return expired();
    unlinkSync(path);
  }
  return { code, confirmation: confirmation(code) };
}
