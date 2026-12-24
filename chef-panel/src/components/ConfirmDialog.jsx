import { useEffect, useRef } from "react";

/**
 * Confirmation for irreversible actions (error prevention).
 * Native <dialog>: Esc cancels, focus is trapped by the browser,
 * and focus returns to the trigger on close.
 */
const ConfirmDialog = ({ open, title, message, confirmLabel = "Confirm", cancelLabel = "Cancel", busy = false, onConfirm, onCancel }) => {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open ]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="dx-confirm-title"
      aria-describedby="dx-confirm-message"
      onCancel={(e) => { e.preventDefault(); if (!busy) onCancel(); }}
      className="dx-card w-[calc(100vw-2rem)] max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain m-auto backdrop:bg-black/70 text-soft-white"
    >
      <h2 id="dx-confirm-title" className="text-lg font-bold mb-2 break-words">{title}</h2>
      <p id="dx-confirm-message" className="text-sm text-muted mb-6 break-words">{message}</p>
      <div className="flex flex-col-reverse sm:flex-row gap-3 sm:justify-end">
        <button type="button" className="dx-btn dx-btn-ghost flex-1 min-h-[52px]" onClick={onCancel} disabled={busy} autoFocus>
          {cancelLabel}
        </button>
        <button type="button" className="dx-btn dx-btn-primary flex-1 min-h-[52px]" onClick={onConfirm} disabled={busy} aria-busy={busy}>
          {busy ? "Working…" : confirmLabel}
        </button>
      </div>
    </dialog>
  );
};

export default ConfirmDialog;
