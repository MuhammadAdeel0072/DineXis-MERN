import { useState, useEffect, useCallback } from 'react';
import { Plus, Sparkles } from 'lucide-react';
import { useCart } from '../hooks/useCart';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import { hasChoices } from '../utils/soldOut';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:5000/api' : '/api');

/**
 * "Complete your meal" suggestions for the cart.
 * The previous idle-time pop-up was removed: it interrupted checkout
 * after 15 seconds with no dialog semantics or way to dismiss it for good.
 */
const SmartCartSuggestions = () => {
    const { state, dispatch } = useCart();
    const navigate = useNavigate();
    const [recommendations, setRecommendations] = useState([]);
    const [loading, setLoading] = useState(false);
    const [loadError, setLoadError] = useState(false);

    const cartItemIds = state.cartItems.map((item) => item.product).filter(Boolean).join(',');

    const fetchRecommendations = useCallback(async () => {
        if (!cartItemIds) {
            setRecommendations([]);
            return;
        }
        try {
            setLoading(true);
            setLoadError(false);
            const response = await fetch(`${API_BASE_URL}/recommendations?cartItems=${encodeURIComponent(cartItemIds)}`);
            if (!response.ok) throw new Error('Recommendations unavailable');
            const data = await response.json();
            setRecommendations(Array.isArray(data) ? data : []);
        } catch {
            setRecommendations([]);
            setLoadError(true);
        } finally {
            setLoading(false);
        }
    }, [cartItemIds]);

    useEffect(() => { fetchRecommendations(); }, [fetchRecommendations]);

    const addToCart = (product) => {
        if (hasChoices(product)) return navigate(`/menu/${product._id}`);
        dispatch({
            type: 'ADD_TO_CART',
            payload: { ...product, product: product._id, qty: 1, customizations: [] },
        });
        return toast.success(`${product.name} added to cart`);
    };

    if (state.cartItems.length === 0) return null;

    if (loading) {
        return (
            <div role="status" aria-label="Loading meal suggestions" className="mt-8">
                <div className="dx-skeleton h-5 w-48 mb-4" />
                <div className="flex gap-4 overflow-hidden max-w-full">
                    {[0, 1, 2].map((i) => <div key={i} className="dx-skeleton h-48 w-[min(180px,72vw)] shrink-0" />)}
                </div>
            </div>
        );
    }

    if (loadError) {
        return (
            <div className="mt-8 dx-alert-error" role="alert">
                <p className="flex-1">We could not load meal suggestions right now. Your cart is unchanged.</p>
                <button type="button" onClick={fetchRecommendations} className="dx-btn-ghost shrink-0">Retry</button>
            </div>
        );
    }

    if (recommendations.length === 0) return null;

    return (
        <section aria-labelledby="cart-suggestions-heading" className="mt-8">
            <div className="flex items-center gap-3 mb-4">
                <Sparkles className="w-5 h-5 text-gold" aria-hidden="true" />
                <h3 id="cart-suggestions-heading" className="text-sm font-black uppercase tracking-widest text-white">
                    Complete your meal
                </h3>
            </div>
            <ul className="flex gap-4 overflow-x-auto overscroll-x-contain snap-x pb-4 max-w-full">
                {recommendations.map((item) => (
                    <li
                        key={item._id}
                        className="w-[min(200px,72vw)] shrink-0 snap-start dx-card p-4 flex flex-col gap-3"
                    >
                        {item.image && (
                            <img src={item.image} alt="" className="h-28 w-full rounded-2xl object-cover" />
                        )}
                        <div className="flex-1">
                            <p className="text-sm font-bold text-white dx-break">{item.name}</p>
                            <p className="text-gold font-black text-sm mt-1">Rs. {item.price}</p>
                        </div>
                        <button
                            type="button"
                            onClick={() => addToCart(item)}
                            aria-label={`Add ${item.name} to cart for Rs. ${item.price}`}
                            className="dx-btn-ghost w-full"
                        >
                            <Plus className="w-4 h-4" aria-hidden="true" /> Add to cart
                        </button>
                    </li>
                ))}
            </ul>
        </section>
    );
};

export default SmartCartSuggestions;
