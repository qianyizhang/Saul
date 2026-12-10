import type { useMinimumMode } from '../../ui/useMinimumMode';

export function PresentationSettings({
  preference,
}: {
  preference: ReturnType<typeof useMinimumMode>;
}) {
  return (
    <section className="settings-section" aria-label="Appearance">
      <label className="toggle" title="Hide secondary labels and descriptions.">
        <strong>Min Mode</strong>
        <input
          type="checkbox"
          aria-label="Min Mode"
          checked={preference.minimum}
          disabled={!preference.loaded || preference.saving}
          onChange={(event) => void preference.toggle(event.target.checked)}
        />
      </label>
      {preference.error && (
        <p className="notice error" role="alert">
          {preference.error}
        </p>
      )}
    </section>
  );
}
