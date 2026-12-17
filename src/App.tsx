import { useCallback, useEffect, useState } from 'react';
import type { Models } from 'appwrite';
import { Loader2 } from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { BrandMark } from './components/BrandMark';
import { ChatWorkspace } from './components/ChatWorkspace';
import { ErrorBanner } from './components/ErrorBanner';
import { ProfileSetupView } from './components/ProfileSetupView';
import { formatAppwriteError, type FormattedAppwriteError } from './lib/appwrite';
import {
  getCurrentAccount,
  getProfileByUid,
  signOutCurrent,
} from './services/nexoService';
import type { UserProfileRow } from './types/nexochat';

type AppState =
  | { stage: 'booting' }
  | { stage: 'boot-error'; error: FormattedAppwriteError }
  | { stage: 'unauthenticated' }
  | {
      stage: 'profile-error';
      user: Models.User<Models.Preferences>;
      error: FormattedAppwriteError;
    }
  | {
      stage: 'onboarding';
      user: Models.User<Models.Preferences>;
      profile: UserProfileRow | null;
    }
  | {
      stage: 'ready';
      user: Models.User<Models.Preferences>;
      profile: UserProfileRow;
    };

export default function App() {
  const [appState, setAppState] = useState<AppState>({ stage: 'booting' });
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const stored = window.localStorage.getItem('nexochat-theme');
    if (stored === 'dark') return true;
    if (stored === 'light') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      window.localStorage.setItem('nexochat-theme', 'dark');
    } else {
      root.classList.remove('dark');
      window.localStorage.setItem('nexochat-theme', 'light');
    }
  }, [isDark]);

  const loadProfileForUser = useCallback(
    async (user: Models.User<Models.Preferences>) => {
      try {
        const profile = await getProfileByUid(user.$id);
        if (!profile || !profile.profileCompleted || !profile.username) {
          setAppState({ stage: 'onboarding', user, profile });
        } else {
          setAppState({ stage: 'ready', user, profile });
        }
      } catch (err) {
        setAppState({
          stage: 'profile-error',
          user,
          error: formatAppwriteError(
            err,
            'No se pudo consultar tu perfil en la tabla @Usuarios'
          ),
        });
      }
    },
    []
  );

  const bootstrapSession = useCallback(async () => {
    setAppState({ stage: 'booting' });
    try {
      const user = await getCurrentAccount();
      if (!user) {
        setAppState({ stage: 'unauthenticated' });
        return;
      }
      await loadProfileForUser(user);
    } catch (err) {
      setAppState({
        stage: 'boot-error',
        error: formatAppwriteError(err, 'No se pudo verificar tu sesión en Appwrite'),
      });
    }
  }, [loadProfileForUser]);

  useEffect(() => {
    bootstrapSession();
  }, [bootstrapSession]);

  const handleSignOut = async () => {
    try {
      await signOutCurrent();
    } finally {
      setAppState({ stage: 'unauthenticated' });
    }
  };

  if (appState.stage === 'booting') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-6 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <BrandMark className="h-10 w-10" />
        <div className="mt-4 flex items-center gap-2.5 text-sm font-medium text-slate-600 dark:text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" />
          <span>Cargando NexoChat...</span>
        </div>
      </div>
    );
  }

  if (appState.stage === 'boot-error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6 dark:bg-slate-950">
        <div className="w-full max-w-md space-y-4">
          <div className="flex items-center gap-2.5">
            <BrandMark className="h-8 w-8" />
            <span className="font-display text-lg font-bold text-slate-900 dark:text-white">
              NexoChat
            </span>
          </div>
          <ErrorBanner error={appState.error} onRetry={bootstrapSession} />
        </div>
      </div>
    );
  }

  if (appState.stage === 'unauthenticated') {
    return (
      <AuthScreen
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        onAuthenticated={(user) => loadProfileForUser(user)}
      />
    );
  }

  if (appState.stage === 'profile-error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6 dark:bg-slate-950">
        <div className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <BrandMark className="h-7 w-7" />
              <span className="font-display text-base font-bold text-slate-900 dark:text-white">
                NexoChat
              </span>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              Cerrar sesión
            </button>
          </div>
          <ErrorBanner
            error={appState.error}
            onRetry={() => loadProfileForUser(appState.user)}
          />
        </div>
      </div>
    );
  }

  if (appState.stage === 'onboarding') {
    return (
      <ProfileSetupView
        accountUser={appState.user}
        existingProfile={appState.profile}
        onSignOut={handleSignOut}
        onSaved={(savedProfile) =>
          setAppState({
            stage: 'ready',
            user: appState.user,
            profile: savedProfile,
          })
        }
      />
    );
  }

  return (
    <ChatWorkspace
      accountUser={appState.user}
      profile={appState.profile}
      isDark={isDark}
      onToggleTheme={() => setIsDark((prev) => !prev)}
      onSignOut={handleSignOut}
      onProfileUpdated={(updated) =>
        setAppState({
          stage: 'ready',
          user: appState.user,
          profile: updated,
        })
      }
    />
  );
}
