import type { ReactNode } from 'react';

export function Notice({
  tone = 'info',
  children,
  className,
}: {
  tone?: 'info' | 'warning' | 'danger';
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={['notice', tone, className].filter(Boolean).join(' ')}
      role={tone === 'danger' ? 'alert' : 'status'}
    >
      {children}
    </div>
  );
}
