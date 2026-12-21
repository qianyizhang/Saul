import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync, lstatSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { alias, pairing, signedRequest, type Challenge } from '../shared/protocol/articles.mts';
import { errorCode } from '../shared/model/value.mts';
import { secureDirectory } from './transport.mts';

function identity(name: string, create = false) {
  if (!alias.safeParse(name).success)
    throw new Error(
      'Use a lowercase integration name (letters, digits, - or _, up to 32, starting with a letter).',
    );
  const root = join(homedir(), '.saul', 'integrations');
  secureDirectory(root);
  const path = join(root, name + '.pem');
  if (create) {
    try {
      const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
      writeFileSync(path, privateKey.export({ type: 'pkcs8', format: 'pem' }), {
        mode: 0o600,
        flag: 'wx',
      });
    } catch (error) {
      if (errorCode(error) !== 'EEXIST') throw error;
    }
  }
  let info;
  try {
    info = lstatSync(path);
  } catch {
    throw new Error('Missing integration key. Run saul pair ' + name + ' first.');
  }
  if (
    !info.isFile() ||
    info.uid !== process.getuid!() ||
    (info.mode & 0o077) !== 0 ||
    info.nlink !== 1
  )
    throw new Error('Integration key must be a private, owner-only regular file.');
  const privateKey = createPrivateKey(readFileSync(path));
  if (privateKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1')
    throw new Error('Invalid integration key.');
  const key = createPublicKey(privateKey)
    .export({ format: 'der', type: 'spki' })
    .toString('base64');
  return {
    registration: pairing.parse({ name, key }),
    proof: (c: Challenge, id: string, method: string, params: unknown) =>
      sign('sha256', Buffer.from(signedRequest(c, id, method, params)), {
        key: privateKey,
        dsaEncoding: 'ieee-p1363',
      }).toString('base64'),
  };
}
export function pairingCode(name: string) {
  const { key } = identity(name, true).registration;
  return 'saul1.' + name + '.' + key;
}
export function pairedIdentity() {
  const name = process.env.SAUL_INTEGRATION;
  return name === undefined ? undefined : identity(name);
}
