import type { ReactNode } from 'react';

export function Disclosure({
  label,
  summaryLabel,
  children,
  className,
  defer,
}: {
  label: ReactNode;
  summaryLabel?: string;
  children: ReactNode;
  className?: string;
  defer?: (open: boolean) => void;
}) {
  return (
    <details
      className={['disclosure', className].filter(Boolean).join(' ')}
      onToggle={(event) => defer?.(event.currentTarget.open)}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !event.currentTarget.open || event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.open = false;
        event.currentTarget.querySelector('summary')?.focus();
      }}
    >
      <summary aria-label={summaryLabel}>{label}</summary>
      {children}
    </details>
  );
}
