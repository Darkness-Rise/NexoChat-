import { useState, type FormEvent } from 'react';
import type { Models } from 'appwrite';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { formatAppwriteError, type FormattedAppwriteError } from '../lib/appwrite';
import { registerWithEmail, signInWithEmail } from '../services/nexoService';
import { BrandMark } from './BrandMark';
import { ErrorBanner } from './ErrorBanner';

interface AuthScreenProps {
  onAuthenticated: (user: Models.User<Models.Preferences>) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<FormattedAppwriteError | null>(null);

  const switchMode = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError({
        title: 'Correo inválido',
        message: 'Ingresa una dirección de correo electrónico válida.',
      });
      return;
    }

    if (password.length < 8) {
      setError({
        title: 'Contraseña demasiado corta',
        message: 'Appwrite requiere al menos 8 caracteres para la contraseña.',
      });
      return;
    }

    if (mode === 'register' && name.trim().length < 2) {
      setError({
        title: 'Nombre requerido',
        message: 'Ingresa tu nombre para crear la cuenta en NexoChat.',
      });
      return;
    }

    setLoading(true);
    try {
      const user =
        mode === 'login'
          ? await signInWithEmail(trimmedEmail, password)
          : await registerWithEmail(name, trimmedEmail, password);
      onAuthenticated(user);
    } catch (err) {
      setError(
        formatAppwriteError(
          err,
          mode === 'login' ? 'No se pudo iniciar sesión' : 'No se pudo crear la cuenta'
        )
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="nexo-app-surface min-h-screen text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="theme-header-surface theme-border flex items-center justify-between gap-8 border-b px-6 py-4">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <BrandMark className="h-7 w-7" />
          <span className="font-display text-lg font-bold tracking-tight text-white">
            NexoChat
          </span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center px-6 py-12">
        <div className="grid w-full grid-cols-1 items-stretch gap-12 lg:grid-cols-12">
          <section className="flex flex-col justify-center lg:col-span-6">
            <p className="theme-accent-text text-xs font-medium">
              Espacio de comunicación NexoChat
            </p>
            <h1 className="mt-3 max-w-xl font-display text-4xl font-bold tracking-tight text-slate-900 text-balance dark:text-white sm:text-5xl">
              Conversaciones directas con identidad verificada.
            </h1>
            <p className="mt-4 max-w-lg text-base leading-relaxed text-slate-600 dark:text-slate-300">
              Accede con tu cuenta, reserva tu identificador único{' '}
              <span className="font-mono text-sm font-medium text-slate-900 dark:text-slate-100">
                @usuario
              </span>{' '}
              y participa en canales públicos o mensajes directos sincronizados en tiempo real.
            </p>

            <div className="mt-10 grid grid-cols-1 gap-6 border-t border-slate-200 pt-8 dark:border-slate-800 sm:grid-cols-3">
              <div>
                <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  01. Autenticación
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Sesiones seguras gestionadas con Appwrite Account.
                </p>
              </div>
              <div>
                <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  02. Identidad @usuario
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Validación de unicidad y perfil en la tabla @Usuarios.
                </p>
              </div>
              <div>
                <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  03. Tiempo real
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Mensajes persistentes y entrega instantánea en canales y DMs.
                </p>
              </div>
            </div>
          </section>

          <section className="flex items-center justify-center lg:col-span-6">
            <div className="theme-panel-surface theme-border w-full max-w-md rounded-2xl border p-7">
              <div className="theme-tab-track flex items-center gap-1 rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    mode === 'login'
                      ? 'theme-tab-active text-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  Iniciar sesión
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    mode === 'register'
                      ? 'theme-tab-active text-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  Crear cuenta
                </button>
              </div>

              <div className="mt-6">
                <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                  {mode === 'login' ? 'Bienvenido de vuelta' : 'Crea tu cuenta'}
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  {mode === 'login'
                    ? 'Ingresa con tu correo y contraseña registrados.'
                    : 'Regístrate para configurar tu @usuario y entrar al chat.'}
                </p>
              </div>

              <ErrorBanner
                error={error}
                onDismiss={() => setError(null)}
                className="mt-5"
              />

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                {mode === 'register' && (
                  <div>
                    <label
                      htmlFor="auth-name"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                    >
                      Nombre completo
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ej. Sofía Mendoza"
                      required
                      className="theme-input mt-1.5 w-full rounded-lg px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:text-white dark:placeholder:text-slate-500"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Correo electrónico
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="tu@correo.com"
                    required
                    className="theme-input mt-1.5 w-full rounded-lg px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:text-white dark:placeholder:text-slate-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Contraseña
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 8 caracteres"
                      required
                      minLength={8}
                      className="theme-input w-full rounded-lg px-3.5 py-2.5 pr-10 text-sm text-slate-900 placeholder:text-slate-400 dark:text-white dark:placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="theme-btn-primary theme-focus-ring mt-2 flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-opacity disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>
                    {loading
                      ? mode === 'login'
                        ? 'Iniciando sesión...'
                        : 'Creando cuenta...'
                      : mode === 'login'
                        ? 'Entrar a NexoChat'
                        : 'Crear cuenta y continuar'}
                  </span>
                </button>
              </form>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
