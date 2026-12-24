import type { Configuration } from '../../configuration/definition';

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
