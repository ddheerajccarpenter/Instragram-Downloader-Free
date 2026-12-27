import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { subscribeAuthState, signOutUser, type FirebaseUser } from '../lib/firebase';
import { isFirebaseConfigured, isSupabaseConfigured } from '../lib/env';
import { ensureUserProfile, type Profile } from '../services/instavault';

type AuthContextValue = {
  user: FirebaseUser | null;
  authReady: boolean;
  configured: boolean;
  profile: Profile | null;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const queryClient = useQueryClient();
  const configured = isFirebaseConfigured && isSupabaseConfigured;

  useEffect(() => {
    return subscribeAuthState((nextUser) => {
      setUser((prev) => {
        if (prev && prev.uid !== nextUser?.uid) queryClient.clear();
        return nextUser;
      });
      setAuthReady(true);
    });
  }, [queryClient]);

  const profileQuery = useQuery({
    queryKey: ['iv-profile', user?.uid],
    enabled: Boolean(user && configured),
    queryFn: () => ensureUserProfile(user!.uid, user!.email ?? null, user!.displayName ?? null),
    staleTime: 60_000,
    retry: 1,
  });

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        configured,
        profile: profileQuery.data ?? null,
        refreshProfile: async () => {
          await profileQuery.refetch();
        },
        signOut: async () => {
          queryClient.clear();
          await signOutUser();
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
