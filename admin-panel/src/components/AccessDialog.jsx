import { useState } from 'react';
import api from '../services/api';
import Dialog from './Dialog';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import { LoadError, Loading } from './stock/parts';

/** What one person may do, on top of or below what is usual for the role. */
const AccessDialog = ({ staff, onClose }) => {
  const { data, error, load } = useLoad(`/staff/${staff._id}/permissions`, 'The permissions could not be loaded.');
  const { busy, save } = useSave();
  const [changed, setChanged] = useState(null);
  const list = data?.permissions || [];
  const allowed = changed || list.filter((p) => p.allowed).map((p) => p.key);
  const toggle = ({ key, needs }) => {
    if (!allowed.includes(key)) { setChanged([...new Set([...allowed, key, ...(needs ? [needs] : [])])]); return; }
    // What cannot work without it goes too.
    setChanged(allowed.filter((other) => other !== key && list.find((p) => p.key === other)?.needs !== key));
  };
  return (
    <Dialog wide title={`Access of ${staff.name}`} onClose={onClose}>
      <LoadError error={error} load={load} />
      {!data ? !error && <Loading /> : (
        <div className="space-y-4">
          {data.role === 'admin' ? <p className="text-soft-white">An owner may do everything.</p> : (
            <>
              <p className="text-sm text-muted">Changes count at once. A new role starts with its usual permissions again.</p>
              <ul className="grid sm:grid-cols-2 gap-x-6">{list.map((p) => (
                <li key={p.key}><label className="flex items-start gap-3 min-h-[44px] py-2 text-soft-white">
                  <input type="checkbox" checked={allowed.includes(p.key)} onChange={() => toggle(p)} className="w-5 h-5 mt-0.5 shrink-0 accent-[#d4af37]" />
                  <span className="min-w-0">{p.label}{allowed.includes(p.key) !== p.usual && <span className="block text-xs text-gold">{p.usual ? 'Usual for this role' : 'Extra for this person'}</span>}</span>
                </label></li>
              ))}</ul>
              <div className="flex flex-wrap gap-3">
                <button type="button" onClick={() => setChanged(list.filter((p) => p.usual).map((p) => p.key))} className="dx-btn-ghost flex-1">Usual for the role</button>
                <button type="button" disabled={busy || !changed} onClick={() => save(() => api.put(`/staff/${staff._id}/permissions`, { allowed }), 'Permissions saved', onClose)} className="dx-btn-primary flex-1">{busy ? 'Saving…' : 'Save permissions'}</button>
              </div>
            </>
          )}
          <div className="pt-4 border-t border-white/10 space-y-2">
            <p className="text-sm text-muted">Lost a phone, or left a shared computer signed in?</p>
            <button type="button" disabled={busy} onClick={() => save(() => api.post(`/staff/${staff._id}/signout`), `${staff.name} is signed out on every device`, onClose)} className="dx-btn-ghost w-full">Sign out on every device</button>
          </div>
        </div>
      )}
    </Dialog>
  );
};

export default AccessDialog;
