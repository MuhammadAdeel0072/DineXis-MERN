import { createContext, useContext } from 'react';

export const RiderContext = createContext();

export const useRider = () => {
    const context = useContext(RiderContext);
    if (!context) throw new Error('useRider must be used within a RiderProvider');
    return context;
};
