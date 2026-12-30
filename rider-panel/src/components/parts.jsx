// Pieces of a delivery that several rider screens show.
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, MessageSquare, Phone } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { STATUS, callLink, nameOf, whatsappLink } from '../utils/order';

/** Numbers and names in Latin letters keep their order in an Urdu sentence. */
export const Ltr = ({ children, className }) => <bdi dir="ltr" className={className}>{children}</bdi>;

/** Short facts on one line, each in its own reading direction. */
export const Line = ({ parts }) => parts.filter(Boolean).map((part, i) => <Fragment key={i}>{i > 0 && ' · '}<bdi>{part}</bdi></Fragment>);

export const StatusBadge = ({ order }) => {
  const { t } = useTranslation();
  const [label, colour] = STATUS[order.status] || [order.status, ''];
  return <span className={`dx-badge shrink-0 ${colour}`}>{t(label)}</span>;
};

export const BackHeader = ({ to, onBack, label, title, end }) => {
  const icon = <ChevronLeft className="w-5 h-5 rtl:rotate-180" aria-hidden="true" />;
  return (
    <header className="flex items-center gap-3 min-w-0">
      {onBack ? <button type="button" onClick={onBack} aria-label={label} className="dx-round !w-12 !h-12">{icon}</button> : <Link to={to} aria-label={label} className="dx-round !w-12 !h-12">{icon}</Link>}
      <h1 className="dx-num flex-1 dx-break">{title}</h1>
      {end}
    </header>
  );
};
export const OrderHeader = ({ order, ...rest }) => {
  const { t } = useTranslation();
  return <BackHeader to="/orders" label={t('Back to deliveries')} title={<Ltr>{nameOf(order)}</Ltr>} end={<StatusBadge order={order} />} {...rest} />;
};

const STEPS = ['Go to the kitchen', 'Check and pick up', 'Drive to the customer', 'Hand over'];
export const Steps = ({ at }) => {
  const { t } = useTranslation();
  return (
    <div>
      <div aria-hidden="true" className="flex gap-1.5">{STEPS.map((step, i) => <span key={step} className={`flex-1 h-2 rounded-full transition-colors duration-300 ${i < at ? 'bg-ok' : i === at ? 'bg-brand' : 'bg-sand'}`} />)}</div>
      <p className="mt-2 text-[15px] font-semibold"><span className="sr-only">{t('Step {{n}} of 4', { n: at + 1 })}: </span>{t(STEPS[at])}</p>
    </div>
  );
};

/** The buttons that stay under the thumb. */
export const Bottom = ({ children }) => (
  <div className="sticky bottom-0 z-30 mt-auto -mx-4 px-4 pt-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] flex flex-col gap-2 bg-bar border-t border-line lg:rounded-t-3xl">{children}</div>
);

export const Contact = ({ order }) => {
  const { t } = useTranslation();
  const [call, chat] = [callLink(order), whatsappLink(order)];
  if (!call) return <p className="text-soft">{t('No phone number was given.')}</p>;
  return (
    <div className="grid grid-cols-2 gap-3">
      <a href={call} className="dx-btn-ghost !px-3"><Phone className="w-5 h-5" aria-hidden="true" />{t('Call')}</a>
      <a href={chat} target="_blank" rel="noopener noreferrer" className="dx-btn-ghost !px-3"><MessageSquare className="w-5 h-5" aria-hidden="true" />{t('WhatsApp')}</a>
    </div>
  );
};
