import type { ReactNode } from 'react';

export type MetadataField = readonly [label: string, value: ReactNode];

export function MetadataList({ fields }: { fields: readonly MetadataField[] }) {
  return (
    <dl className="saul-metadata">
      {fields.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
