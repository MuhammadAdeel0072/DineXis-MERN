import { useId, useState } from 'react';
import { Phone } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Bottom, OrderHeader } from './parts';
import { useAction } from '../hooks/useAction';
import { useRider } from '../hooks/useRider';
import { callLink } from '../utils/order';

// The same list as the server's orderRules.
const REASONS = [
  ['customer_unreachable', 'Customer could not be reached'], ['wrong_address', 'Wrong address'], ['customer_refused', 'Customer refused the order'],
  ['customer_unable_to_pay', 'Customer could not pay'], ['vehicle_problem', 'Problem with the vehicle'], ['other', 'Other reason'],
];

/** Why the order could not be handed over. */
const FailureForm = ({ order, onBack, onDone }) => {
  const { t } = useTranslation();
  const { fail } = useRider();
  const { busy, run } = useAction();
  const id = useId();
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const other = reason === 'other';
  const submit = async (event) => {
    event.preventDefault();
    if (await run('fail', () => fail(order._id, { reason, note: note.trim() }))) onDone();
  };
  return (
    <form onSubmit={submit} className="flex-1 flex flex-col gap-4">
      <OrderHeader order={order} onBack={onBack} label={t('Go back')} />
      <fieldset className="space-y-3">
        <legend className="dx-title mb-4">{t('What happened?')}</legend>
        {REASONS.map(([key, label]) => (
          <label key={key} className={`flex items-center gap-3.5 min-h-14 px-4 py-3 rounded-[18px] border-2 cursor-pointer font-semibold transition duration-200 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-info has-[:focus-visible]:outline-offset-2 ${reason === key ? 'border-rust bg-peach' : 'border-line bg-card hover:bg-tint'}`}>
            <input type="radio" name={id} required checked={reason === key} onChange={() => setReason(key)} className="peer sr-only" />
            <span aria-hidden="true" className={`w-6 h-6 shrink-0 rounded-full bg-card ${reason === key ? 'border-[7px] border-rust' : 'border-2 border-edge'}`} />{t(label)}
          </label>
        ))}
      </fieldset>
      {reason && (
        <div className="dx-rise"><label htmlFor={`${id}-note`} className="dx-label">{other ? t('Tell us what happened') : t('Note (optional)')}</label>
          <textarea id={`${id}-note`} rows={2} required={other} minLength={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className="dx-input" /></div>
      )}
      {callLink(order) && <a href={callLink(order)} className="dx-link"><Phone className="w-5 h-5" aria-hidden="true" />{t('Call the customer once more')}</a>}
      <Bottom><button type="submit" disabled={Boolean(busy) || !reason} aria-busy={Boolean(busy)} className="dx-btn-danger dx-big">{busy ? t('Saving…') : t('Report')}</button></Bottom>
    </form>
  );
};

export default FailureForm;
