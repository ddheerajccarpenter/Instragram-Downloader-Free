import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { subscribeAuthState, signOutUser, type FirebaseUser } from '../lib/firebase';
import { isFirebaseConfigured, isSupabaseConfigured } from '../lib/env';
import { ensureUserProfile, type Profile } from '../services/instavault';
import { PageBootSkeleton } from '../components/Skeleton';

export const POST_LOGIN_RELOAD_KEY = 'iv:post-login-reload';

type AuthContextValue = {
  user: FirebaseUser | null;
  authReady: boolean;
  configured: boolean;
  profile: Profile | null;
  profileLoading: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [postLoginBoot, setPostLoginBoot] = useState(() => {
    try {
      const flag = sessionStorage.getItem(POST_LOGIN_RELOAD_KEY) === '1';
      if (flag) sessionStorage.removeItem(POST_LOGIN_RELOAD_KEY);
      return flag;
    } catch {
      return false;
    }
  });
  const bootTimerRef = useRef<number | null>(null);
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

  // Clear the one-time post-login skeleton once auth & profile have settled (with safety cap).
  useEffect(() => {
    if (!postLoginBoot) return;
    if (authReady && (!user || !profileQuery.isLoading)) {
      bootTimerRef.current = window.setTimeout(() => setPostLoginBoot(false), 320);
      return () => {
        if (bootTimerRef.current) window.clearTimeout(bootTimerRef.current);
      };
    }
    const fallback = window.setTimeout(() => setPostLoginBoot(false), 3500);
    return () => window.clearTimeout(fallback);
  }, [postLoginBoot, authReady, user, profileQuery.isLoading]);

  if (postLoginBoot) {
    return <PageBootSkeleton />;
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        configured,
        profile: profileQuery.data ?? null,
        profileLoading: profileQuery.isLoading,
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
