import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, X } from 'lucide-react';

/** A window over the page, or with `page` a whole page of its own. Escape closes it and focus returns to the opener. */
const Dialog = ({ title, onClose, children, wide = false, page = false, note, actions }) => {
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

  if (page) {
    return createPortal(
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[100] bg-page text-ink overflow-y-auto overscroll-contain outline-none">
        <div className="dx-rise max-w-[1140px] mx-auto px-5 md:px-8 py-6 md:py-10 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-[22px]">
          <div className="flex flex-wrap items-center justify-between gap-4"><div className="min-w-0"><h2 className="dx-title dx-break">{title}</h2>{note && <p className="text-soft text-[15px] mt-1 max-w-2xl">{note}</p>}</div>
            <div className="flex flex-wrap gap-2.5"><button type="button" onClick={onClose} className="dx-btn-ghost"><ChevronLeft className="w-4 h-4" aria-hidden="true" />Back</button>{actions}</div></div>
          {children}
        </div>
      </div>,
      document.body
    );
  }

  return createPortal(
    <div className="fixed inset-0 z-[100] bg-sand/95 flex items-end sm:items-center justify-center sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`dx-rise bg-card text-ink rounded-t-[28px] sm:rounded-[28px] w-full ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'} max-h-[92dvh] flex flex-col shadow-float outline-none`}>
        <div className="flex items-center justify-between gap-4 px-5 sm:px-7 pt-5 sm:pt-6 pb-2">
          <h2 className="dx-h2 min-w-0 dx-break">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="dx-round"><X className="w-5 h-5" aria-hidden="true" /></button>
        </div>
        <div className="px-5 sm:px-7 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-7 overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </div>,
    document.body
  );
};

export default Dialog;
