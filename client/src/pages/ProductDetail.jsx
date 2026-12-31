import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, Heart, UtensilsCrossed } from 'lucide-react';
import toast from 'react-hot-toast';
import { ActionBar, Choice, Empty, Loading, Notice, Stepper } from '../components/ui';
import { useCart } from '../hooks/useCart';
import { dealFor, dealText, priceWith, readyText, useFavourites } from '../hooks/useMenu';
import apiClient from '../services/apiClient';
import { getProductById } from '../services/menuService';
import { money } from '../utils/money';
import { isSoldOut, soldOutText } from '../utils/soldOut';

const Dish = ({ product, deals }) => {
  const navigate = useNavigate();
  const { dispatch } = useCart();
  const favourites = useFavourites();
  const [size, setSize] = useState(product.variants?.[0] || null);
  const [options, setOptions] = useState({});
  const [note, setNote] = useState('');
  const [qty, setQty] = useState(1);
  const [error, setError] = useState('');

  const deal = dealFor(deals, product);
  const groups = product.variationGroups || [];
  const extras = Object.values(options).flat().reduce((sum, o) => sum + o.price, 0);
  const unit = priceWith(deal, size ? size.price : product.price) + extras;
  const total = Math.round(unit * qty);
  const soldOut = isSoldOut(product);
  const kept = favourites.ids.includes(product._id);

  const toggle = (group, option) => {
    setError('');
    const now = options[group.name] || [];
    const has = now.some((o) => o.name === option.name);
    const entry = { name: option.name, price: option.price };
    const next = group.type === 'single' ? (has && !group.required ? [] : [entry]) : has ? now.filter((o) => o.name !== option.name) : [...now, entry];
    setOptions({ ...options, [group.name]: next });
  };
  const add = () => {
    const open = groups.find((g) => g.required && !options[g.name]?.length);
    if (open) { setError(`Please choose an option for ${open.name}.`); return; }
    dispatch({
      type: 'ADD_TO_CART',
      payload: {
        ...product, product: product._id, price: Math.round(unit), qty, variantName: size?.name, notes: note.trim(),
        selectedOptions: Object.entries(options).flatMap(([groupName, list]) => list.map((o) => ({ groupName, optionName: o.name, price: o.price }))),
      },
    });
    toast.success(`${product.name} is in your cart`);
  };
  const back = () => { if (window.history.state?.idx > 0) navigate(-1); else navigate('/menu'); };

  return (
    <div className="dx-wide !max-w-[1128px] pb-8 lg:pb-12">
      <div className="flex items-center justify-between pt-4 md:pt-0 pb-2 md:pb-4">
        <button type="button" onClick={back} className="dx-touch -ml-3 pl-2 pr-4 inline-flex items-center gap-1 rounded-full font-semibold hover:bg-tint"><ChevronLeft className="w-6 h-6" aria-hidden="true" />Back</button>
        <button type="button" onClick={() => favourites.toggle(product._id)} aria-pressed={kept} aria-label={kept ? `Remove ${product.name} from favourites` : `Save ${product.name} to favourites`} className="dx-round"><Heart className={`w-5 h-5 ${kept ? 'fill-rust text-rust' : ''}`} aria-hidden="true" /></button>
      </div>
      <div className="grid md:grid-cols-[minmax(0,300px)_minmax(0,1fr)] lg:grid-cols-[400px_minmax(0,1fr)] gap-5 md:gap-10 lg:gap-14 items-start">
        <div className="md:sticky md:top-6 bg-tint rounded-[28px] overflow-hidden h-[clamp(150px,27dvh,220px)] md:h-auto md:aspect-[6/5]"><img src={product.image} alt={product.name} decoding="async" className="w-full h-full object-cover" /></div>
        <div className="min-w-0">
          <div className="flex flex-wrap gap-2 mb-3 empty:hidden">
            {product.isBestSeller && <span className="dx-badge dx-badge-brand">Popular</span>}
            {product.spicyLevel > 0 && <span className="dx-badge dx-badge-warning">Spicy {Math.min(3, product.spicyLevel)} of 3</span>}
            {product.isVegetarian && <span className="dx-badge dx-badge-success">Vegetarian</span>}
            {deal && <span className="dx-badge dx-badge-success">{dealText(deal)}</span>}
            {product.dietaryInfo?.map((info) => <span key={info} className="dx-badge">{info}</span>)}
          </div>
          <h1 className="dx-title dx-break">{product.name}</h1>
          <p className="dx-help mt-2 dx-break">{product.description}{readyText(product) && ` Ready in ${readyText(product)}.`}</p>
          {!size && <p className="mt-3 text-xl"><span className="dx-price">{money(priceWith(deal, product.price))}</span>{deal && <s className="text-base text-soft ml-2">{money(product.price)}</s>}</p>}

          {product.variants?.length > 0 && (
            <fieldset className="mt-5 grid lg:grid-cols-2 gap-3">
              <legend className="font-bold mb-3">Size (required)</legend>
              {product.variants.map((v) => <Choice key={v.name} name="size" title={v.name} text={deal ? `${money(v.price)} before the deal` : undefined} end={money(Math.round(priceWith(deal, v.price)))} checked={size?.name === v.name} onChange={() => { setSize(v); setError(''); }} />)}
            </fieldset>
          )}
          {groups.map((group) => (
            <fieldset key={group.name} className="mt-6">
              <legend className="font-bold mb-1">{group.name} ({group.required ? 'required' : 'optional'})</legend>
              {group.options.map((option) => {
                const gone = option.isAvailable === false;
                return (
                  <label key={option.name} className={`flex items-center gap-3.5 min-h-[52px] ${gone ? 'opacity-60' : 'cursor-pointer'}`}>
                    <input type="checkbox" disabled={gone} checked={Boolean(options[group.name]?.some((o) => o.name === option.name))} onChange={() => toggle(group, option)} className={`dx-check ${group.type === 'single' ? 'rounded-full' : ''}`} />
                    <span className="flex-1 min-w-0 dx-break">{option.name}</span>
                    <span className="font-semibold whitespace-nowrap">{gone ? 'Sold out' : option.price > 0 ? `+${money(option.price)}` : 'Free'}</span>
                  </label>
                );
              })}
            </fieldset>
          ))}
          <div className="mt-5">
            <label htmlFor="dish-note" className="dx-label">Note for the kitchen (optional)</label>
            <input id="dish-note" type="text" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} aria-describedby="dish-note-hint" className="dx-input" />
            <p id="dish-note-hint" className="dx-hint">Tell us about any allergy here.</p>
          </div>
          {error && <Notice kind="error" className="mt-5">{error}</Notice>}
          <ActionBar className="md:mt-7">
            <div className="flex items-center gap-3">
              <Stepper qty={qty} onChange={setQty} />
              <button type="button" onClick={add} disabled={soldOut} className="dx-btn-primary flex-1 px-4">{soldOut ? soldOutText(product) : <span>Add<span className="sr-only md:not-sr-only"> to cart</span> · {money(total)}</span>}</button>
            </div>
          </ActionBar>
        </div>
      </div>
    </div>
  );
};

