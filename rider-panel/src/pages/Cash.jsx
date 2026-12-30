import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Line, Ltr } from '../components/parts';
import { Card, LoadError, Loading } from '../components/ui';
import { useCash } from '../hooks/useCash';
import { dateTime } from '../utils/dates';
import { rupees } from '../utils/order';

const name = (person) => [person?.firstName, person?.lastName].filter(Boolean).join(' ');

/** Delivery cash I hold, and what I handed in before. */
const Cash = () => {
  const { t } = useTranslation();
  const { data, error, load } = useCash();
  const problem = error !== null && <LoadError title={t('Your cash could not be loaded')} message={error || t('Check your connection and try again.')} onRetry={load} />;
  const difference = (s) => `${t(s.difference < 0 ? '{{amount}} missing' : '{{amount}} too much', { amount: rupees(Math.abs(s.difference)) })}${s.reason ? `: ${s.reason}` : ''}${s.status === 'review' ? ` (${t('being checked')})` : ''}`;

  return (
    <>
      <h1 className="dx-title">{t('My cash')}</h1>
      {problem}
      {!data ? !problem && <Loading label={t('Loading your cash')} className="space-y-4" count={2} height="h-40" /> : (
        <>
          <section aria-labelledby="cash-now" className="rounded-3xl bg-ink text-page p-5">
            <h2 id="cash-now" className="font-semibold">{t('Cash to hand in')}</h2>
            <p className="dx-huge dx-break my-2"><Ltr>{rupees(data.cashInHand)}</Ltr></p>
            <p className="text-sm">{data.payments.length ? t('Hand it to the cashier at the counter.') : t('You hold no delivery cash.')}</p>
          </section>
          {data.payments.length > 0 && (
            <Card title={t('From these orders')}>
              <ul className="space-y-2.5 text-[15px]">
                {data.payments.map((p) => <li key={p._id} className="flex justify-between gap-4"><span className="text-soft dx-break"><Line parts={[`#${p.order?.orderNumber}`, dateTime(p.paidAt)]} /></span><Ltr className="font-semibold shrink-0">{rupees(p.amount)}</Ltr></li>)}
                <li className="flex justify-between gap-4 font-bold pt-1"><span>{t('Total')}</span><Ltr>{rupees(data.cashInHand)}</Ltr></li>
              </ul>
            </Card>
          )}
          <Card title={t('Handed in')}>
            {data.settlements.length === 0 ? <p className="text-soft">{t('Nothing yet.')}</p> : (
              <ul className="divide-y divide-line -my-3">
                {data.settlements.map((s) => (
                  <li key={s._id} className="flex items-center gap-3.5 py-3">
                    <span className="dx-tile !bg-ok-bg !text-ok"><Check className="w-5 h-5" aria-hidden="true" /></span>
                    <div className="flex-1 min-w-0"><p className="font-semibold">{dateTime(s.createdAt)}</p><p className="text-sm text-soft dx-break">{name(s.receivedBy) ? t('Received by {{name}}', { name: name(s.receivedBy) }) : t('Received at the counter')}</p>{s.difference !== 0 && <p className="text-sm text-danger dx-break">{difference(s)}</p>}</div>
                    <Ltr className="font-semibold shrink-0">{rupees(s.receivedCash)}</Ltr>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </>
  );
};

export default Cash;
