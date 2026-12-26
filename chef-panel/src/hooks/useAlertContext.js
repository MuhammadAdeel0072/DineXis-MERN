import { createContext, useContext } from 'react';

export const AlertContext = createContext();

export const useAlertContext = () => {
    const context = useContext(AlertContext);
    if (!context) throw new Error('useAlertContext must be used within an AlertProvider');
    return context;
};
