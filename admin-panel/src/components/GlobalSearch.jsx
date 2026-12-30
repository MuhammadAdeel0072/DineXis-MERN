import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { mayOpen } from '../utils/pageAccess';

const PLACES = [['/orders', 'orders', 'order number, name or phone'], ['/menu', 'dishes', 'dish name'], ['/users', 'customers', 'name, email or phone']];

/** Looks where someone may look: orders, dishes and customers. */
const GlobalSearch = ({ onGo, className = '' }) => {
  const { can } = useAuth();
  const go = useNavigate();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const places = PLACES.filter(([path]) => mayOpen(can, path));
  if (!places.length) return null;
  const look = (path) => { go(`${path}?search=${encodeURIComponent(text.trim())}`); setText(''); setOpen(false); onGo?.(); };
  return (
    <form ref={box} role="search" className={`relative ${className}`} onSubmit={(e) => { e.preventDefault(); if (text.trim()) look(places[0][0]); }} onBlur={(e) => { if (!box.current.contains(e.relatedTarget)) setOpen(false); }} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
      <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-soft pointer-events-none" aria-hidden="true" />
      <input type="search" aria-label="Find an order, guest or dish" placeholder="Find an order, guest or dish" value={text} onChange={(e) => { setText(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} className="dx-input !min-h-[46px] !rounded-full !pl-11" />
      {open && text.trim() && (
        <ul className="dx-rise absolute z-50 top-full mt-2 inset-x-0 dx-card shadow-float p-2">
          {places.map(([path, what, by]) => <li key={path}><button type="button" onClick={() => look(path)} className="w-full text-left min-h-12 px-3 py-2 rounded-[14px] hover:bg-tint"><span className="block font-semibold text-[15px]">Find “{text.trim()}” in {what}</span><span className="block text-[13px] text-soft">By {by}</span></button></li>)}
        </ul>
      )}
    </form>
  );
};

export default GlobalSearch;
