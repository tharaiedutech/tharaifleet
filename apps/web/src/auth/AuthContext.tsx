import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, type ReactNode } from 'react';
import { permissionKeyFor, type MenuGroup, type PermAction } from '@tharai/shared';
import { api, getAccessToken, setAccessToken } from '../api/client';

export interface Me {
  user: { id: string; name: string; email: string; role: string; isAdmin: boolean; supervisorId: string | null };
  company: { id: string; name: string } | null;
  perms: 'ALL' | Record<string, PermAction[]>;
  scope: { allSites: boolean; siteIds: string[]; branchIds: string[] };
  app: { name: string; version: string };
  menu: MenuGroup[];
}

interface AuthValue {
  me: Me | undefined;
  loading: boolean;
  login(email: string, password: string): Promise<void>;
  logout(): Promise<void>;
  can(module: string, action?: PermAction): boolean;
}

const Ctx = createContext<AuthValue>(null!);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const meQ = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      if (!getAccessToken()) {
        // try a silent refresh from the httpOnly cookie
        try {
          const { data } = await api.post('/auth/refresh');
          setAccessToken(data.accessToken);
        } catch {
          return null;
        }
      }
      return (await api.get<Me>('/auth/me')).data;
    },
    retry: false,
    staleTime: 60_000,
  });

  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => undefined);
    setAccessToken(null);
    qc.clear();
    qc.setQueryData(['me'], null);
  }, [qc]);

  useEffect(() => {
    const h = () => {
      setAccessToken(null);
      qc.setQueryData(['me'], null);
    };
    window.addEventListener('tf:logout', h);
    return () => window.removeEventListener('tf:logout', h);
  }, [qc]);

  const value: AuthValue = {
    me: meQ.data ?? undefined,
    loading: meQ.isLoading,
    async login(email, password) {
      const { data } = await api.post('/auth/login', { email, password });
      setAccessToken(data.accessToken);
      await qc.invalidateQueries({ queryKey: ['me'] });
      await qc.refetchQueries({ queryKey: ['me'] });
    },
    logout,
    can(module, action = 'view') {
      const p = meQ.data?.perms;
      if (!p) return false;
      if (p === 'ALL') return true;
      return p[permissionKeyFor(module)]?.includes(action) ?? false;
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Render children only with the permission */
export function Can({ module, action = 'view', children }: { module: string; action?: PermAction; children: ReactNode }) {
  const { can } = useAuth();
  return can(module, action) ? <>{children}</> : null;
}
