import { useState } from 'react';
import api from '../../services/api';
import { useLoad } from '../../hooks/useLoad';
import { useSave } from '../../hooks/useSave';
import Dialog from '../Dialog';

const Form = ({ connection, data, onDone }) => {
  const [accounts, setAccounts] = useState(data.chosen);
  const { busy, save } = useSave();
  const submit = (event) => {
    event.preventDefault();
    save(() => api.put(`/integrations/connections/${connection._id}/accounts`, { accounts }), 'Accounts saved', onDone);
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-muted">Choose where each amount belongs. Your accountant knows. Xero does not let entries use bank accounts, so choose a clearing account for money that goes to a bank.</p>
      {data.accounts.map(({ key, label, needed }) => (
        <div key={key}><label htmlFor={`account-${key}`} className="dx-label">{label}{!needed && ' (when you use it)'}</label>
          <select id={`account-${key}`} required={needed} value={accounts[key] || ''} onChange={(e) => setAccounts({ ...accounts, [key]: e.target.value })} className="dx-input">
            <option value="">Not chosen</option>{data.options.map((o) => <option key={o.code} value={o.code}>{o.code} {o.name}</option>)}
          </select></div>
      ))}
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Save accounts'}</button>
    </form>
  );
};

const AccountsDialog = ({ connection, onClose, onSaved }) => {
  const { data, error, load } = useLoad(`/integrations/connections/${connection._id}/accounts`, 'The accounts could not be loaded.');
  return (
    <Dialog title={`Accounts in ${connection.name}`} onClose={onClose}>
      {error ? <div role="alert" className="dx-alert-error"><p className="flex-1">{error}</p><button type="button" onClick={load} className="dx-btn-ghost">Retry</button></div>
        : !data ? <div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading…</span></div>
          : <Form connection={connection} data={data} onDone={() => { onSaved(); onClose(); }} />}
    </Dialog>
  );
};

export default AccountsDialog;
