import { useState, useEffect, useMemo, useRef } from 'react';
import { X, ShoppingCart, Plus, Minus, Check } from 'lucide-react';
import { useCart } from '../hooks/useCart';
import toast from 'react-hot-toast';
import { isSoldOut, soldOutText } from '../utils/soldOut';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:5000/api' : '/api');

const ProductDetailModal = ({ product, isOpen, onClose }) => {
    const { dispatch } = useCart();
    const [selectedVariant, setSelectedVariant] = useState(null);
    const [qty, setQty] = useState(1);
    const [selectedOptions, setSelectedOptions] = useState({});
    const [deals, setDeals] = useState([]);
    const [optionError, setOptionError] = useState('');
    const closeRef = useRef(null);

    // Reset choices when a different dish is opened (state adjustment
    // during render, per React docs, instead of an effect).
    const [lastProductId, setLastProductId] = useState(null);
    if (product && product._id !== lastProductId) {
        setLastProductId(product._id);
        setSelectedVariant(product.variants?.length > 0 ? product.variants[0] : null);
        setQty(1);
        setSelectedOptions({});
        setOptionError('');
    }

    // Deals were previously referenced without ever being loaded, which
    // crashed this modal on open. Load them the same way ProductDetail does.
    useEffect(() => {
        if (!isOpen) return undefined;
        let cancelled = false;
        fetch(`${API_BASE_URL}/deals?isActive=true`)
            .then((res) => (res.ok ? res.json() : []))
            .then((data) => { if (!cancelled) setDeals(Array.isArray(data) ? data : []); })
            .catch(() => { if (!cancelled) setDeals([]); });
        return () => { cancelled = true; };
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) return undefined;
        closeRef.current?.focus();
        const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [isOpen, onClose]);

    const deal = useMemo(() => {
        if (!product || !deals.length) return null;
        return deals.find((d) =>
            (d.productId && (d.productId._id === product._id || d.productId === product._id)) ||
            (d.category === product.category && !d.productId)
        ) || null;
    }, [product, deals]);

    if (!isOpen || !product) return null;

    const handleOptionToggle = (group, option) => {
        setOptionError('');
        setSelectedOptions((prev) => {
            const current = prev[group.name] || [];
            if (group.type === 'single') {
                const again = !group.required && prev[group.name]?.[0]?.name === option.name;
                return { ...prev, [group.name]: again ? [] : [{ name: option.name, price: option.price }] };
            }
            const isSelected = current.some((o) => o.name === option.name);
            return {
                ...prev,
                [group.name]: isSelected
                    ? current.filter((o) => o.name !== option.name)
                    : [...current, { name: option.name, price: option.price }],
            };
        });
    };

    const calculateCurrentPrice = () => {
        let basePrice = selectedVariant ? selectedVariant.price : product.price;
        if (deal) {
            if (deal.discountPercentage > 0) basePrice -= basePrice * (deal.discountPercentage / 100);
            else if (deal.discountAmount > 0) basePrice -= deal.discountAmount;
        }
        let optionsPrice = 0;
        Object.values(selectedOptions).forEach((options) => {
            options.forEach((opt) => { optionsPrice += opt.price; });
        });
        return Math.max(0, (basePrice + optionsPrice) * qty);
    };

    const addToCartHandler = () => {
        if (product.hasVariants && product.variants?.length > 0 && !selectedVariant) {
            setOptionError('Please choose a size first.');
            return;
        }
        for (const group of product.variationGroups || []) {
            if (group.required && !(selectedOptions[group.name]?.length > 0)) {
                setOptionError(`Please choose an option for ${group.name}.`);
                return;
            }
        }
        const finalOptions = [];
        Object.entries(selectedOptions).forEach(([groupName, options]) => {
            options.forEach((opt) => finalOptions.push({ groupName, optionName: opt.name, price: opt.price }));
        });
        dispatch({
            type: 'ADD_TO_CART',
            payload: {
                ...product,
                product: product._id,
                price: Math.round(calculateCurrentPrice() / qty),
                qty,
                selectedOptions: finalOptions,
                variantName: selectedVariant?.name,
            },
        });
        toast.success(`${product.name} added to cart`);
        onClose();
    };

    const optionButton = (selected) =>
        `min-h-[44px] max-w-full px-4 py-2.5 rounded-xl border text-sm font-bold transition-all inline-flex flex-wrap items-center gap-2 text-left ${
            selected
                ? 'bg-gold/10 border-gold text-gold'
                : 'bg-white/5 border-white/10 text-muted hover:border-gold/40 hover:text-white'
        }`;

    return (
        <div className="dx-modal-backdrop z-[100]" onClick={onClose}>
            <div className="absolute inset-0 bg-black/80" aria-hidden="true" />
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="product-modal-title"
                className="relative dx-modal-panel w-full max-w-2xl overflow-y-auto dx-card flex flex-col md:flex-row"
                onClick={(e) => e.stopPropagation()}
            >
                <button
                    ref={closeRef}
                    type="button"
                    onClick={onClose}
                    aria-label={`Close ${product.name} details`}
                    className="dx-touch absolute top-4 right-4 z-10 flex items-center justify-center rounded-full bg-charcoal/70 text-white border border-white/20 hover:bg-gold hover:text-charcoal"
                >
                    <X className="w-5 h-5" aria-hidden="true" />
                </button>

                <div className="w-full md:w-1/2 h-48 sm:h-56 md:h-auto shrink-0 relative overflow-hidden">
                    <img src={product.image} alt={product.name} className="w-full h-full object-cover" />
                    <div className="absolute bottom-4 left-4 flex flex-wrap gap-2">
                        <span className="dx-badge">{product.isVegetarian ? 'Vegetarian' : 'Non-vegetarian'}</span>
                        {product.preparationTime && (
                            <span className="dx-badge">Ready in about {product.preparationTime} minutes</span>
                        )}
                        {deal && (
                            <span className="dx-badge dx-badge-error">
                                {deal.discountPercentage > 0 ? `${deal.discountPercentage}% off` : `Rs. ${deal.discountAmount} off`}
                            </span>
                        )}
                    </div>
                </div>

                <div className="flex-1 min-w-0 p-5 sm:p-8 flex flex-col">
                    <p className="text-gold font-black text-[10px] uppercase tracking-[0.3em] mb-2">{product.category}</p>
                    <h2 id="product-modal-title" className="text-2xl sm:text-3xl font-serif font-black text-white mb-3 leading-tight pr-12 dx-break">
                        {product.name}
                    </h2>
                    {product.description && <p className="dx-help mb-6">{product.description}</p>}

                    {product.variants?.length > 0 && (
                        <fieldset className="mb-6">
                            <legend className="dx-label">Size <span aria-hidden="true">*</span><span className="sr-only">(required)</span></legend>
                            <div className="flex flex-wrap gap-2">
                                {product.variants.map((v) => (
                                    <button
                                        key={v.name}
                                        type="button"
                                        aria-pressed={selectedVariant?.name === v.name}
                                        onClick={() => setSelectedVariant(v)}
                                        className={optionButton(selectedVariant?.name === v.name)}
                                    >
                                        {selectedVariant?.name === v.name && <Check className="w-4 h-4" aria-hidden="true" />}
                                        {v.name} · Rs. {v.price}
                                    </button>
                                ))}
                            </div>
                        </fieldset>
                    )}

                    {(product.variationGroups || []).map((group) => (
                        <fieldset key={group.name} className="mb-6">
                            <legend className="dx-label">
                                {group.name}
                                {group.required && <> <span aria-hidden="true">*</span><span className="sr-only">(required)</span></>}
                                {!group.required && <span className="normal-case tracking-normal text-muted"> (optional)</span>}
                            </legend>
                            <div className="flex flex-wrap gap-2">
                                {group.options.map((opt) => {
                                    const isSelected = selectedOptions[group.name]?.some((o) => o.name === opt.name);
                                    return (
                                        <button
                                            key={opt.name}
                                            type="button"
                                            disabled={opt.isAvailable === false}
                                            aria-pressed={!!isSelected}
                                            onClick={() => handleOptionToggle(group, opt)}
                                            className={optionButton(isSelected)}
                                        >
                                            {isSelected && <Check className="w-4 h-4" aria-hidden="true" />}
                                            {opt.name}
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

                    <div className="mt-auto pt-6 border-t border-white/10 space-y-5 sticky bottom-0 md:static bg-surface md:bg-transparent pb-1 md:pb-0">
                        <div className="flex flex-wrap items-center justify-between gap-4">
                            <div>
                                <span id="product-modal-qty-label" className="dx-label">Quantity</span>
                                <div role="group" aria-labelledby="product-modal-qty-label" className="flex items-center gap-2 bg-white/5 p-1.5 rounded-xl border border-white/10">
                                    <button type="button" aria-label="Decrease quantity" disabled={qty <= 1} onClick={() => setQty(Math.max(1, qty - 1))} className="dx-touch flex items-center justify-center rounded-lg text-white hover:bg-white/10 disabled:opacity-40">
                                        <Minus className="w-4 h-4" aria-hidden="true" />
                                    </button>
                                    <span aria-live="polite" className="text-base font-black text-white w-8 text-center">{qty}</span>
                                    <button type="button" aria-label="Increase quantity" onClick={() => setQty(qty + 1)} className="dx-touch flex items-center justify-center rounded-lg text-white hover:bg-white/10">
                                        <Plus className="w-4 h-4" aria-hidden="true" />
                                    </button>
                                </div>
                            </div>
                            <div className="text-right">
                                <p className="text-[10px] font-black text-muted uppercase tracking-widest mb-1">Total</p>
                                {deal && (
                                    <p className="text-sm text-muted line-through font-bold">
                                        Rs. {(selectedVariant ? selectedVariant.price : product.price) * qty}
                                    </p>
                                )}
                                <p className="text-2xl font-black text-white">Rs. {Math.round(calculateCurrentPrice())}</p>
                            </div>
                        </div>
                        <button type="button" onClick={addToCartHandler} disabled={isSoldOut(product)} className="dx-btn-primary w-full py-4 uppercase tracking-widest">
                            <ShoppingCart className="w-5 h-5" aria-hidden="true" />
                            {isSoldOut(product) ? soldOutText(product) : `Add to cart — Rs. ${Math.round(calculateCurrentPrice())}`}
                        </button>
                        <button type="button" onClick={onClose} className="dx-btn-ghost w-full">Cancel</button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ProductDetailModal;
