import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import apiClient from '../services/apiClient';
import { getProducts } from '../services/menuService';
import { hasChoices } from '../utils/soldOut';
import { useAuth } from './useAuth';
import { useCart } from './useCart';
import { useSocket } from './useSocket';

const LIVE = ['menuUpdate', 'categoryAdded', 'categoryUpdated', 'categoryDeleted'];
const listOf = (path) => apiClient.get(path).then(({ data }) => (Array.isArray(data) ? data : [])).catch((error) => { console.error('Could not be loaded', path, error); return []; });

/** The dishes with their categories and deals, kept fresh while the page is open. */
export const useMenu = (mood) => {
  const { siteUpdate } = useSocket();
  const [state, setState] = useState({ products: [], categories: [], deals: [], loading: true, failed: false });
  const [attempt, setAttempt] = useState(0);
  const changedAt = LIVE.includes(siteUpdate?.type) ? siteUpdate.timestamp : null;
  useEffect(() => {
    let current = true;
    Promise.all([getProducts(mood ? { mood } : {}), listOf('/categories'), listOf('/deals?isActive=true')])
      .then(([products, categories, deals]) => {
        if (current) setState({ products: Array.isArray(products) ? products : [], categories: categories.map((c) => (typeof c === 'string' ? c : c.name)), deals, loading: false, failed: false });
      })
      .catch((error) => {
        console.error('The menu could not be loaded', error);
        if (current) setState((old) => ({ ...old, loading: false, failed: old.products.length === 0 }));
      });
    return () => { current = false; };
  }, [mood, attempt, changedAt]);
  const reload = useCallback(() => { setState((old) => ({ ...old, loading: true, failed: false })); setAttempt((n) => n + 1); }, []);
  return { ...state, reload };
};

/** The deal for a dish: its own, or the one for its whole category. */
export const dealFor = (deals, product) => deals.find((d) => (d.productId && (d.productId._id || d.productId) === product._id) || (d.category === product.category && !d.productId));
export const dealText = (deal) => (deal.discountPercentage > 0 ? `${deal.discountPercentage}% off` : `Rs. ${deal.discountAmount} off`);
export const priceWith = (deal, price) => {
  if (!deal) return price;
  return Math.max(0, deal.discountPercentage > 0 ? price - price * (deal.discountPercentage / 100) : price - (deal.discountAmount || 0));
};
/** What a dish costs at least, and whether there are sizes to choose. */
export const startPrice = (product, deal) => {
  const sizes = product.variants?.length ? product.variants.map((v) => v.price) : [product.price];
  return { price: Math.round(priceWith(deal, Math.min(...sizes))), before: deal ? Math.min(...sizes) : null, from: new Set(sizes).size > 1 };
};

/** Minutes until a dish is ready, as the restaurant entered them; 0 when it has not. */
export const readyIn = (product) => { const n = Math.round(Number(product?.preparationTime)); return n > 0 ? n : 0; };
/** The same words everywhere: "15 min", or nothing. */
export const readyText = (product) => (readyIn(product) ? `${readyIn(product)} min` : '');
export const QUICK = 15;
export const isQuick = (product) => readyIn(product) > 0 && readyIn(product) <= QUICK;

/** "Spicy · 15 min" */
export const dishMeta = (product) => [
  product.spicyLevel >= 2 ? 'Spicy' : product.spicyLevel === 1 ? 'Mild' : product.isVegetarian ? 'Vegetarian' : '',
  readyText(product),
].filter(Boolean).join(' · ');

/** Puts one of a dish in the cart, or opens it when something has to be chosen. */
export const useAddDish = () => {
  const { dispatch } = useCart();
  const navigate = useNavigate();
  return (product, deal) => {
    if (hasChoices(product)) { navigate(`/menu/${product._id}`); return; }
    dispatch({ type: 'ADD_TO_CART', payload: { ...product, product: product._id, price: Math.round(priceWith(deal, product.price)), qty: 1, selectedOptions: [] } });
    toast.success(`${product.name} is in your cart`);
  };
};

/** The dishes this customer keeps. */
export const useFavourites = () => {
  const { user, isSignedIn, keepDish } = useAuth();
  const ids = isSignedIn ? (user?.favorites || []).map((entry) => entry?._id || entry) : [];
  const toggle = (id) => {
    if (!isSignedIn) { toast.error('Sign in to keep your favourites'); return; }
    keepDish(id, !ids.includes(id));
  };
  return { ids, toggle };
};
