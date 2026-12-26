import { useState, useEffect } from 'react';
import { AuthContext } from '../hooks/useAuth';
import api from '../services/api';
import socket from '../services/socket';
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

    const login = async (email, password) => {
        try {
            const { data } = await api.post('/auth/login', { email, password });
            if (data.role !== 'rider' && data.role !== 'admin') {
                toast.error('Access denied. This panel is for riders only.');
                return;
            }
            localStorage.setItem('dinexis_token', data.token);
            localStorage.setItem('dinexis_user', JSON.stringify(data));
            setUser(data);
            socket.disconnect(); socket.connect(); // re-authenticate socket with new token
        } catch (error) {
            toast.error(error.response?.data?.message || 'Login failed. Please try again.');
            throw error;
        }
    };

    const logout = () => {
        localStorage.removeItem('dinexis_token');
        localStorage.removeItem('dinexis_user');
        setUser(null);
        socket.disconnect(); socket.connect(); // drop privileged socket rooms
        toast.success('Logged out successfully.');
    };

    useEffect(() => {
        // Without a token there is nothing to load, and isLoaded is already true.
        if (localStorage.getItem('dinexis_token')) fetchProfile();
    }, []);

    const updateProfile = async (profileData) => {
        const { data } = await api.put('/auth/profile', profileData);
        setUser(data);
        return data;
    };

    const refreshProfile = () => fetchProfile();

    return (
        <AuthContext.Provider value={{ user, isLoaded, isSignedIn: !!user, login, logout, updateProfile, refreshProfile }}>
            {children}
        </AuthContext.Provider>
    );
};

