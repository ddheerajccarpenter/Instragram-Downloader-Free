import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { subscribeAuthState, signOutUser, type FirebaseUser } from '../lib/firebase';
import { isFirebaseConfigured, isSupabaseConfigured } from '../lib/env';
import { getAccountContext, registerWebDevice } from '../services/clipboard';
import type { AccountContext } from '../lib/schemas';

type AuthContextValue = {
  user: FirebaseUser | null;
  authReady: boolean;
  configured: boolean;
  account: AccountContext | null;
  accountLoading: boolean;
  accountError: string | null;
  refreshAccount: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const queryClient = useQueryClient();
  const configured = isFirebaseConfigured && isSupabaseConfigured;

  useEffect(() => {
    const unsubscribe = subscribeAuthState((nextUser) => {
      setUser((prev) => {
        if (prev && prev.uid !== nextUser?.uid) {
          queryClient.clear();
        }
        return nextUser;
      });
      setAuthReady(true);
    });
    return unsubscribe;
  }, [queryClient]);

  const accountQuery = useQuery({
    queryKey: ['account-context', user?.uid],
    enabled: Boolean(user && configured),
    queryFn: async () => {
      const ctx = await getAccountContext();
      // Register / refresh this browser device once account context succeeds.
      await registerWebDevice().catch(() => {});
      return ctx;
    },
    staleTime: 60_000,
    retry: 1,
  });

  const handleSignOut = async () => {
    queryClient.clear();
    await signOutUser();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        configured,
        account: accountQuery.data ?? null,
        accountLoading: accountQuery.isLoading,
        accountError: accountQuery.error instanceof Error ? accountQuery.error.message : null,
        refreshAccount: async () => {
          await accountQuery.refetch();
        },
        signOut: handleSignOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
