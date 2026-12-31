import { useState, useEffect, useCallback, useRef } from 'react';
import { AuthContext } from '../hooks/useAuth';
import { getUserProfile, updateUserProfile } from '../services/userService';
import apiClient from '../services/apiClient';
import toast from 'react-hot-toast';

// Only together with a session: without one, nobody's details are shown.
const savedUser = () => {
  if (!localStorage.getItem('dinexis_token')) return null;
  try { return JSON.parse(localStorage.getItem('dinexis_user')); } catch { return null; }
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(savedUser);
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem('dinexis_token')) && !localStorage.getItem('dinexis_user'));
  const [isSignedIn, setIsSignedIn] = useState(!!localStorage.getItem('dinexis_token'));

  // The newest known profile, for changes that follow each other quickly.
  const latest = useRef(user);
  const show = useCallback((next) => {
    latest.current = next;
    setUser(next);
    if (next) localStorage.setItem('dinexis_user', JSON.stringify(next));
  }, []);
  // Counts changes: a profile asked for before one must not undo it.
  const changes = useRef(0);
  const waiting = useRef(0); // hearts that are still being saved
  const withHearts = (next) => (waiting.current ? { ...next, favorites: latest.current?.favorites } : next);

  const fetchProfile = useCallback(async () => {
    try {
      let before; let data;
      do {
        before = changes.current;
        data = await getUserProfile();
        if (!localStorage.getItem('dinexis_token')) return; // signed out meanwhile
      } while (before !== changes.current);
      show(withHearts(data));
      setIsSignedIn(true);
    } catch (error) {
      console.error('Failed to fetch user profile', error);
      if (error.response && error.response.status === 401) {
        localStorage.removeItem('dinexis_token');
        localStorage.removeItem('dinexis_user');
        show(null);
        setIsSignedIn(false);
      }
    } finally {
      setLoading(false);
    }
  }, [show]);

  // A saved user is shown at once and refreshed in the background.
  useEffect(() => {
    if (localStorage.getItem('dinexis_token')) fetchProfile();
  }, [fetchProfile]);

  // Email OTP: Send OTP to email address
  const sendOTP = async (email) => {
    try {
      const { data } = await apiClient.post('/auth/send-otp', { email });
      
      if (data.message && data.message.includes('failed')) {
        toast.error(data.message, { duration: 4000 });
      } else {
        toast.success('Code sent');
      }
      return data;
    } catch (error) {
      const message = error.response?.data?.message || 'Failed to send OTP';
      toast.error(message);
      throw error;
    }
  };

  // Email OTP: Verify OTP and authenticate
  const verifyOTP = async (email, otp) => {
    try {
      setLoading(true);
      const { data } = await apiClient.post('/auth/verify-otp', { email, otp });
      
      // Persist Session
      localStorage.setItem('dinexis_token', data.token);
      
      show(data);
      setIsSignedIn(true);
      fetchProfile(); // the rest, such as the wallet
      toast.success(`Welcome${data.firstName && data.firstName !== 'User' ? `, ${data.firstName}` : ''}!`);
      return data;
    } catch (error) {
      const message = error.response?.data?.message || 'Verification failed';
      toast.error(message);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  // Email login (kept for backward compatibility with admin/chef/rider)
  const login = async (email, password) => {
    try {
      setLoading(true);
      const { data } = await apiClient.post('/auth/login', { email, password });
      
      // Persist Session
      localStorage.setItem('dinexis_token', data.token);
      
      show(data);
      setIsSignedIn(true);
      toast.success(`Welcome back, ${data.firstName}!`);
      return data;
    } catch (error) {
      const message = error.response?.data?.message || error.message || 'Login failed';
      if (message && typeof message === 'string') {
        toast.error(message);
      }
      throw error;
    } finally {
      setLoading(false);
    }
  };

  // Email register (kept for backward compatibility)
  const register = async (userData) => {
    try {
      setLoading(true);
      const { data } = await apiClient.post('/auth/register', userData);
      
      // Persist Session
      localStorage.setItem('dinexis_token', data.token);
      
      show(data);
      setIsSignedIn(true);
      toast.success('Account created successfully!');
      return data;
    } catch (error) {
      const message = error.response?.data?.message || error.message || 'Registration failed';
      if (message && typeof message === 'string') {
        toast.error(message);
      }
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    changes.current += 1;
    localStorage.removeItem('dinexis_token');
    localStorage.removeItem('dinexis_user');
    show(null);
    setIsSignedIn(false);
    toast.success('You are signed out');
  };

  const forgotPassword = async (email) => {
    try {
      const { data } = await apiClient.post('/auth/forgot-password', { email });
      toast.success('OTP sent! Check your email.');
      return data;
    } catch (error) {
      const message = error.response?.data?.message || 'Failed to send OTP';
      toast.error(message);
      throw error;
    }
  };

  const resetPassword = async (email, otp, newPassword) => {
    try {
      const { data } = await apiClient.post('/auth/reset-password', { email, otp, newPassword });
      toast.success('Password reset successfully!');
      return data;
    } catch (error) {
      const message = error.response?.data?.message || 'Reset failed';
      toast.error(message);
      throw error;
    }
  };

  const updateProfile = async (data, done = 'Saved') => {
    try {
      const updated = await updateUserProfile(data);
      changes.current += 1;
      // The answer leaves some things out, such as the wallet: those stay.
      show(withHearts({ ...latest.current, ...updated }));
      toast.success(done);
      return updated;
    } catch (error) {
      const message = error.response?.data?.message || error.message || 'Failed to update profile';
      if (message && typeof message === 'string') {
        toast.error(message);
      }
      throw error;
    }
  };

  // Hearts change at once. The saves follow one after another, each with the whole list.
  const saves = useRef(Promise.resolve());
  const keepDish = (id, keep) => {
    const others = (latest.current?.favorites || []).map((entry) => entry?._id || entry).filter((x) => x !== id);
    changes.current += 1;
    show({ ...latest.current, favorites: keep ? [...others, id] : others });
    const { favorites } = latest.current;
    const owner = latest.current._id;
    waiting.current += 1;
    saves.current = saves.current.then(async () => {
      try {
        await updateUserProfile({ favorites });
        changes.current += 1;
        toast.success(keep ? 'Added to your favourites' : 'Removed from your favourites');
      } catch (error) {
        toast.error(error.response?.data?.message || 'Your favourites could not be saved. Please try again.');
        if (waiting.current === 1 && latest.current?._id === owner) { waiting.current = 0; await fetchProfile(); return; } // show what is really saved
        waiting.current -= 1;
        return;
      }
      waiting.current -= 1;
    });
  };

  return (
    <AuthContext.Provider value={{ 
      user, 
      profile: user,
      loading, 
      isSignedIn, 
      sendOTP,
      verifyOTP,
      login, 
      logout,
      register,
      updateProfile, 
      keepDish,
      forgotPassword,
      resetPassword,
      refreshProfile: fetchProfile 
    }}>
      {children}
    </AuthContext.Provider>
  );
};

