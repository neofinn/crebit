import { createContext, useContext, useEffect, useState } from 'react';
import { api, getToken, setToken } from './api.js';

export const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    if (!getToken()) { setUser(null); setProfile(null); setLoading(false); return; }
    try {
      const me = await api('GET', '/api/me');
      setUser(me.user); setProfile(me.profile);
    } catch (e) { if (e.status === 401) { setToken(null); setUser(null); } } // a failed connection doesn't sign anyone out
    setLoading(false);
  }

  useEffect(() => { refresh(); }, []);

  const value = {
    user, profile, loading, refresh,
    async login(email, password) {
      const r = await api('POST', '/api/auth/login', { email, password });
      setToken(r.token); await refresh(); return r.user;
    },
    async register(payload) {
      const r = await api('POST', '/api/auth/register', payload);
      setToken(r.token); await refresh(); return r.user;
    },
    logout() { setToken(null); setUser(null); setProfile(null); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
