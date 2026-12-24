import type { ReactNode } from 'react';
import { ControlIcon } from './ControlIcon';
import { Disclosure } from './Disclosure';

export function OverflowMenu({
  label = 'More',
  children,
  className,
  compact = false,
}: {
  label?: string;
  children: ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <Disclosure
      summaryLabel={label}
      label={
        <>
          <ControlIcon symbol="more" />
          <span className={compact ? 'sr-only' : 'standard-only'}>{label}</span>
        </>
      }
      className={['overflow-menu', className].filter(Boolean).join(' ')}
    >
      <div
        className="overflow-items"
        onClick={(event) => {
          if (!(event.target instanceof Element) || !event.target.closest('button')) return;
          const details = event.currentTarget.closest('details');
          if (!details) return;
          details.open = false;
          details.querySelector('summary')?.focus();
        }}
      >
        {children}
      </div>
    </Disclosure>
  );
}
