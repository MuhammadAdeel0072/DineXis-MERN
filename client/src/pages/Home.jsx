import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, MapPin } from 'lucide-react';
import karahi from '../assets/art/karahi.webp';
import biryani from '../assets/art/biryani.webp';
import handi from '../assets/art/handi.webp';
import wrap from '../assets/art/wrap.webp';
import bbq from '../assets/art/bbq.webp';
import coriander from '../assets/art/coriander.webp';
import chilli from '../assets/art/chilli.webp';
import anise from '../assets/art/anise.webp';
import lemon from '../assets/art/lemon.webp';
import { Dishes, DishesLoading } from '../components/Dish';
import GuestReviews from '../components/GuestReviews';
import { BagLink, BellLink } from '../components/Navbar';
import ThemeButton from '../components/ThemeButton';
import { Notice } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { dealFor, readyIn, readyText, startPrice, useMenu } from '../hooks/useMenu';
import useReorder from '../hooks/useReorder';
import { useZones, zoneOf } from '../hooks/useZones';
import apiClient from '../services/apiClient';
import { getUserOrderHistory } from '../services/orderService';
import { orderTotals, useBusinessSettings } from '../services/settingsService';
import { hour, money } from '../utils/money';
import { isSoldOut } from '../utils/soldOut';

// The three pictures of the design, each with the restaurant's own dish of that kind.
const STARS = [
  { word: /karahi/i, label: 'Karahi', picture: karahi, badge: 'Tonight, from the karahi', title: 'Fire, ginger, green chilli.', text: (dish) => `${dish.name} cooked to order in its own iron pan and at your door while it still sizzles.` },
  { word: /biryani/i, label: 'Biryani', picture: biryani, badge: 'Tonight, from the biryani pot' },
  { word: /handi/i, label: 'Handi', picture: handi, badge: 'Tonight, from the handi' },
];

const useDelivery = (food) => {
  const { user, isSignedIn } = useAuth();
  const { settings } = useBusinessSettings();
  const zones = useZones();
  const address = user?.addresses?.find((a) => a.isDefault) || user?.addresses?.[0];
  // For this one dish; larger orders may come free. The same rule as at checkout.
  const zone = zoneOf(zones, address?.area);
  const terms = !settings || !zones?.length ? settings : zone && { ...settings, deliveryFee: zone.fee, freeDeliveryAbove: zone.freeAbove || 0 };
  const fee = terms ? orderTotals(food, terms).deliveryFee : undefined;
  return {
    name: address ? [address.label, address.area].filter(Boolean).join(', ') || address.street : '',
    fee: fee === undefined ? '' : fee === 0 ? 'Free delivery' : `${money(fee)} delivery`,
    to: isSignedIn ? '/profile?tab=address' : '/signin',
    isSignedIn,
  };
};

