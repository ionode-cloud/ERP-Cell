import { useState, useEffect } from 'react';
import api, { clearSecurityState } from '../api/axios';
import { AuthContext } from './authContextInstance';

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    const refreshUser = async () => {
        try {
            const res = await api.get('/auth/me');
            setUser(res.data.user || null);
            return res.data.user || null;
        } catch {
            setUser(null);
            return null;
        }
    };

    useEffect(() => {
        // Purge any legacy token previously stored in localStorage
        try {
            localStorage.removeItem('token');
        } catch {
            // ignore storage access errors
        }

        api.get('/auth/session')
            .then(async (res) => {
                if (res.data?.authenticated) {
                    setUser(res.data.user);
                } else if (res.data?.hasRefresh) {
                    const refreshRes = await api.post('/auth/refresh');
                    setUser(refreshRes.data?.user || null);
                } else {
                    setUser(null);
                }
            })
            .catch(() => setUser(null))
            .finally(() => setLoading(false));
    }, []);

    const login = async (loginId, password) => {
        const res = await api.post('/auth/login', { loginId, password });
        if (res.data?.mfaRequired) {
            return { mfaRequired: true };
        }
        setUser(res.data.user);
        return { user: res.data.user };
    };

    const verifyMfa = async (code) => {
        const res = await api.post('/auth/mfa/verify', { code });
        setUser(res.data.user);
        return res.data.user;
    };

    const logout = async () => {
        try {
            await api.post('/auth/logout');
        } catch {
            // clear local session state even if network call fails
        } finally {
            clearSecurityState();
            setUser(null);
        }
    };

    const updateUser = (nextUser) => {
        if (nextUser) setUser(nextUser);
    };

    return (
        <AuthContext.Provider value={{ user, loading, login, verifyMfa, logout, refreshUser, updateUser }}>
            {children}
        </AuthContext.Provider>
    );
}
