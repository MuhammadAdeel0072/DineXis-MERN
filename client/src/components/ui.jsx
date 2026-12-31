// The building blocks every page shares.
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Check, ChevronLeft, CircleCheck, Info, Minus, Plus } from 'lucide-react';
import { money } from '../utils/money';

/** The top of a page. On phones a back arrow and a small title, or a large title on the main pages. */
export const PageHead = ({ title, back, backTo, onBack, children, className = '' }) => {
  const navigate = useNavigate();
  const goBack = () => { if (onBack) onBack(); else if (backTo) navigate(backTo); else if (window.history.state?.idx > 0) navigate(-1); else navigate('/'); };
  const small = back || backTo || onBack;
  return (
    <div className={`flex items-center gap-2 pt-5 pb-5 md:pt-4 md:pb-8 ${className}`}>
      {small && <button type="button" onClick={goBack} aria-label="Back" className="dx-touch -ml-3 inline-flex items-center justify-center rounded-full hover:bg-tint"><ChevronLeft className="w-6 h-6" aria-hidden="true" /></button>}
      <h1 className={`flex-1 min-w-0 ${small ? 'font-head font-bold text-[1.375rem] md:text-[2.75rem] md:font-extrabold leading-tight' : 'dx-title'}`}>{title}</h1>
      {children}
    </div>
  );
};

/** On phones it stays at the bottom of the screen; on larger screens it stands where it is written. */
export const ActionBar = ({ children, className = '' }) => (
  <>
    <div aria-hidden="true" className="h-32 md:hidden" />
    <div className={`fixed inset-x-0 bottom-0 z-40 bg-card border-t border-line px-5 pt-4 dx-safe-bottom md:static md:z-auto md:bg-transparent md:border-0 md:p-0 ${className}`}>{children}</div>
  </>
);

export const Stepper = ({ qty, onChange, name, min = 1, max }) => (
  <div role="group" aria-label={name ? `Quantity of ${name}` : 'Quantity'} className="inline-flex items-center shrink-0 rounded-full border border-line bg-card p-1">
    <button type="button" aria-label={name ? `Decrease quantity of ${name}` : 'Decrease quantity'} disabled={qty <= min} onClick={() => onChange(qty - 1)} className="dx-touch inline-flex items-center justify-center rounded-full bg-tint hover:bg-peach disabled:opacity-50 disabled:cursor-not-allowed"><Minus className="w-4 h-4" aria-hidden="true" /></button>
    <span aria-live="polite" className="w-9 text-center font-bold">{qty}</span>
    <button type="button" aria-label={name ? `Increase quantity of ${name}` : 'Increase quantity'} disabled={qty >= max} onClick={() => onChange(qty + 1)} className="dx-plus disabled:opacity-50 disabled:cursor-not-allowed"><Plus className="w-4 h-4" aria-hidden="true" /></button>
  </div>
);

/** One of several, as a card with a radio button. */
export const Choice = ({ title, text, end, children, className = '', ...input }) => (
  <label className={`dx-choice ${className}`}>
    <input type="radio" {...input} />
    <span className="flex-1 min-w-0"><span className="block font-semibold dx-break">{title}</span>{text && <span className="block text-sm text-soft dx-break">{text}</span>}{children}</span>
    {end && <span className="font-semibold whitespace-nowrap">{end}</span>}
  </label>
);

export const Toggle = ({ label, checked, onChange, disabled }) => (
  <label className="flex items-center justify-between gap-4 min-h-[52px] cursor-pointer">
    <span className="min-w-0">{label}</span>
    <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
    <span aria-hidden="true" className={`relative w-[52px] h-[30px] shrink-0 rounded-full transition duration-200 peer-focus-visible:outline-3 peer-focus-visible:outline-info peer-focus-visible:outline-offset-2 ${checked ? 'bg-[#1f7a4d]' : 'bg-edge'} ${disabled ? 'opacity-50' : ''}`}>
      <span className={`absolute top-[3px] left-[3px] w-6 h-6 rounded-full bg-white inline-flex items-center justify-center transition-transform duration-200 ${checked ? 'translate-x-[22px]' : ''}`}>{checked && <Check className="w-3.5 h-3.5 text-[#1f7a4d]" strokeWidth={3} />}</span>
    </span>
  </label>
);

