import { useState } from 'react';
import { Answer, Field, Sheet } from './ui';
import { nameOf } from '../utils/orderText';

/** Riders can take the order after this, and it leaves the kitchen's screen. */
const OfferDialog = ({ order, busy, onOffer, onClose }) => {
  const [note, setNote] = useState('');
  return (
    <Sheet open title={`Offer ${nameOf(order)} to riders?`} onClose={() => { if (!busy) onClose(); }}>
      <form onSubmit={(event) => { event.preventDefault(); onOffer(note.trim()); }}>
        <Field label="Note for the rider (optional)" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} hint="The order then leaves this screen." />
        <Answer no="Wait" yes="Offer to riders" busy={busy} onNo={onClose} />
      </form>
    </Sheet>
  );
};

export default OfferDialog;
