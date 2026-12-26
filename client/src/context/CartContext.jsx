import { useReducer, useEffect } from 'react';
import { CartContext } from '../hooks/useCart';
import { useProfile } from '../hooks/useAuth';
import apiClient from '../services/apiClient';

const cartReducer = (state, action) => {
  switch (action.type) {
    // From the server. A change made on this device meanwhile is newer.
    case 'SET_CART':
      return state.unsaved ? { ...state, loading: false } : {
        ...state,
        cartItems: action.payload,
        loading: false
      };
    case 'SAVED':
      return state.cartItems === action.payload ? { ...state, unsaved: false } : state;
    // Signing out empties this device only; the saved cart waits on the server.
    case 'FORGET_CART':
      return { ...state, cartItems: [], unsaved: false };
    case 'ADD_TO_CART': {
      const item = action.payload;
      const existItem = state.cartItems.find((x) => 
        x.product === item.product && 
        x.selectedVariant?.name === item.selectedVariant?.name
      );

      if (existItem) {
        return {
          ...state,
          unsaved: true,
          cartItems: state.cartItems.map((x) =>
            (x.product === existItem.product && 
             x.selectedVariant?.name === existItem.selectedVariant?.name) ? item : x
          ),
        };
      } else {
        return {
          ...state,
          unsaved: true,
          cartItems: [...state.cartItems, item],
        };
      }
    }
    case 'REMOVE_FROM_CART':
      return {
        ...state,
        unsaved: true,
        cartItems: state.cartItems.filter((x) => 
          !(x.product === action.payload.product && 
            x.selectedVariant?.name === action.payload.selectedVariant?.name)
        ),
      };
    case 'CLEAR_CART':
      return {
        ...state,
        unsaved: true,
        cartItems: [],
      };
    case 'SET_LOADING':
      return {
        ...state,
        loading: action.payload
      };
    default:
      return state;
  }
};

export const CartProvider = ({ children }) => {
  const { isSignedIn } = useProfile();
  const [state, dispatch] = useReducer(cartReducer, {
    cartItems: localStorage.getItem('cartItems')
      ? JSON.parse(localStorage.getItem('cartItems'))
      : [],
    // Changed here and not yet on the server: a guest's cart, or the last second.
    unsaved: localStorage.getItem('cartUnsaved') === 'yes',
    loading: false
  });

  // Sync with LocalStorage and Backend
  useEffect(() => {
    localStorage.setItem('cartItems', JSON.stringify(state.cartItems));
    localStorage.setItem('cartUnsaved', state.unsaved ? 'yes' : 'no');
    if (!isSignedIn || !state.unsaved) return undefined;
    
    // Backend Sync Protocol
    const syncCart = async () => {
      try {
        await apiClient.post('/cart', { cartItems: state.cartItems });
        dispatch({ type: 'SAVED', payload: state.cartItems });
      } catch (error) {
        console.error('Cart Sync Failure:', error);
      }
    };

    const timeoutId = setTimeout(syncCart, 1000); // Debounce sync
    return () => clearTimeout(timeoutId);
  }, [state.cartItems, state.unsaved, isSignedIn]);

  // Initial Fetch from Backend
  useEffect(() => {
    const fetchCart = async () => {
      if (isSignedIn) {
        dispatch({ type: 'SET_LOADING', payload: true });
        try {
          const { data } = await apiClient.get('/cart');
          if (data && Array.isArray(data)) {
            dispatch({ type: 'SET_CART', payload: data });
          }
        } catch (error) {
          console.error('Failed to fetch backend cart:', error);
        } finally {
          dispatch({ type: 'SET_LOADING', payload: false });
        }
      }
    };
    fetchCart();
  }, [isSignedIn]);

  return (
    <CartContext.Provider value={{ state, dispatch }}>
      {children}
    </CartContext.Provider>
  );
};