const Hero = ({ products, deals }) => {
  const [chosen, setChosen] = useState(0);
  const stars = STARS.map((star) => ({ ...star, dish: products.find((p) => star.word.test(p.name) && !isSoldOut(p)) })).filter((star) => star.dish);
  const star = stars[chosen] || STARS[0];
  const { dish } = star;
  const cost = dish ? startPrice(dish, dealFor(deals, dish)).price : 0;
  const price = dish && money(cost);
  const delivery = useDelivery(cost);
  const minutes = readyText(dish);
  const orderTo = dish ? `/menu/${dish._id}` : '/menu';
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden bg-gradient-to-b from-tint to-peach rounded-b-[32px] md:rounded-[32px] md:mx-10 lg:mx-0 lg:rounded-none lg:bg-none lg:-mt-[102px]">
      <div aria-hidden="true" className="hidden lg:block absolute inset-y-0 right-0 w-[72%] bg-[radial-gradient(circle_at_66%_48%,color-mix(in_srgb,var(--color-brand)_85%,transparent)_0%,color-mix(in_srgb,var(--color-brand)_42%,transparent)_38%,transparent_66%)] opacity-80" />
      <div className="relative lg:max-w-[1440px] lg:mx-auto lg:h-[860px]">
        <div className="relative z-10 px-5 pt-4 md:p-9 md:min-h-[430px] md:w-[46%] lg:w-auto lg:min-h-0 lg:h-full lg:p-0 lg:pt-[176px] lg:ml-[max(1.5rem,calc((100%-1248px)/2))] lg:max-w-[min(560px,46%)] flex flex-col items-start">
          <div className="md:hidden w-full flex items-center gap-2.5 mb-4">
            <Link to={delivery.to} className="flex-1 min-w-0 flex items-center gap-2.5 min-h-[44px]"><MapPin className="w-5 h-5 shrink-0 text-rust" aria-hidden="true" /><span className="min-w-0 leading-snug"><span className="block text-[13px] text-soft">Deliver to</span><span className="block font-bold text-[15px] truncate">{delivery.name || (delivery.isSignedIn ? 'Add your address' : 'Sign in to choose')}</span></span></Link>
            <ThemeButton /><BellLink /><BagLink />
          </div>
          <p className="hidden md:inline-flex dx-badge dx-badge-brand">{star.badge}</p>
          <h1 id="hero-title" key={star.label} className="dx-rise font-black text-[2.75rem] md:text-[3.25rem] lg:text-[clamp(3.25rem,5.3vw,4.75rem)] leading-none md:mt-6 lg:mt-5 lg:max-w-[9.5em] dx-break">{star.title || dish.name}</h1>
          <p className="lg:hidden text-soft mt-2.5 md:mt-5 md:text-lg">{dish ? <><span className="md:hidden">{dish.name}{minutes && `, ${minutes}`}</span><span className="hidden md:inline">{price}{minutes && ` · ${minutes}`}</span></> : 'Cooked to order, brought to your door.'}</p>
          <p className="hidden lg:block text-lg text-soft leading-relaxed mt-5 max-w-[430px] line-clamp-3">{dish ? star.text?.(dish) || dish.description : 'Cooked to order, brought to your door.'}</p>
          <div className="hidden md:flex flex-wrap items-center gap-x-5 gap-y-3 mt-7">
            <Link to={orderTo} className="dx-btn-primary">Order now</Link>
            <Link to="/menu" className="hidden lg:inline-flex dx-btn-ghost">See the menu</Link>
            {price && <p className="hidden lg:block font-head font-extrabold text-[1.75rem]">{price}</p>}
          </div>
          <div className="hidden lg:flex items-center gap-4 w-full mt-auto mb-[60px] px-6 py-4 min-h-[92px] rounded-[28px] bg-card shadow-float">
            <MapPin className="w-6 h-6 shrink-0 text-rust" aria-hidden="true" />
            <p className="flex-1 min-w-0"><span className="block font-bold truncate">{delivery.name ? `Deliver to ${delivery.name}` : 'Where should we bring it?'}</span><span className="block text-sm text-soft">{delivery.name ? [dish && minutes && `Ready in ${minutes}`, delivery.fee].filter(Boolean).join(' · ') : delivery.isSignedIn ? 'Add an address to see the delivery fee' : 'Sign in to use your saved addresses'}</span></p>
            <Link to={delivery.to} className="dx-btn-ghost dx-small">{delivery.name ? 'Change' : delivery.isSignedIn ? 'Add' : 'Sign in'}</Link>
          </div>
        </div>
        <div className="relative -mx-1 mt-1 md:absolute md:-right-3 md:mx-0 md:mt-0 md:top-1/2 md:-translate-y-1/2 md:w-[56%] lg:right-0 lg:top-[190px] lg:translate-y-0 lg:w-[51%] lg:max-w-[732px]">
          <img key={star.label} src={star.picture} alt="" fetchPriority="high" className="dx-dish w-full max-h-[310px] md:max-h-none object-contain mx-auto lg:drop-shadow-[0_24px_30px_rgba(90,45,10,0.25)]" />
          <img src={coriander} alt="" className="dx-herb absolute md:hidden lg:block w-12 -top-9 right-7 lg:w-[86px] lg:right-auto lg:left-[-8%] lg:-top-[34px]" />
          <img src={chilli} alt="" className="dx-herb absolute md:hidden lg:block w-9 -top-3 left-5 lg:w-[68px] lg:left-[-3.500%] lg:top-auto lg:bottom-[-18px]" />
          <img src={anise} alt="" className="dx-herb absolute hidden lg:block w-[52px] right-[12%] -top-[54px]" />
          <img src={lemon} alt="" className="dx-herb absolute hidden lg:block w-[64px] right-[9%] bottom-[-26px]" />
        </div>
        <div className="md:hidden relative z-10 -mt-8 px-5 pb-5 flex items-center justify-between gap-3">
          {price ? <p className="inline-flex items-center min-h-[52px] px-6 rounded-full bg-card font-head font-extrabold text-xl">{price}</p> : <span />}
          <Link to={orderTo} className="dx-btn-primary">Order now</Link>
        </div>
        {stars.length > 1 && (
          <div role="group" aria-label="Dish of the evening" className="hidden lg:flex gap-3 absolute z-10 right-10 bottom-[42px]">
            {stars.map((s, i) => (
              <button key={s.label} type="button" aria-pressed={s === star} onClick={() => setChosen(i)} className={`inline-flex items-center gap-3 min-h-[62px] pl-2.5 pr-5 rounded-full bg-card font-semibold shadow-card border-2 transition duration-200 ${s === star ? 'border-brand' : 'border-transparent hover:border-line'}`}><img src={s.picture} alt="" className="w-11 h-9 object-contain" />{s.label}</button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};

/** Three ways in, each with a promise that the menu really keeps. */
const Moods = ({ products, loading }) => {
  const most = (tag, field) => { const all = products.filter((p) => p.tags?.includes(tag)).map(field).filter(Boolean); return all.length ? Math.max(...all) : 0; };
  const quick = most('quick', readyIn); const budget = most('budget', (p) => startPrice(p).price);
  const cards = [
    { id: 'quick', name: 'Quick snack', text: quick ? `Ready in ${quick} min or less` : 'Something small', picture: wrap, colour: 'bg-tint' },
    { id: 'budget', name: 'Budget meal', text: budget ? `A full plate, ${money(budget)} or less` : 'A full plate for less', picture: biryani, colour: 'bg-peach' },
    { id: 'premium', name: 'Premium dinner', text: 'Platters and karahi to share', picture: bbq, colour: 'bg-sand' },
  ].filter((card) => loading || products.some((p) => p.tags?.includes(card.id))); // never a way to an empty page
  if (!cards.length) return null;
  return (
    <section aria-labelledby="moods" className="dx-wide mt-9 lg:mt-[72px]">
      <h2 id="moods" className="dx-h2">How hungry are you?</h2>
      <ul className="grid lg:grid-cols-[repeat(auto-fit,minmax(330px,1fr))] gap-3 lg:gap-5 mt-4 lg:mt-7">
        {cards.map((card) => (
          <li key={card.id} className={`relative ${card.colour} rounded-3xl lg:rounded-[28px] flex items-center justify-between gap-3 pl-5 pr-3 lg:pl-7 min-h-[92px] lg:min-h-[180px] transition duration-200 hover:shadow-float`}>
            <div className="min-w-0"><h3 className="font-sans lg:font-head font-bold lg:font-extrabold text-lg lg:text-2xl tracking-normal"><Link to={`/menu?mood=${card.id}`} className="after:absolute after:inset-0 after:rounded-[28px]">{card.name}</Link></h3><p className="text-sm lg:text-[15px] text-soft mt-1">{card.text}</p></div>
            <img src={card.picture} alt="" loading="lazy" className="w-[84px] h-[64px] lg:w-[152px] lg:h-[130px] object-contain shrink-0" />
          </li>
        ))}
      </ul>
    </section>
  );
};

/** The customer's own plan, or an example made of dishes that are on the menu. */
const MealPlans = ({ products, isSignedIn }) => {
  const [plan, setPlan] = useState(null);
  useEffect(() => {
    if (!isSignedIn) return undefined;
    let current = true;
    apiClient.get('/subscriptions').then(({ data }) => { if (current && Array.isArray(data)) setPlan(data.find((s) => s.status === 'ACTIVE' && s.schedule?.length) || null); }).catch((error) => console.error('Meal plans could not be loaded', error));
    return () => { current = false; };
  }, [isSignedIn]);
  const mine = isSignedIn && plan;
  const rows = mine
    ? plan.schedule.slice(0, 3).map((d) => ({ when: `${d.day}, ${hour(d.time)}`, what: d.items.map((i) => i.name).join(', '), price: d.items.reduce((sum, i) => sum + i.price * i.qty, 0) }))
    : products.filter((p) => !isSoldOut(p)).slice(0, 3).map((p, i) => ({ when: ['Monday, 8:00 PM', 'Wednesday, 8:00 PM', 'Friday, 9:00 PM'][i], what: p.name, price: startPrice(p).price }));
  return (
    <section aria-labelledby="plans" className="mt-9 lg:mt-[72px] px-5 md:px-10 lg:px-0 lg:bg-tint">
      <div className="bg-night text-cream rounded-[28px] p-6 md:p-8 lg:bg-transparent lg:text-ink lg:rounded-none lg:p-0 lg:py-14 lg:max-w-[1296px] lg:mx-auto lg:px-6 lg:flex items-center justify-between gap-16">
        <div className="lg:max-w-[480px]">
          <h2 id="plans" className="font-extrabold text-[1.625rem] lg:text-[2.875rem] leading-[1.12]">{mine ? 'Your dinners, decided once' : 'Dinner on Mondays, decided once'}</h2>
          <p className="mt-3 lg:mt-5 lg:text-lg lg:text-soft leading-relaxed"><span className="lg:hidden">Pick days, times and dishes. Pause any time.</span><span className="hidden lg:inline">Pick your days, times and dishes for one week up to two months. Pause whenever plans change.</span></p>
          <Link to="/plans" className="dx-btn-primary mt-4 lg:mt-5">{mine ? 'See my meal plan' : 'Set up a meal plan'}</Link>
        </div>
        {rows.length > 0 && (
          <div className="hidden lg:block w-[480px] shrink-0 bg-card rounded-[28px] shadow-float px-6 py-4">
            {!mine && <p className="text-sm text-soft pt-2">For example</p>}
            <ul>{rows.map((row, i) => (
              <li key={row.when} className="flex items-center gap-4 py-3.5"><span className="dx-tile"><Calendar className="w-5 h-5" aria-hidden="true" /></span><p className="flex-1 min-w-0"><span className="block font-bold">{row.when}</span><span className="block text-sm text-soft truncate">{row.what}</span></p>{mine && i === 0 ? <span className="dx-badge dx-badge-success">Next</span> : <span className="text-sm text-soft">{money(row.price)}</span>}</li>
            ))}</ul>
          </div>
        )}
      </div>
    </section>
  );
};

const OrderAgain = () => {
  const [state, setState] = useState({ order: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  const { handleReorder, reordering } = useReorder();
  useEffect(() => {
    let current = true;
    getUserOrderHistory()
      .then((data) => { if (current) setState({ order: data.orders?.[0] || null, failed: false }); })
      .catch((error) => { console.error('Past orders could not be loaded', error); if (current) setState({ order: null, failed: true }); });
    return () => { current = false; };
  }, [attempt]);
  const { order, failed } = state;
  if (failed) return <Notice kind="error" className="flex-1" title="Your last order could not be loaded" action={<button type="button" onClick={() => setAttempt((n) => n + 1)} className="dx-btn-ghost dx-small">Try again</button>} />;
  if (!order) return null;
  const [first] = order.orderItems;
  const missing = order.orderItems.some((i) => !i.isAvailable);
  return (
    <section aria-labelledby="again" className="flex-1 min-w-0">
      <h2 id="again" className="lg:hidden dx-h2 mb-4">Order it again</h2>
      <div className="dx-card p-2.5 lg:px-[22px] lg:py-5 lg:h-full">
        <p aria-hidden="true" className="hidden lg:block dx-h3 mb-4">Order it again</p>
        <div className="flex flex-wrap lg:flex-nowrap items-center gap-3 lg:gap-4">
          <img src={first?.currentImage || first?.image} alt="" className="dx-picture w-[84px] h-[84px]" />
          <p className="flex-1 min-w-[7rem]"><span className="block font-bold line-clamp-2">{order.orderItems.map((i) => (i.qty > 1 ? `${i.qty} × ${i.name}` : i.name)).join(', ')}</span><span className="block text-sm text-soft">Ordered {new Date(order.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}</span><span className="lg:hidden dx-price">{money(order.totalPrice)}</span></p>
          <p className="hidden lg:block font-bold text-lg whitespace-nowrap">{money(order.totalPrice)}</p>
          <button type="button" onClick={() => handleReorder(order._id)} disabled={reordering} className="lg:hidden dx-btn-ghost dx-small mr-1.5">{reordering ? 'Adding…' : 'Reorder'}</button>
        </div>
        {missing && <p className="text-sm text-warn mt-3">Some of these dishes may not be available now.</p>}
        <button type="button" onClick={() => handleReorder(order._id)} disabled={reordering} className="hidden lg:inline-flex dx-btn-ghost dx-small mt-4">{reordering ? 'Adding…' : 'Reorder'}</button>
      </div>
    </section>
  );
};

const Home = () => {
  const { isSignedIn } = useAuth();
  const { products, deals, loading, failed, reload } = useMenu();
  // What sells best first, and only what can be ordered now.
  const recommended = products.filter((p) => !isSoldOut(p)).sort((a, b) => Number(b.isBestSeller) - Number(a.isBestSeller)).slice(0, 4);
  return (
    <div className="pb-9 lg:pb-0">
      <Hero products={products} deals={deals} />
      <Moods products={products} loading={loading} />
      <section aria-labelledby="recommended" className="dx-wide mt-9 lg:mt-[72px]">
        <div className="flex items-center justify-between gap-4 mb-3 lg:mb-6"><h2 id="recommended" className="dx-h2">Recommended<span className="hidden md:inline"> for you</span></h2><Link to="/menu" className="dx-link shrink-0 lg:px-5">Whole menu</Link></div>
        {loading ? <DishesLoading count={4} />
          : failed ? <Notice kind="error" title="The menu could not be loaded" action={<button type="button" onClick={reload} className="dx-btn-ghost dx-small">Try again</button>}>Check your connection.</Notice>
            : recommended.length === 0 ? <p className="dx-help">Nothing can be ordered at this moment. Please look at the menu later.</p>
              : <Dishes products={recommended} deals={deals} className="md:grid-cols-3 lg:grid-cols-4 [&>li:nth-child(n+4)]:md:hidden [&>li:nth-child(n+4)]:lg:flex" />}
      </section>
      <MealPlans products={recommended} isSignedIn={isSignedIn} />
      <div className="dx-wide mt-9 lg:mt-[72px] grid lg:grid-cols-[repeat(auto-fit,minmax(400px,1fr))] items-start gap-9 lg:gap-8 empty:hidden">
        {isSignedIn && <OrderAgain />}
        <GuestReviews />
      </div>
    </div>
  );
};

export default Home;
