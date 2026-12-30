import { useState } from 'react';
import api from '../services/api';
import Dialog from './Dialog';
import { Card, Notice, Toggle } from './ui';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import { LoadError, Loading } from './stock/parts';

// Where each permission stands: by the first part of its name.
const GROUPS = [
  ['Orders and tables', ['orders', 'tables', 'reservations', 'ordering', 'riders.assign']],
  ['Money', ['pos', 'shifts', 'payments', 'expenses', 'riders.settle', 'finance', 'day', 'reports']],
  ['Menu, stock and team', []], // and whatever else there is
];
const groupOf = (key) => GROUPS.find(([, starts]) => starts.some((s) => key === s || key.startsWith(`${s}.`)))?.[0] || GROUPS[2][0];

/** What one person may do, on top of or below what is usual for the role. */
const AccessDialog = ({ staff, branch, onClose }) => {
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
  const owner = data?.role === 'admin';
  const added = list.filter((p) => !p.usual && allowed.includes(p.key)).length;
  const taken = list.filter((p) => p.usual && !allowed.includes(p.key)).length;
  const changes = [added && `You added ${added}.`, taken && `You took away ${taken}.`].filter(Boolean).join(' ');
  return (
    <Dialog page title={`Access of ${staff.name}`} note={`${[staff.role, branch].filter(Boolean).join(' · ')}. Changes count at once.`} onClose={onClose} actions={data && <>
      <button type="button" disabled={busy} onClick={() => save(() => api.post(`/staff/${staff._id}/signout`), `${staff.name} is signed out on every device`, onClose)} className="dx-btn-danger">Sign out everywhere</button>
      {!owner && <button type="button" disabled={busy || !changed} onClick={() => save(() => api.put(`/staff/${staff._id}/permissions`, { allowed }), 'Permissions saved', onClose)} className="dx-btn-primary">{busy ? 'Saving…' : 'Save'}</button>}
    </>}>
      <LoadError error={error} load={load} />
      {!data ? !error && <Loading /> : owner ? <Notice>An owner may do everything.</Notice> : (
        <>
          <Notice action={added + taken > 0 && <button type="button" onClick={() => setChanged(list.filter((p) => p.usual).map((p) => p.key))} className="dx-btn-ghost dx-small">Usual for the role</button>}>
            {changes ? `The rest are the usual ${staff.role.toLowerCase()} permissions. ${changes}` : `These are the usual ${staff.role.toLowerCase()} permissions.`} A new role starts with its usual ones again.
          </Notice>
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5 items-start">
            {GROUPS.map(([title]) => {
              const mine = list.filter((p) => groupOf(p.key) === title);
              return mine.length > 0 && (
                <Card key={title} title={title}>
                  {mine.map((p) => <Toggle key={p.key} checked={allowed.includes(p.key)} onChange={() => toggle(p)}
                    label={<>{p.label}{allowed.includes(p.key) !== p.usual && <span className={`dx-badge ml-2 ${p.usual ? '' : 'dx-badge-gold'}`}>{p.usual ? 'Taken away' : 'Added'}</span>}</>} />)}
                </Card>
              );
            })}
          </div>
        </>
      )}
    </Dialog>
  );
};

export default AccessDialog;
