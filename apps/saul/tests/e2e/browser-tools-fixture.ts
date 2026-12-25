// Bundled only into disposable test snapshots.
import { handleTabCallUnlocked, withTabLock } from '../../src/native/tabs';

export function handleTabCall(name: string, args: unknown) {
  return withTabLock(() => handleTabCallUnlocked(name, args));
}

export { handleLocalToolCall } from '../../src/native/local-tool-call';
