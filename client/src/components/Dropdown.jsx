import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

/** A labelled choice that opens a menu. Options: { value, label, count }. */
const Dropdown = ({ label, value, options, onChange, align = 'left', className = '' }) => {
  const id = useId();
  const box = useRef(null);
  const list = useRef(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const at = Math.max(0, options.findIndex((o) => o.value === value));

  useEffect(() => {
    if (!open) return undefined;
    const onPress = (e) => { if (!box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', onPress);
    return () => document.removeEventListener('pointerdown', onPress);
  }, [open]);
  useEffect(() => { if (open) list.current.children[active]?.scrollIntoView({ block: 'nearest' }); }, [open, active]);

  const show = () => { setActive(at); setOpen(true); };
  const choose = (option) => { onChange(option.value); setOpen(false); };
  const onKeyDown = (e) => {
    if (e.key === 'Tab') { setOpen(false); return; }
    if (e.key === 'Escape') { if (open) { e.preventDefault(); setOpen(false); } return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' '].includes(e.key)) return;
    e.preventDefault();
    if (!open) show();
    else if (e.key === 'Enter' || e.key === ' ') choose(options[active]);
    else setActive({ ArrowDown: Math.min(active + 1, options.length - 1), ArrowUp: Math.max(active - 1, 0), Home: 0, End: options.length - 1 }[e.key]);
  };

  return (
    <div ref={box} className={`relative min-w-0 ${className}`}>
      <button
        type="button" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-list`} aria-labelledby={`${id}-label ${id}-value`}
        aria-activedescendant={open ? `${id}-${active}` : undefined} onClick={() => (open ? setOpen(false) : show())} onKeyDown={onKeyDown}
        className={`w-full min-h-[58px] pl-4 pr-3 py-2 flex items-center gap-2 rounded-[18px] bg-card border text-left transition duration-200 hover:bg-tint ${open ? 'border-rust' : 'border-edge'}`}
      >
        <span className="flex-1 min-w-0"><span id={`${id}-label`} className="block text-[13px] leading-tight text-soft">{label}</span><span id={`${id}-value`} className="block font-semibold leading-snug truncate">{options[at]?.label}</span></span>
        <ChevronDown className={`w-5 h-5 shrink-0 text-rust transition-transform duration-200 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <ul ref={list} id={`${id}-list`} role="listbox" aria-labelledby={`${id}-label`} className={`dx-rise absolute top-full mt-2 z-40 ${align === 'right' ? 'right-0' : 'left-0'} w-full min-w-[min(270px,calc(100vw-2.5rem))] max-h-[min(340px,55dvh)] overflow-y-auto overscroll-contain p-2 rounded-[22px] bg-card border border-line shadow-float`}>
          {options.map((option, i) => (
            <li
              key={option.value} id={`${id}-${i}`} role="option" aria-selected={i === at} onClick={() => choose(option)} onPointerMove={() => { if (i !== active) setActive(i); }}
              className={`flex items-center gap-3 min-h-[46px] px-3 rounded-[14px] cursor-pointer ${i === at ? 'bg-peach font-semibold' : ''} ${i === active && i !== at ? 'bg-tint' : ''}`}
            >
              <span className="flex-1 min-w-0 truncate">{option.label}</span>
              {option.count !== undefined && <span className="text-sm text-soft">{option.count}</span>}
              <Check className={`w-4 h-4 shrink-0 text-rust ${i === at ? '' : 'invisible'}`} aria-hidden="true" />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default Dropdown;
