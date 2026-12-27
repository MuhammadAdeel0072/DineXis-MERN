import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ShoppingCart, ArrowLeft, Check, Minus, Plus, Info } from 'lucide-react';
import { useCart } from '../hooks/useCart';
import toast from 'react-hot-toast';
import { isSoldOut, soldOutText } from '../utils/soldOut';
import { motion } from 'framer-motion';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:5000/api' : '/api');

const ProductDetail = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const { dispatch } = useCart();

    const [product, setProduct] = useState(null);
    const [loading, setLoading] = useState(true);
    const [deals, setDeals] = useState([]);
    const [selectedVariant, setSelectedVariant] = useState(null);
    const [selectedOptions, setSelectedOptions] = useState({});
    const [qty, setQty] = useState(1);
    const [loadError, setLoadError] = useState(false);
    const [optionError, setOptionError] = useState('');
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        const fetchData = async () => {
            try {
                setLoading(true);
                setLoadError(false);
                const prodRes = await fetch(`${API_BASE_URL}/products/${id}`);
                if (!prodRes.ok) throw new Error("Failed to load product");
                const prodData = await prodRes.json();
                setProduct(prodData);

                if (prodData.variants && prodData.variants.length > 0) {
                    setSelectedVariant(prodData.variants[0]);
                }

                const dealsRes = await fetch(`${API_BASE_URL}/deals?isActive=true`);
                if (dealsRes.ok) {
                    const dealsData = await dealsRes.json();
                    setDeals(Array.isArray(dealsData) ? dealsData : []);
                }
            } catch {
                setLoadError(true);
            } finally {
                setLoading(false);
            }
        };

        fetchData();
    }, [id, reloadKey]);

    const deal = useMemo(() => {
        if (!product || !deals.length) return null;
        return deals.find(d =>
            (d.productId && (d.productId._id === product._id || d.productId === product._id)) ||
            (d.category === product.category && !d.productId)
        );
    }, [product, deals]);

    const calculateCurrentPrice = () => {
        if (!product) return 0;
        let basePrice = selectedVariant ? selectedVariant.price : product.price;

        if (deal) {
            if (deal.discountPercentage > 0) {
                basePrice = basePrice - (basePrice * (deal.discountPercentage / 100));
            } else if (deal.discountAmount > 0) {
                basePrice = basePrice - deal.discountAmount;
            }
        }

        let optionsPrice = 0;
        Object.values(selectedOptions).forEach(options => {
            options.forEach(opt => { optionsPrice += opt.price; });
        });

        return (basePrice + optionsPrice) * qty;
    };

    const handleOptionToggle = (group, option) => {
        setOptionError('');
        const groupName = group.name;
        setSelectedOptions(prev => {
            const curr = prev[groupName] || [];
            if (group.type === 'single') {
                const again = !group.required && prev[groupName]?.[0]?.name === option.name;
                return { ...prev, [groupName]: again ? [] : [{ name: option.name, price: option.price }] };
            }
            const isSelected = curr.some(o => o.name === option.name);
            if (isSelected) {
                return { ...prev, [groupName]: curr.filter(o => o.name !== option.name) };
            }
            return { ...prev, [groupName]: [...curr, { name: option.name, price: option.price }] };
        });
    };

    const addToCartHandler = () => {
        if (product.hasVariants && product.variants?.length > 0 && !selectedVariant) {
            setOptionError('Please choose a size first.');
            return;
        }
        if (product.variationGroups) {
            for (const group of product.variationGroups) {
                if (group.required && (!selectedOptions[group.name] || selectedOptions[group.name].length === 0)) {
                    setOptionError(`Please choose an option for ${group.name}.`);
                    return;
                }
            }
        }

        const finalOptions = [];
        Object.entries(selectedOptions).forEach(([groupName, options]) => {
            options.forEach(opt => {
                finalOptions.push({ groupName, optionName: opt.name, price: opt.price });
            });
        });

        const currentUnitPrice = calculateCurrentPrice() / qty;
        dispatch({
            type: 'ADD_TO_CART',
            payload: {
                ...product,
                product: product._id,
                price: Math.round(currentUnitPrice),
                qty: qty,
                selectedOptions: finalOptions,
                variantName: selectedVariant?.name
            },
        });
        toast.success(`${product.name} added to cart`);
    };

    // ── Loading ──
    if (loading) {
        return (
            <div role="status" aria-label="Loading dish details" className="min-h-dvh bg-charcoal flex items-center justify-center px-4 py-10">
                <div className="w-full max-w-3xl animate-pulse">
                    <div className="flex flex-col md:flex-row gap-6 bg-white/[0.02] rounded-[1.75rem] sm:rounded-[2.5rem] overflow-hidden border border-white/5">
                        <div className="w-full md:w-[45%] h-56 sm:h-72 md:h-[420px] bg-white/5" />
                        <div className="flex-1 p-5 sm:p-8 space-y-6 min-w-0">
                            <div className="h-6 w-3/4 bg-white/5 rounded-xl" />
                            <div className="h-8 w-1/3 bg-white/5 rounded-lg" />
                            <div className="h-10 w-full bg-white/5 rounded-xl" />
                            <div className="h-14 w-full bg-white/5 rounded-2xl mt-auto" />
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    // ── Error ──
    if (!product) {
        return (
            <div className="min-h-dvh bg-charcoal flex items-center justify-center px-4 py-10">
                <div className="text-center max-w-sm">
                    <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center mx-auto mb-6 border border-white/10">
                        <Info className="w-8 h-8 text-gold/40" />
                    </div>
                    <h1 className="text-2xl font-serif font-black text-white mb-3">
                        {loadError ? 'We could not load this dish' : 'Dish not found'}
                    </h1>
                    <p className="text-muted mb-6 text-sm" role={loadError ? 'alert' : undefined}>
                        {loadError
                            ? 'Please check your connection and try again.'
                            : 'This dish may have been removed from the menu.'}
                    </p>
                    <div className="flex flex-col sm:flex-row gap-3 justify-center">
                        {loadError && (
                            <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="dx-btn-primary">
                                Try again
                            </button>
                        )}
                        <Link to="/menu" className="dx-btn-ghost">Back to menu</Link>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-dvh bg-charcoal flex items-start justify-center px-4 py-6 sm:py-10 md:py-20">
            <motion.div
                initial={{ opacity: 0, y: 30, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                className="w-full max-w-3xl relative"
            >
                {/* ── Main Card ── */}
                <div className="bg-white/[0.03] border border-white/[0.06] rounded-[1.75rem] sm:rounded-[2.5rem] overflow-hidden shadow-[0_40px_100px_rgba(0,0,0,0.6)] flex flex-col md:flex-row">

                    {/* ── LEFT: Image ── */}
                    <div className="relative w-full md:w-[45%] h-56 sm:h-72 md:h-auto md:min-h-[420px] shrink-0 overflow-hidden">
                        <img
                            src={product.image}
                            alt={product.name}
                            className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-transparent to-[#121212]/30 hidden md:block" />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#121212]/60 via-transparent to-transparent md:hidden" />

                        {/* Badges */}
                        <div className="absolute top-4 left-4 right-4 flex flex-col items-start gap-2">
                            {deal && (
                                <span className="dx-badge dx-badge-error bg-charcoal/80">
                                    {deal.discountPercentage > 0 ? `${deal.discountPercentage}% OFF` : `Rs. ${deal.discountAmount} OFF`}
                                </span>
                            )}
                            {product.isBestSeller && (
                                <span className="dx-badge bg-charcoal/80">Popular</span>
                            )}
                        </div>

                        <div className="absolute bottom-4 left-4">
                            <span className="dx-badge bg-charcoal/80">
                                {product.isVegetarian ? 'Vegetarian' : 'Non-vegetarian'}
                            </span>
                        </div>
                    </div>

                    {/* ── RIGHT: Content ── */}
                    <div className="flex-1 min-w-0 flex flex-col p-5 sm:p-8 relative">

                        {/* X Close Button — top right */}
                        <button
                            type="button"
                            onClick={() => navigate('/menu')}
                            aria-label="Back to menu"
                            className="dx-touch absolute top-4 right-4 z-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-muted hover:text-charcoal hover:border-gold hover:bg-gold transition-all"
                        >
                            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
                        </button>

                        {/* Product Name */}
                        <div className="mb-5 pr-12">
                            <span className="text-gold font-black text-[10px] uppercase tracking-[0.3em] block mb-1.5">{product.category}</span>
                            <h1 className="text-2xl sm:text-3xl font-serif font-black text-white leading-tight tracking-tight dx-break">{product.name}</h1>
                            {product.description && <p className="dx-help mt-3">{product.description}</p>}
                            {product.preparationTime && (
                                <p className="text-sm text-muted mt-2">Ready in about {product.preparationTime} minutes</p>
                            )}
                        </div>

                        {/* Price */}
                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-6">
                            {deal && (
                                <span className="text-muted font-bold text-sm line-through">
                                    Rs. {(selectedVariant ? selectedVariant.price : product.price) * qty}
                                </span>
                            )}
                            <span className="text-2xl sm:text-3xl font-black text-white tracking-tighter">
                                Rs. {Math.round(calculateCurrentPrice())}
                            </span>
                            {qty > 1 && (
                                <span className="text-muted text-xs font-bold">for {qty} item{qty === 1 ? '' : 's'}</span>
                            )}
                        </div>

                        {/* ── Variants ── */}
                        {product.variants && product.variants.length > 0 && (
                            <fieldset className="mb-5">
                                <legend className="dx-label">Size <span aria-hidden="true">*</span><span className="sr-only">(required)</span></legend>
                                <div className="flex flex-wrap gap-2">
                                    {product.variants.map((v, idx) => (
                                        <button
                                            key={idx}
                                            type="button"
                                            aria-pressed={selectedVariant?.name === v.name}
                                            onClick={() => { setSelectedVariant(v); setOptionError(''); }}
                                            className={`min-h-[44px] max-w-full px-4 py-2.5 rounded-xl border transition-all text-sm font-bold inline-flex flex-wrap items-center gap-2 text-left ${selectedVariant?.name === v.name
                                                    ? 'bg-gold/10 border-gold text-gold'
                                                    : 'bg-white/[0.02] border-white/10 text-muted hover:border-gold/40 hover:text-white'
                                                }`}
                                        >
                                            {selectedVariant?.name === v.name && <Check className="w-4 h-4" aria-hidden="true" />}
                                            {v.name} · Rs. {v.price}
                                        </button>
                                    ))}
                                </div>
                            </fieldset>
                        )}

                        {/* ── Customization Groups ── */}
                        {product.variationGroups && product.variationGroups.map((group, gIdx) => (
                            <fieldset key={gIdx} className="mb-5">
                                <legend className="dx-label">
                                    {group.name}
                                    {group.required
                                        ? <> <span aria-hidden="true">*</span><span className="sr-only">(required)</span></>
                                        : <span className="normal-case tracking-normal text-muted"> (optional)</span>}
                                </legend>
                                <div className="flex flex-wrap gap-2">
                                    {group.options.map((opt, oIdx) => {
                                        const isSelected = selectedOptions[group.name]?.some(o => o.name === opt.name);
                                        return (
                                            <button
                                                key={oIdx}
                                                type="button"
                                                disabled={opt.isAvailable === false}
                                                aria-pressed={!!isSelected}
                                                onClick={() => handleOptionToggle(group, opt)}
                                                className={`min-h-[44px] max-w-full px-4 py-2.5 rounded-xl border transition-all text-sm font-bold inline-flex flex-wrap items-center gap-2 text-left ${isSelected
                                                        ? 'bg-gold/10 border-gold text-gold'
                                                        : 'bg-white/[0.02] border-white/10 text-muted hover:border-gold/40 hover:text-white'
                                                    }`}
                                            >
                                                {isSelected && <Check className="w-4 h-4" aria-hidden="true" />}
                                                <span>{opt.name}</span>
                                                <span>{opt.isAvailable === false ? 'Sold out' : opt.price > 0 ? `+Rs. ${opt.price}` : 'Free'}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </fieldset>
                        ))}

                        {optionError && (
                            <div role="alert" className="dx-alert-error mb-5"><p>{optionError}</p></div>
                        )}

                        {/* ── Spacer to push bottom section down ── */}
                        <div className="flex-1 min-h-4" />

                        {/* ── Quantity + Add to Cart ── */}
                        <div className="pt-5 border-t border-white/[0.05] space-y-4 sticky bottom-3 md:static z-10 bg-charcoal/95 md:bg-transparent backdrop-blur-md md:backdrop-blur-none rounded-2xl md:rounded-none p-3 md:p-0 md:pt-5 border md:border-0 md:border-t dx-safe-bottom md:pb-0">

                            {/* Quantity */}
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <span id="product-qty-label" className="dx-label !mb-0">Quantity</span>
                                <div role="group" aria-labelledby="product-qty-label" className="flex items-center gap-2 bg-white/[0.03] border border-white/10 p-1 rounded-xl">
                                    <button
                                        type="button"
                                        aria-label="Decrease quantity"
                                        disabled={qty <= 1}
                                        onClick={() => setQty(Math.max(1, qty - 1))}
                                        className="dx-touch rounded-lg bg-white/5 flex items-center justify-center text-white hover:bg-white/10 disabled:opacity-40"
                                    >
                                        <Minus className="w-4 h-4" aria-hidden="true" />
                                    </button>
                                    <span aria-live="polite" className="text-base font-black text-white w-8 text-center">{qty}</span>
                                    <button
                                        type="button"
                                        aria-label="Increase quantity"
                                        onClick={() => setQty(qty + 1)}
                                        className="dx-touch rounded-lg bg-white/5 flex items-center justify-center text-white hover:bg-white/10"
                                    >
                                        <Plus className="w-4 h-4" aria-hidden="true" />
                                    </button>
                                </div>
                            </div>

                            {/* Add to Cart Button */}
                            <button
                                type="button"
                                onClick={addToCartHandler}
                                disabled={isSoldOut(product)}
                                className="dx-btn-primary w-full py-4 uppercase tracking-widest"
                            >
                                <ShoppingCart className="w-5 h-5" aria-hidden="true" />
                                {isSoldOut(product) ? soldOutText(product) : `Add to cart — Rs. ${Math.round(calculateCurrentPrice())}`}
                            </button>
                            <button type="button" onClick={() => navigate('/menu')} className="dx-btn-ghost w-full">
                                Back to menu
                            </button>
                        </div>
                    </div>
                </div>

                {/* ── Rounded bottom decorative edge ── */}
                <div className="h-6 bg-gradient-to-b from-white/[0.02] to-transparent rounded-b-[3rem] -mt-1 border-x border-b border-white/[0.03]" />
            </motion.div>
        </div>
    );
};

export default ProductDetail;
