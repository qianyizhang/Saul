import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { ConfirmDialog } from './ConfirmDialog';

type Confirmation = {
  title: string;
  message: string;
  action: string;
  onConfirm: () => void;
};

const ConfirmationContext = createContext<((request: Confirmation) => void) | null>(null);

export function ConfirmationProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<Confirmation>();
  const confirm = useCallback((next: Confirmation) => setRequest((current) => current ?? next), []);
  useEffect(() => {
    // Browser history can leave the view while its confirmation is still open.
    const dismiss = () => setRequest(undefined);
    window.addEventListener('hashchange', dismiss, true);
    return () => window.removeEventListener('hashchange', dismiss, true);
  }, []);
  return (
    <ConfirmationContext.Provider value={confirm}>
      {children}
      {request && (
        <ConfirmDialog
          title={request.title}
          message={request.message}
          action={request.action}
          onResolve={(confirmed) => {
            setRequest(undefined);
            if (confirmed) request.onConfirm();
          }}
        />
      )}
    </ConfirmationContext.Provider>
  );
}

export function useConfirmation() {
  const confirm = useContext(ConfirmationContext);
  if (!confirm) throw new Error('ConfirmationProvider is missing.');
  return confirm;
}
