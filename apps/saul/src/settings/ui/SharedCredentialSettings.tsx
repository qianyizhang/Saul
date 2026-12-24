import { useEffect, useState } from 'react';
import type { Configuration } from '../../configuration/definition';
import { credentialCall, credentialErrorDetails } from '../../native/credentials';
import { useConfirmation } from '../../ui/ConfirmationProvider';
import { Disclosure } from '../../ui/Disclosure';
import { SettingsError } from './SettingsError';

export function SharedCredentialSettings({
  owner,
  disabled,
  change,
}: {
  owner: Configuration['sharedCredentials'];
  disabled: boolean;
  change: (owner: 'saul' | 'disconnected') => Promise<void>;
}) {
  const connected = owner === 'saul';
  return (
    <div>
      <div className="row between">
        <strong>Credential helper</strong>
        <button
          type="button"
          className="btn"
          disabled={disabled}
          title={
            connected
              ? 'Disconnect Saul in Chrome; keep shared credentials for EZ.'
              : 'Use Saul’s shared Keychain sign-in and OpenAI key in this app.'
          }
          onClick={() => void change(connected ? 'disconnected' : 'saul')}
        >
          {connected ? 'Disconnect helper' : 'Connect to Saul'}
        </button>
      </div>
      <p className="small muted">
        {connected
          ? 'Disconnecting leaves the shared credentials available to EZ.'
          : 'ChatGPT requires the helper. Credentials use this Mac’s Keychain.'}
      </p>
    </div>
  );
}

export function SharedAPIKeyStatus({ disabled }: { disabled: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Disclosure label="Shared OpenAI API key" className="panel" defer={setOpen}>
      {open && <LegacyAPIKey disabled={disabled} />}
    </Disclosure>
  );
}

function LegacyAPIKey({ disabled }: { disabled: boolean }) {
  const [connected, setConnected] = useState<boolean>();
  const [error, setError] = useState<Error>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void credentialCall({ action: 'api-key-status' })
      .then((result) => {
        if (typeof result.apiConnected !== 'boolean')
          throw new Error('Saul returned an invalid key status.');
        if (active) setConnected(result.apiConnected);
      })
      .catch((cause) => {
        if (active)
          setError(cause instanceof Error ? cause : new Error('Cannot load Saul credentials.'));
      });
    return () => {
      active = false;
    };
  }, []);
  const requestConfirmation = useConfirmation();
  async function remove() {
    setBusy(true);
    try {
      await credentialCall({ action: 'api-key-remove' });
      setConnected(false);
      setError(undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error('Cannot remove the shared API key.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack">
      <p className="small">
        This key applies to Saul and EZ on this Mac. API billing is separate from ChatGPT.
      </p>
      {(!error || connected !== undefined) && (
        <div className="row">
          <span role="status">
            {connected === undefined
              ? 'Loading API connection…'
              : connected
                ? 'OpenAI API key saved'
                : 'OpenAI API key required'}
          </span>
          {connected && (
            <button
              className="btn danger"
              type="button"
              disabled={disabled || busy}
              onClick={() =>
                requestConfirmation({
                  title: 'Remove shared API key?',
                  message:
                    'This removes the shared OpenAI API key from Saul and EZ. ChatGPT sign-in stays connected.',
                  action: 'Remove key',
                  onConfirm: () => void remove(),
                })
              }
            >
              Remove key
            </button>
          )}
        </div>
      )}
      <SettingsError message={error?.message ?? ''} chromeError={credentialErrorDetails(error)} />
    </div>
  );
}
