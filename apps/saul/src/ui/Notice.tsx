import type { ReactNode, Ref } from 'react';

export function Notice({
  ref,
  tone = 'info',
  children,
  className,
}: {
  ref?: Ref<HTMLDivElement>;
  tone?: 'info' | 'warning' | 'danger';
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      ref={ref}
      className={['notice', tone, className].filter(Boolean).join(' ')}
      role={tone === 'danger' ? 'alert' : 'status'}
    >
      {children}
    </div>
  );
}
