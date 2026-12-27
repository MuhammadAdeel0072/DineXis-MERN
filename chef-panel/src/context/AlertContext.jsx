import { AlertContext } from '../hooks/useAlertContext';
import useAlerts from '../hooks/useAlerts';

export const AlertProvider = ({ children }) => {
    const { alerts, markRead, clearAll, addAlert } = useAlerts();

    return (
        <AlertContext.Provider value={{ alerts, markRead, clearAll, addAlert }}>
            {children}
        </AlertContext.Provider>
    );
};
