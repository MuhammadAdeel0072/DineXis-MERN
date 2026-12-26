import { createContext, useContext } from 'react';

export const OrderContext = createContext();

export const useOrderContext = () => {
    const context = useContext(OrderContext);
    if (!context) throw new Error('useOrderContext must be used within an OrderProvider');
    return context;
};
