// The building blocks every kitchen screen shares.
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, CircleCheck, Eye, EyeOff, Info, Search } from 'lucide-react';

export const Card = ({ title, action, children, className = '' }) => (
  <section aria-label={title} className={`dx-card p-5 md:p-[22px] min-w-0 ${className}`}>
    {title && <div className="flex flex-wrap items-center justify-between gap-3 mb-4"><h2 className="dx-h3">{title}</h2>{action}</div>}
    {children}
  </section>
);

const NOTICE = {
  error: ['bg-danger-bg', 'text-danger', AlertTriangle], warning: ['bg-warn-bg', 'text-warn', AlertTriangle],
  info: ['bg-info-bg', 'text-info', Info], success: ['bg-ok-bg', 'text-ok', CircleCheck],
};
/** A coloured message with an icon, and perhaps something to press. */
export const Notice = ({ kind = 'info', title, children, action, className = '' }) => {
  const [background, colour, Icon] = NOTICE[kind];
  return (
    <div data-kind={kind} role={kind === 'error' ? 'alert' : 'status'} className={`flex flex-wrap items-center gap-x-3 gap-y-3 px-4 py-3.5 rounded-2xl ${background} ${className}`}>
      <Icon className={`w-6 h-6 shrink-0 ${colour}`} aria-hidden="true" />
      <div className="flex-1 min-w-[9rem]">{title && <p className="font-semibold dx-break">{title}</p>}{children && <div className="text-[15px] dx-break">{children}</div>}</div>
      {action}
    </div>
  );
};

/** The first load failed: nothing can be shown yet. */
export const LoadError = ({ title, message, onRetry }) => (
  <Notice kind="error" title={title} action={<button type="button" onClick={onRetry} className="dx-btn-ghost">Try again</button>}>{message}</Notice>
);

export const Loading = ({ label, className = 'grid md:grid-cols-3 gap-4', count = 3, height = 'h-72' }) => (
  <div role="status" aria-label={label} className={className}>{Array.from({ length: count }, (_, i) => <div key={i} className={`dx-skeleton ${height}`} />)}<span className="sr-only">{label}…</span></div>
);

/** Nothing here, in the middle of the screen. */
export const Empty = ({ icon: Icon = Check, title, children, action }) => (
  <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 py-16 px-4">
    <Icon className="w-[88px] h-[88px] text-ok" strokeWidth={2} aria-hidden="true" />
    <h2 className="dx-huge">{title}</h2>
    {children && <div className="dx-name text-soft">{children}</div>}
    {action}
  </div>
);

export const Toggle = ({ label, showLabel = true, checked, onChange, disabled }) => (
  <label className={`flex items-center justify-between gap-4 min-h-14 cursor-pointer ${showLabel ? '' : 'min-w-14 justify-end'}`}>
    <span className={showLabel ? 'dx-text min-w-0' : 'sr-only'}>{label}</span>
    <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
    <span aria-hidden="true" className={`relative w-[52px] h-[30px] shrink-0 rounded-full transition duration-200 peer-focus-visible:outline-3 peer-focus-visible:outline-info peer-focus-visible:outline-offset-2 ${checked ? 'bg-[#1f7a4d]' : 'bg-edge'} ${disabled ? 'opacity-50' : ''}`}>
      <span className={`absolute top-[3px] left-[3px] w-6 h-6 rounded-full bg-white inline-flex items-center justify-center transition-transform duration-200 ${checked ? 'translate-x-[22px]' : ''}`}>{checked && <Check className="w-3.5 h-3.5 text-[#1f7a4d]" strokeWidth={3} />}</span>
    </span>
  </label>
);

export const Chips = ({ label, options, value, onChange }) => (
  <div role="group" aria-label={label} className="flex flex-wrap gap-2">
    {options.map(([id, text]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)} className="dx-chip">{text}</button>)}
  </div>
);

