import { createContext, useContext } from 'react';

export const AuthContext = createContext();

export const useAuth = () => useContext(AuthContext);
// The same context under an older name.
export const useProfile = useAuth;
