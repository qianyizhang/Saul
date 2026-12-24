import { ControlLabel } from '../../ui/ControlLabel';
import { SettingsSection } from '../../ui/SettingsSection';
import { AppVersion } from './AppVersion';
import type { SettingsSection as Section } from './settings-sections';

export function OverviewSettings({
  visible,
  action,
  preset,
  connection,
  onSectionChange,
  openAction,
  openPreset,
  openConnection,
}: {
  visible: boolean;
  action?: string;
  preset?: string;
  connection?: string;
  onSectionChange: (section: Section) => void;
  openAction: () => void;
  openPreset: () => void;
  openConnection: () => void;
}) {
  const links = [
    ['actions', action ?? 'Choose a default action', openAction],
    ['models', preset ?? 'Choose a compatible preset', openPreset],
    ['connections', connection ?? 'Unavailable until a preset is set', openConnection],
    ['calls', undefined, () => onSectionChange('calls')],
  ] as const;
  return (
    <SettingsSection label="Overview" visible={visible}>
      <div className="settings-overview">
        {links.map(([symbol, value, open]) => (
          <button key={symbol} type="button" className="settings-link" onClick={open}>
            <ControlLabel symbol={symbol} />
            <span className="settings-link-value">
              <span>{value}</span>
              <span aria-hidden="true">›</span>
            </span>
          </button>
        ))}
        <AppVersion />
      </div>
    </SettingsSection>
  );
}
