import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import api from '../../services/api';
import { useSave } from '../../hooks/useSave';
import Dialog from '../Dialog';
import { ENVIRONMENT, when } from '../../utils/integrationText';

const Setting = ({ field, value, onChange }) => {
  const id = `setting-${field.key}`;
  const help = field.help && <p id={`${id}-help`} className="text-xs text-muted mt-1">{field.help}</p>;
  const shared = { id, 'aria-describedby': field.help ? `${id}-help` : undefined };
  if (field.type === 'yes') {
    return (
      <div><label className="flex items-start gap-3 min-h-[44px] py-2 text-sm text-soft-white cursor-pointer"><input {...shared} type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0 accent-[var(--color-gold)]" />{field.label}</label>{help}</div>
    );
  }
  return (
    <div>
      <label htmlFor={id} className="dx-label">{field.label}{!field.required && field.type !== 'choice' && ' (optional)'}</label>
      {field.type === 'choice' ? (
        <select {...shared} value={value ?? ''} onChange={(e) => onChange(e.target.value)} className="dx-input"><option value="">Not chosen</option>{field.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
      ) : <input {...shared} type={field.date ? 'date' : field.type === 'number' ? 'number' : 'text'} min={field.min} max={field.max} maxLength={field.type === 'text' ? 200 : undefined} value={value ?? ''} onChange={(e) => onChange(e.target.value)} className={`dx-input ${field.date ? '[color-scheme:dark]' : ''}`} />}
      {help}
    </div>
  );
};

const Secret = ({ field, saved, value, onChange }) => {
  const [shown, setShown] = useState(false);
  const id = `secret-${field.key}`;
  return (
    <div>
      <label htmlFor={id} className="dx-label">{field.label}</label>
      <div className="relative">
        <input id={id} type={shown ? 'text' : 'password'} autoComplete="new-password" spellCheck="false" maxLength={4000} value={value} onChange={(e) => onChange(e.target.value)} placeholder={saved?.saved ? `Saved${saved.hint ? `, ends in ${saved.hint}` : ''}` : ''} aria-describedby={`${id}-help`} className="dx-input !pr-12" />
        <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? 'Hide what I type' : 'Show what I type'} className="absolute right-0 inset-y-0 w-11 flex items-center justify-center text-muted hover:text-soft-white">{shown ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>
      </div>
      <p id={`${id}-help`} className="text-xs text-muted mt-1">{saved?.saved ? `Saved ${when(saved.at)}. Leave it empty to keep it.` : field.help}</p>
    </div>
  );
};

/** Set up one provider account. What was saved as a credential is never shown again. */
const ConnectionDialog = ({ provider, connection, branches, onClose, onSaved }) => {
  const [environment, setEnvironment] = useState(connection?.environment || provider.environments[0]);
  const [branchId, setBranchId] = useState(connection?.branch || '');
  const [settings, setSettings] = useState(connection?.settings || {});
  const [secrets, setSecrets] = useState({});
  const { busy, save } = useSave();
  const submit = (event) => {
    event.preventDefault();
    const values = Object.fromEntries(provider.settings.filter((f) => settings[f.key] !== undefined).map((f) => [f.key, f.type === 'number' ? (settings[f.key] === '' ? '' : Number(settings[f.key])) : settings[f.key]]));
    save(() => api.put('/integrations/connections', { provider: provider.key, environment, ...(branchId && { branchId }), settings: values, secrets }), 'Saved', () => { onSaved(); onClose(); });
  };
  return (
    <Dialog title={`${connection ? 'Change' : 'Set up'} ${provider.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-5" autoComplete="off">
        {connection ? <p className="text-sm text-muted">{ENVIRONMENT[environment]} account</p> : provider.environments.length > 1 && (
          <fieldset><legend className="dx-label">Which account?</legend>
            <div className="grid sm:grid-cols-2 gap-2">
              {provider.environments.map((key) => (
                <label key={key} className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer ${environment === key ? 'border-gold bg-gold/10' : 'border-white/10'}`}>
                  <input type="radio" name="environment" value={key} checked={environment === key} onChange={() => setEnvironment(key)} className="mt-1 accent-[var(--color-gold)]" />
                  <span><strong className="block text-soft-white">{ENVIRONMENT[key]}</strong><span className="text-xs text-muted">{key === 'sandbox' ? 'For trying it out. Nothing counts.' : 'Real money and real records.'}</span></span>
                </label>
              ))}
            </div>
            {environment === 'sandbox' && provider.sandboxNote && <p className="text-sm text-muted mt-2">{provider.sandboxNote}</p>}
          </fieldset>
        )}
        {!connection && provider.perBranch && branches.length > 0 && (
          <div><label htmlFor="connection-branch" className="dx-label">Branch</label>
            <select id="connection-branch" value={branchId} onChange={(e) => setBranchId(e.target.value)} className="dx-input"><option value="">Main branch</option>{branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}</select></div>
        )}
        {provider.secrets.map((field) => <Secret key={field.key} field={field} saved={connection?.secrets[field.key]} value={secrets[field.key] || ''} onChange={(value) => setSecrets({ ...secrets, [field.key]: value })} />)}
        {provider.settings.map((field) => <Setting key={field.key} field={field} value={settings[field.key]} onChange={(value) => setSettings({ ...settings, [field.key]: value })} />)}
        <p className="text-xs text-muted">Credentials are locked before they are stored and cannot be read here again. <a href={provider.docs} target="_blank" rel="noreferrer" className="text-gold underline">{provider.name} guide</a></p>
        <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Dialog>
  );
};

export default ConnectionDialog;
