export function SettingsError({ message, chromeError }: { message: string; chromeError?: string }) {
  if (!message) return null;
  if (!chromeError)
    return (
      <p className="notice error" role="alert">
        {message}
      </p>
    );
  return (
    <div className="notice error">
      <div role="alert">{message}</div>
      <details className="error-details">
        <summary>Details</summary>
        <div className="code">
          <code>{chromeError}</code>
        </div>
      </details>
    </div>
  );
}