const NOTICE = {
  error: ['bg-danger-bg', 'text-danger', AlertTriangle], warning: ['bg-warn-bg', 'text-warn', AlertTriangle],
  info: ['bg-info-bg', 'text-info', Info], success: ['bg-ok-bg', 'text-ok', CircleCheck],
};
/** A coloured message with an icon, and perhaps something to press. */
export const Notice = ({ kind = 'info', title, children, action, className = '', ...rest }) => {
  const [background, colour, Icon] = NOTICE[kind];
  return (
    <div data-kind={kind} role={kind === 'error' ? 'alert' : 'status'} className={`dx-notice ${background} ${className}`} {...rest}>
      <Icon className={`w-6 h-6 shrink-0 ${colour}`} aria-hidden="true" />
      <div className="flex-1 min-w-[9rem]">{title && <p className="font-semibold dx-break">{title}</p>}{children && <div className="text-sm dx-break">{children}</div>}</div>
      {action}
    </div>
  );
};

/** Steps as bars: done is green, now is orange. */
export const Bars = ({ steps, now, label, showNames = true }) => (
  <ol aria-label={label} className="flex gap-2">
    {steps.map((name, i) => (
      <li key={name} aria-current={i === now ? 'step' : undefined} className="flex-1 min-w-0">
        <span aria-hidden="true" className={`block h-1.5 rounded-full transition-colors duration-300 ${i < now ? 'bg-[#1f7a4d]' : i === now ? 'bg-brand' : 'bg-sand'}`} />
        <span className={showNames ? `block mt-2 text-sm ${i === now ? 'font-bold text-ink' : 'text-soft'}` : 'sr-only'}>{showNames && `${i + 1}. `}{name}</span>
        <span className="sr-only">{i < now ? ' (done)' : i === now ? ' (now)' : ''}</span>
      </li>
    ))}
  </ol>
);

/** A question over the page: from below on phones, in the middle on larger screens. */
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
    panel.current.focus();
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
    <div className="fixed inset-0 z-[100] flex items-end md:items-center justify-center md:p-6 bg-black/45" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} className={`dx-rise w-full ${wide ? 'md:max-w-3xl' : 'md:max-w-md'} max-h-[92dvh] overflow-y-auto overscroll-contain bg-card text-ink rounded-t-[32px] md:rounded-[32px] shadow-float px-5 pt-7 md:px-8 md:pt-8 md:pb-8 dx-safe-bottom outline-none`}>
        <h2 id={id} className="font-head font-extrabold text-[1.75rem] leading-tight mb-3 dx-break">{title}</h2>
        {children}
      </div>
    </div>,
    document.body,
  );
};

export const Sum = ({ label, value, strong }) => (
  <div className={`flex items-baseline justify-between gap-4 ${strong ? 'font-bold text-lg' : ''}`}><dt className={strong ? '' : 'text-soft'}>{label}</dt><dd className={`whitespace-nowrap ${strong ? 'text-xl' : 'font-semibold'}`}>{typeof value === 'number' ? money(value) : value}</dd></div>
);

/** In place of an amount that is being worked out. */
export const Working = () => <span className="dx-skeleton inline-block align-middle w-20 h-5 !rounded-lg"><span className="sr-only">Working it out…</span></span>;

export const Loading = ({ label, children }) => <div role="status" aria-label={label} className="space-y-4">{children || [0, 1, 2].map((i) => <div key={i} className="dx-skeleton h-[116px]" />)}<span className="sr-only">{label}…</span></div>;

export const Empty = ({ icon: Icon, title, children, action }) => (
  <div className="dx-empty">{Icon && <span className="dx-tile w-16 h-16 mb-5"><Icon className="w-7 h-7" aria-hidden="true" /></span>}<h2 className="text-2xl text-ink mb-2">{title}</h2>{children && <div className="mb-6 max-w-md mx-auto">{children}</div>}{action}</div>
);
