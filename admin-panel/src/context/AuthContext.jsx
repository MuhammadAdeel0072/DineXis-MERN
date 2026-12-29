import { useState, useEffect } from 'react';
import { AuthContext } from '../hooks/useAuth';
import api, { socket } from '../services/api';
import toast from 'react-hot-toast';

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(() => {
        const saved = localStorage.getItem('dinexis_user');
        return saved ? JSON.parse(saved) : null;
    });
    const [isLoaded, setIsLoaded] = useState(!localStorage.getItem('dinexis_token'));

    const fetchProfile = async () => {
        try {
            const { data } = await api.get('/auth/profile');
            setUser(data);
            localStorage.setItem('dinexis_user', JSON.stringify(data));
        } catch (error) {
            console.error('Auth verification failed:', error);
            if (error.response && error.response.status === 401) {
                localStorage.removeItem('dinexis_token');
                localStorage.removeItem('dinexis_user');
                setUser(null);
            }
            // For other errors (network issues), we keep the cached user
        } finally {
            setIsLoaded(true);
        }
    };

    const login = async (email, password, code) => {
        try {
            const { data } = await api.post('/auth/login', { email, password, code });
            if (!['admin', 'manager', 'cashier', 'waiter'].includes(data.role)) {
                throw Object.assign(new Error('Wrong app'), {
                    response: { data: { message: 'This app is for the owner, managers, cashiers and waiters.' } },
                });
            }
            localStorage.setItem('dinexis_token', data.token);
            localStorage.setItem('dinexis_user', JSON.stringify(data));
            setUser(data);
            socket.disconnect(); socket.connect(); // re-authenticate socket with new token
        } catch (error) {
            console.error('Sign in failed:', error.message);
            throw error; // the sign-in page shows why
        }
    };

    const logout = () => {
        localStorage.removeItem('dinexis_token');
        localStorage.removeItem('dinexis_user');
        localStorage.removeItem('dinexis_branch');
        setUser(null);
        socket.disconnect(); socket.connect(); // drop privileged socket rooms
        toast.success('Signed out');
    };

    useEffect(() => {
        // Without a token there is nothing to load, and isLoaded is already true.
        if (localStorage.getItem('dinexis_token')) fetchProfile();
    }, []);

    // The server decides; this only hides what would be refused.
    const can = (permission) => user?.role === 'admin' || Boolean(user?.permissions?.includes(permission));

    return (
        <AuthContext.Provider value={{ user, can, isLoaded, isSignedIn: !!user, login, logout, refresh: fetchProfile }}>
            {children}
        </AuthContext.Provider>
    );
};

