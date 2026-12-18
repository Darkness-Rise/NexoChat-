import { useCallback, useEffect, useState } from 'react';
import type { Models } from 'appwrite';
import { Loader2 } from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { BrandMark } from './components/BrandMark';
import { ChatWorkspace } from './components/ChatWorkspace';
import { ConfirmSignOutModal } from './components/ConfirmSignOutModal';
import { ErrorBanner } from './components/ErrorBanner';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ProfileSetupView } from './components/ProfileSetupView';
import { formatAppwriteError, type FormattedAppwriteError } from './lib/appwrite';
import {
  applyAppSettingsToDocument,
  loadAppSettings,
  saveAppSettings,
  type AppSettings,
} from './lib/appSettings';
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
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [appSettings, setAppSettings] = useState<AppSettings>(() =>
    loadAppSettings()
  );

  const handleUpdateAppSettings = useCallback((patch: Partial<AppSettings>) => {
    setAppSettings((prev) => {
      const next = { ...prev, ...patch };
      saveAppSettings(next);
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.classList.add('dark');
    applyAppSettingsToDocument(appSettings);
  }, [appSettings]);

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

  const requestSignOut = useCallback(() => {
    setSignOutConfirmOpen(true);
  }, []);

  const handleConfirmSignOut = useCallback(async () => {
    setSigningOut(true);
    try {
      await signOutCurrent();
    } finally {
      setSigningOut(false);
      setSignOutConfirmOpen(false);
      setAppState({ stage: 'unauthenticated' });
    }
  }, []);

  const handleCancelSignOut = useCallback(() => {
    if (!signingOut) {
      setSignOutConfirmOpen(false);
    }
  }, [signingOut]);

  if (appState.stage === 'booting') {
    return (
      <div className="nexo-app-surface flex min-h-screen flex-col items-center justify-center px-6 text-slate-900 dark:text-slate-100">
        <BrandMark className="h-10 w-10" />
        <div className="mt-4 flex items-center gap-2.5 text-sm font-medium text-slate-600 dark:text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin theme-accent-text" />
          <span>Cargando NexoChat...</span>
        </div>
      </div>
    );
  }

  if (appState.stage === 'boot-error') {
    return (
      <div className="nexo-app-surface flex min-h-screen items-center justify-center px-6">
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
      <AuthScreen onAuthenticated={(user) => loadProfileForUser(user)} />
    );
  }

  if (appState.stage === 'profile-error') {
    return (
      <>
        <div className="nexo-app-surface flex min-h-screen items-center justify-center px-6">
          <div className="theme-border theme-panel-surface w-full max-w-lg space-y-4 rounded-2xl border p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <BrandMark className="h-7 w-7" />
                <span className="font-display text-base font-bold text-slate-900 dark:text-white">
                  NexoChat
                </span>
              </div>
              <button
                type="button"
                onClick={requestSignOut}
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
        <ConfirmSignOutModal
          open={signOutConfirmOpen}
          signingOut={signingOut}
          onCancel={handleCancelSignOut}
          onConfirm={handleConfirmSignOut}
        />
      </>
    );
  }

  if (appState.stage === 'onboarding') {
    return (
      <>
        <ProfileSetupView
          accountUser={appState.user}
          existingProfile={appState.profile}
          onSignOut={requestSignOut}
          onSaved={(savedProfile) =>
            setAppState({
              stage: 'ready',
              user: appState.user,
              profile: savedProfile,
            })
          }
        />
        <ConfirmSignOutModal
          open={signOutConfirmOpen}
          signingOut={signingOut}
          onCancel={handleCancelSignOut}
          onConfirm={handleConfirmSignOut}
        />
      </>
    );
  }

  return (
    <>
      <ErrorBoundary fallbackTitle="Ocurrió un error en el espacio de chat">
        <ChatWorkspace
          accountUser={appState.user}
          profile={appState.profile}
          appSettings={appSettings}
          onUpdateAppSettings={handleUpdateAppSettings}
          onSignOut={requestSignOut}
          onProfileUpdated={(updated) =>
            setAppState({
              stage: 'ready',
              user: appState.user,
              profile: updated,
            })
          }
        />
      </ErrorBoundary>
      <ConfirmSignOutModal
        open={signOutConfirmOpen}
        signingOut={signingOut}
        onCancel={handleCancelSignOut}
        onConfirm={handleConfirmSignOut}
      />
    </>
  );
}
