import { useConfirmation } from '../../ui/ConfirmationProvider';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { createSettingsEditor } from '../editor';
import { requestSettings } from '../../configuration/client';

export function useSettingsEditor() {
  const requestConfirmation = useConfirmation();
  const [editor] = useState(() => createSettingsEditor(requestSettings));
  const state = useSyncExternalStore(editor.subscribe, editor.getSnapshot);
  useEffect(() => {
    void editor.open();
    return () => editor.close();
  }, [editor]);
  return {
    ...state,
    edit: editor.edit,
    commitEdit: editor.commitEdit,
    discard: editor.discard,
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
        action: 'Discard',
        onConfirm: () => void editor.reload(),
      });
    },
  };
}
