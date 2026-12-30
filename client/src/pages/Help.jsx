import { Link } from 'react-router-dom';
import { ChevronRight, Phone } from 'lucide-react';
import { PageHead } from '../components/ui';
import { useHours } from '../hooks/useHours';
import { useBusinessSettings } from '../services/settingsService';
import { hour } from '../utils/money';

const TOPICS = [
  ['Orders', [
    ['How do I place an order?', 'Add dishes to your cart, then go to checkout and choose how to receive and pay for them.', '/menu', 'See the menu'],
    ['How do I follow or cancel my order?', 'Open it under your orders. You see every step, and can cancel until the kitchen starts. After delivery you can rate it there.', '/orders', 'My orders'],
    ['What does delivery cost?', 'It depends on your area. The fee, and any smallest order, is shown at checkout before you confirm.'],
    ['Can I order the same food again?', 'Yes. Choose “Reorder” on a past order. The dishes go into your cart, so you can check them before paying.', '/order-history', 'Past orders'],
  ]],
  ['Tables', [
    ['How do I book a table?', 'Choose a date, a time and the number of guests. The restaurant confirms your booking.', '/reservation', 'Book a table'],
    ['Where can I see or cancel my booking?', 'Your bookings are listed beside the booking form. You can cancel until they begin.', '/reservation?tab=bookings', 'My bookings'],
  ]],
  ['Meal plans', [['What is a meal plan?', 'Your chosen dishes on the days and at the times you pick, for one week up to two months. You can pause, change or stop it at any time.', '/plans', 'My meal plans']]],
  ['My account', [
    ['How do I sign in?', 'Enter your email and we send you a six-digit code. There is no password to remember.'],
    ['How do I change my name, phone or picture?', 'Open your profile and press your name.', '/profile', 'My profile'],
    ['How do I delete my account?', 'In your settings. You type DELETE to confirm. It cannot be undone.', '/settings', 'Settings'],
  ]],
];

const Help = () => {
  const { settings } = useBusinessSettings();
  const { days } = useHours();
  return (
    <div className="dx-narrow pb-10">
      <PageHead title="Help" back />
      {settings?.businessPhone && <a href={`tel:${settings.businessPhone}`} className="flex items-center gap-4 bg-peach rounded-3xl p-4 mb-5"><span className="dx-tile bg-card"><Phone className="w-5 h-5" aria-hidden="true" /></span><span><span className="block font-bold">Call the restaurant</span><span className="block text-sm text-soft">{settings.businessPhone}</span></span></a>}
      <div className="space-y-6">
        {TOPICS.map(([name, questions]) => (
          <section key={name} aria-label={name}>
            <h2 className="dx-h3 mb-2.5">{name}</h2>
            <div className="dx-card divide-y divide-line px-5">
              {questions.map(([question, answer, to, link]) => (
                <details key={question} className="group">
                  <summary className="flex items-center justify-between gap-4 min-h-[60px] py-3 font-semibold list-none [&::-webkit-details-marker]:hidden">{question}<ChevronRight className="w-5 h-5 shrink-0 transition-transform duration-200 group-open:rotate-90" aria-hidden="true" /></summary>
                  <div className="dx-help pb-4">{answer}{to && <><br /><Link to={to} className="dx-link">{link}</Link></>}</div>
                </details>
              ))}
            </div>
          </section>
        ))}
        {days.length > 0 && <section aria-labelledby="hours"><h2 id="hours" className="dx-h3 mb-2.5">Opening hours</h2><dl className="dx-card p-5 space-y-2">{days.map((d) => <div key={d.day} className="flex justify-between gap-4"><dt className="text-soft">{d.day}</dt><dd>{d.isOpen ? `${hour(d.openTime)} to ${hour(d.closeTime)}` : 'Closed'}</dd></div>)}</dl></section>}
      </div>
    </div>
  );
};

export default Help;
