import { useState } from 'react';

/** Ask why before something is taken back. `max`: also ask how many. */
const ReasonForm = ({ children, action, max, busy, onSubmit }) => {
  const [reason, setReason] = useState('');
  const [qty, setQty] = useState('1');
  return (
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); onSubmit({ reason: reason.trim(), qty: Number(qty) }); }}>
      {children}
      {max > 1 && (
        <div><label htmlFor="reason-qty" className="dx-label">How many</label>
          <input id="reason-qty" type="number" min="1" max={max} step="1" required value={qty} onChange={(e) => setQty(e.target.value)} className="dx-input" /></div>
      )}
      <div><label htmlFor="reason-text" className="dx-label">Reason</label>
        <input id="reason-text" data-autofocus required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className="dx-input" /></div>
      <button type="submit" disabled={busy} className="dx-btn-danger w-full">{busy ? 'Saving…' : action}</button>
    </form>
  );
};

export default ReasonForm;
