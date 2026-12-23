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
    ['Actions', action ?? 'Choose a default action', openAction],
    ['Model Presets', preset ?? 'Choose a compatible preset', openPreset],
    ['Connections', connection ?? 'Unavailable until a preset is set', openConnection],
    ['Calls', undefined, () => onSectionChange('calls')],
  ] as const;
  return (
    <SettingsSection label="Overview" visible={visible}>
      <div className="settings-overview">
        <AppVersion />
        {links.map(([label, value, open]) => (
          <button key={label} type="button" className="settings-link" onClick={open}>
            <span>{label}</span>
            <span className="settings-link-value">
              <span>{value}</span>
              <span aria-hidden="true">›</span>
            </span>
          </button>
        ))}
      </div>
    </SettingsSection>
  );
}
