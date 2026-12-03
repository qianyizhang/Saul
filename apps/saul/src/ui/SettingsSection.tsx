import type { ReactNode } from 'react';

export function SettingsSection({
  label,
  children,
  visible,
  saveModel,
}: {
  label: string;
  children: ReactNode;
  visible: boolean;
  saveModel?: string;
}) {
  return (
    <section hidden={!visible} className="settings-section" aria-label={label}>
      <h2 className="view-title">{label}</h2>
      {saveModel && <p className="small muted">{saveModel}</p>}
      {children}
    </section>
  );
}
