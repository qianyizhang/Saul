import { configurationNameLimit } from '../../../shared/model/presets.ts';
import { useState } from 'react';
import { FormField } from '../../ui/FormField';

interface Field {
  value: string;
  change: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
}

/** The mode-specific editor owns draft and persistence; this renders the common fields. */
export function ConnectionForm({
  name,
  nameLabel = 'Connection name',
  endpoint,
  apiKey,
  showKeyOption = false,
}: {
  name?: Field;
  nameLabel?: string;
  endpoint?: Field;
  apiKey?: Field;
  showKeyOption?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      {name && (
        <FormField label={nameLabel}>
          <input
            maxLength={configurationNameLimit}
            disabled={name.disabled}
            value={name.value}
            placeholder={name.placeholder}
            onChange={(event) => name.change(event.target.value)}
          />
        </FormField>
      )}
      {endpoint && (
        <FormField label="Endpoint">
          <input
            disabled={endpoint.disabled}
            value={endpoint.value}
            placeholder={endpoint.placeholder}
            onChange={(event) => endpoint.change(event.target.value)}
          />
        </FormField>
      )}
      {apiKey && (
        <div className="connection-key-field">
          <FormField label="API key">
            <input
              disabled={apiKey.disabled}
              type={visible ? 'text' : 'password'}
              autoComplete="off"
              value={apiKey.value}
              placeholder={apiKey.placeholder}
              onChange={(event) => apiKey.change(event.target.value)}
            />
          </FormField>
          {showKeyOption && (
            <button
              type="button"
              className="btn"
              aria-label={visible ? 'Hide API key' : 'Show API key'}
              aria-pressed={visible}
              onClick={() => setVisible(!visible)}
            >
              {visible ? 'Hide' : 'Show'}
            </button>
          )}
        </div>
      )}
    </>
  );
}