const ProductDetail = () => {
  const { id } = useParams();
  const [state, setState] = useState({});
  const [attempt, setAttempt] = useState(0);
  const key = `${attempt} ${id}`;
  useEffect(() => {
    let current = true;
    Promise.all([getProductById(id), apiClient.get('/deals?isActive=true').then(({ data }) => (Array.isArray(data) ? data : [])).catch(() => [])])
      .then(([product, deals]) => { if (current) setState({ key, product, deals }); })
      .catch((error) => { if (current) setState({ key, missing: [400, 404].includes(error.response?.status), failed: true }); });
    return () => { current = false; };
  }, [id, key]);

  if (state.key !== key) return <div className="dx-wide !max-w-[1128px] pt-[68px] md:pt-[60px]"><Loading label="Loading the dish"><div className="grid md:grid-cols-[minmax(0,300px)_minmax(0,1fr)] lg:grid-cols-[400px_minmax(0,1fr)] gap-5 md:gap-10 lg:gap-14"><div className="dx-skeleton rounded-[28px] h-[clamp(150px,27dvh,220px)] md:h-auto md:aspect-[6/5]" /><div className="space-y-4"><div className="dx-skeleton h-10 w-3/4" /><div className="dx-skeleton h-20" /><div className="dx-skeleton h-[72px]" /><div className="dx-skeleton h-[72px]" /></div></div></Loading></div>;
  if (!state.product) {
    return (
      <div className="dx-narrow py-8"><Empty icon={UtensilsCrossed} title={state.missing ? 'Dish not found' : 'This dish could not be loaded'} action={<div className="flex flex-wrap justify-center gap-3">{!state.missing && <button type="button" onClick={() => setAttempt((n) => n + 1)} className="dx-btn-primary">Try again</button>}<Link to="/menu" className="dx-btn-ghost">Back to the menu</Link></div>}>{state.missing ? 'It may have been taken off the menu.' : 'Please check your connection.'}</Empty></div>
    );
  }
  return <Dish key={state.product._id} product={state.product} deals={state.deals} />;
};

export default ProductDetail;
