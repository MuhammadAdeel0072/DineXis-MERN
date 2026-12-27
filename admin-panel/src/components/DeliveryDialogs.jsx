import { useState, useEffect } from 'react';
import api from '../services/api';
import Dialog from './Dialog';
import { errorText, orderName, FAILURE_REASONS } from '../utils/orderText';

/** Choose, change or take off the rider. onSave({ riderId, reason }) */
export const RiderDialog = ({ order, busy, onSave, onClose }) => {
  const [riders, setRiders] = useState(null);
  const [error, setError] = useState('');
  const [riderId, setRiderId] = useState('');
  const [reason, setReason] = useState('');
  const current = order.rider?._id || order.rider;
  useEffect(() => {
    api.get('/delivery/riders').then((res) => setRiders(res.data.riders.filter((r) => r.available)))
      .catch((err) => setError(errorText(err, 'Riders could not be loaded.')));
  }, []);
  const submit = (event) => { event.preventDefault(); onSave({ riderId: riderId === 'none' ? null : riderId, reason }); };
  return (
    <Dialog title={`Rider for ${orderName(order)}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="dx-alert-error text-sm">{error}</p>}
        {current && <p className="text-sm text-muted">Now with {order.riderName || 'a rider'}.</p>}
        <div>
          <label htmlFor="assign-rider" className="dx-label">Rider</label>
          <select id="assign-rider" data-autofocus required disabled={!riders} value={riderId} onChange={(e) => setRiderId(e.target.value)} className="dx-input">
            <option value="">{riders ? 'Choose' : 'Loading…'}</option>
            {riders?.filter((r) => r._id !== current || order.status === 'DELIVERY_FAILED').map((r) => <option key={r._id} value={r._id}>{r.name} ({r.activeOrders} open)</option>)}
            {current && <option value="none">Nobody: offer it to all riders</option>}
          </select>
          {riders?.length === 0 && <p className="text-sm text-muted mt-2">No rider is working at the moment.</p>}
        </div>
        <div>
          <label htmlFor="assign-reason" className="dx-label">Reason (optional)</label>
          <input id="assign-reason" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className="dx-input" />
        </div>
        <button type="submit" disabled={busy || !riderId} className="dx-btn-primary w-full disabled:opacity-50">Save</button>
      </form>
    </Dialog>
  );
};

/** Report a failed delivery for the rider. onSave({ reason, note }) */
export const FailureDialog = ({ order, busy, onSave, onClose }) => {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  return (
    <Dialog title={`${orderName(order)} was not delivered`} onClose={onClose}>
      <form onSubmit={(event) => { event.preventDefault(); onSave({ reason, note }); }} className="space-y-4">
        <div>
          <label htmlFor="fail-reason" className="dx-label">Why?</label>
          <select id="fail-reason" data-autofocus required value={reason} onChange={(e) => setReason(e.target.value)} className="dx-input">
            <option value="">Choose</option>
            {Object.entries(FAILURE_REASONS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="fail-note" className="dx-label">{reason === 'other' ? 'What happened?' : 'Note (optional)'}</label>
          <input id="fail-note" required={reason === 'other'} minLength={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className="dx-input" />
        </div>
        <button type="submit" disabled={busy || !reason} className="dx-btn-danger w-full disabled:opacity-50">Report failed delivery</button>
      </form>
    </Dialog>
  );
};
