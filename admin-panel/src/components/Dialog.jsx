import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

/** A window over the page. Escape closes it and focus returns to the opener. */
const Dialog = ({ title, onClose, children, wide = false }) => {
  const panel = useRef(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });

  useEffect(() => {
    const opener = document.activeElement;
    (panel.current?.querySelector('[data-autofocus]') || panel.current)?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') close.current();
      if (event.key !== 'Tab') return;
      const items = [...panel.current.querySelectorAll('button, input, select, textarea, a[href]')].filter((el) => !el.disabled);
      if (!items.length) return;
      const [first, last] = [items[0], items[items.length - 1]];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); opener?.focus?.(); };
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-[100] bg-black/70 flex items-center justify-center p-4" onClick={onClose}>
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        className={`bg-surface border border-white/10 rounded-3xl w-full ${wide ? 'max-w-2xl' : 'max-w-md'} max-h-[90dvh] flex flex-col shadow-2xl outline-none`}
      >
        <div className="flex items-center justify-between gap-4 px-5 sm:px-6 py-4 border-b border-white/10">
          <h2 className="text-lg font-bold text-soft-white min-w-0 break-words">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="dx-touch inline-flex items-center justify-center text-muted hover:text-gold">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
        <div className="p-5 sm:p-6 overflow-y-auto">{children}</div>
      </div>
    </div>,
    document.body
  );
};

export default Dialog;