export const SearchField = ({ label, value, onChange }) => (
  <div className="relative w-full md:w-72">
    <Search className="absolute left-5 top-1/2 -translate-y-1/2 w-5 h-5 pointer-events-none" aria-hidden="true" />
    <input type="search" aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} className="dx-input !rounded-full !pl-12" />
  </div>
);

export const Pairs = ({ rows }) => (
  <dl className="space-y-2.5">{rows.map(([label, value, strong]) => <div key={label} className="flex items-baseline justify-between gap-4 text-[15px]"><dt className={strong ? 'font-bold' : 'text-soft'}>{label}</dt><dd className={`text-right dx-break ${strong ? 'font-bold text-lg' : 'font-semibold'}`}>{value}</dd></div>)}</dl>
);

/** A text field with its label, hint and mistake. Passwords can be shown. */
export const Field = ({ label, hint, error, type = 'text', className = '', ...input }) => {
  const id = useId();
  const [shown, setShown] = useState(false);
  const secret = type === 'password';
  return (
    <div className={className}>
      <label htmlFor={id} className="dx-label">{label}</label>
      <div className="relative">
        <input id={id} type={secret && shown ? 'text' : type} aria-invalid={error ? true : undefined} aria-describedby={error || hint ? `${id}-text` : undefined} className={`dx-input ${secret ? '!pr-14' : ''}`} {...input} />
        {secret && <button type="button" onClick={() => setShown(!shown)} aria-label={`${shown ? 'Hide' : 'Show'} ${label.toLowerCase()}`} className="absolute right-1 top-1/2 -translate-y-1/2 w-12 h-12 inline-flex items-center justify-center rounded-full text-soft hover:bg-tint">{shown ? <EyeOff className="w-5 h-5" aria-hidden="true" /> : <Eye className="w-5 h-5" aria-hidden="true" />}</button>}
      </div>
      {(error || hint) && <p id={`${id}-text`} className={error ? 'dx-field-error' : 'dx-hint'}>{error || hint}</p>}
    </div>
  );
};

/** A question over the page. Escape closes it, and the cursor returns to where it was. */
export const Sheet = ({ open, title, onClose, children, wide = false }) => {
  const id = useId();
  const panel = useRef(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    if (!open) return undefined;
    const before = document.activeElement;
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    (panel.current.querySelector('[data-first]') || panel.current).focus();
    const onKey = (event) => {
      if (event.key === 'Escape') close.current?.();
      if (event.key !== 'Tab') return;
      const inside = [...panel.current.querySelectorAll('a[href], button:not(:disabled), input:not(:disabled), select, textarea')];
      const [first, last] = [inside[0], inside.at(-1)];
      if (event.shiftKey ? [first, panel.current].includes(document.activeElement) : document.activeElement === last) { event.preventDefault(); (event.shiftKey ? last : first)?.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; before?.focus?.(); };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end md:items-center justify-center md:p-6 bg-sand/95" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} className={`dx-rise w-full ${wide ? 'md:max-w-[680px]' : 'md:max-w-[620px]'} max-h-[92dvh] overflow-y-auto overscroll-contain bg-card text-ink rounded-t-[32px] md:rounded-[32px] shadow-float px-5 pt-7 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:p-9 outline-none`}>
        <h2 id={id} className="dx-title mb-5 dx-break">{title}</h2>
        {children}
      </div>
    </div>,
    document.body,
  );
};

/** Two large buttons side by side: go back, or do it. */
export const Answer = ({ no, yes, busy, disabled, onNo, onYes }) => (
  <div className="grid grid-cols-2 gap-3.5 mt-6">
    <button type="button" onClick={onNo} disabled={busy} className="dx-btn-ghost dx-big">{no}</button>
    <button type={onYes ? 'button' : 'submit'} onClick={onYes} disabled={busy || disabled} aria-busy={busy} className="dx-btn-primary dx-big">{busy ? 'Saving…' : yes}</button>
  </div>
);
