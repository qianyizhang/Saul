import { useConfirmation } from '../../ui/ConfirmationProvider';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createSettingsEditor } from '../editor';
import { requestSettings } from '../../configuration/client';

export function useSettingsEditor(onDirty?: (dirty: boolean) => void) {
  const requestConfirmation = useConfirmation();
  const [editor] = useState(() => createSettingsEditor(requestSettings));
  const state = useSyncExternalStore(editor.subscribe, editor.getSnapshot);
  const notifyDirty = useRef(onDirty);
  notifyDirty.current = onDirty;
  useEffect(() => {
    let previous = editor.getSnapshot().dirty;
    const unsubscribe = editor.subscribe(() => {
      const dirty = editor.getSnapshot().dirty;
      if (dirty !== previous) {
        previous = dirty;
        notifyDirty.current?.(dirty);
      }
    });
    void editor.open();
    return () => {
      unsubscribe();
      editor.close();
    };
  }, [editor]);
  useEffect(() => {
    if (!state.dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [state.dirty]);
  return {
    ...state,
    edit: editor.edit,
    configurationForProviderTest: editor.configurationForProviderTest,
    save: editor.save,
    reviewLatest: editor.reviewLatest,
    applyReview: editor.applyReview,
    cancelReview: editor.cancelReview,
    resetInvalidSettings: editor.resetInvalidSettings,
    setCredentialOwner: editor.setCredentialOwner,
    finishConnection: editor.finishConnection,
    manageConnection: editor.manageConnection,
    reload: () => {
      if (!editor.getSnapshot().dirty) {
        void editor.reload();
        return;
      }
      requestConfirmation({
        title: 'Discard settings draft?',
        message: 'This replaces your draft with the latest saved settings.',
        action: 'Discard and reload',
        onConfirm: () => void editor.reload(),
      });
    },
  };
}
