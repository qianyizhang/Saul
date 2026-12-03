import { SettingsSection } from '../../ui/SettingsSection';
import { AppVersion } from './AppVersion';
import type { SettingsSection as Section } from './settings-sections';

export function OverviewSettings({
  visible,
  action,
  preset,
  connection,
  onSectionChange,
}: {
  visible: boolean;
  action?: string;
  preset?: string;
  connection?: string;
  onSectionChange: (section: Section) => void;
}) {
  const links = [
    ['reading', 'Actions', action],
    ['models', 'Presets', preset],
    ['connections', 'Connections', connection],
    ['calls', 'Calls', undefined],
  ] as const;
  return (
    <SettingsSection label="Overview" visible={visible}>
      <div className="settings-overview">
        <AppVersion />
        {links.map(([section, label, value]) => (
          <button
            key={section}
            type="button"
            className="settings-link"
            onClick={() => onSectionChange(section)}
          >
            <span>{label}</span>
            <span>
              {value}
              <span aria-hidden="true"> ›</span>
            </span>
          </button>
        ))}
      </div>
    </SettingsSection>
  );
}
