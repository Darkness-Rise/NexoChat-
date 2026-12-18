import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Bell,
  Check,
  Copy,
  Database,
  EyeOff,
  HardDrive,
  Info,
  Palette,
  RotateCcw,
  Settings,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { APPWRITE_CONFIG } from '../lib/appwrite';
import {
  APP_VERSION,
  DEFAULT_APP_SETTINGS,
  THEME_PRESETS,
  buildGradientBackground,
  isValidHexColor,
  normalizeHexColor,
  resolveActiveThemeColors,
  type AppSettings,
  type ThemePresetId,
} from '../lib/appSettings';
import { clearAppwriteImageCache } from '../services/nexoService';

interface AppSettingsModalProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onClearLocalReadCache: () => void;
  onClose: () => void;
}

type SettingsSectionId = 'apariencia' | 'notificaciones' | 'privacidad' | 'datos';

function SettingToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="theme-elevated-surface theme-border theme-focus-ring theme-row-hover flex w-full items-start justify-between gap-4 rounded-xl border px-3.5 py-3 text-left transition-colors"
    >
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
          {title}
        </p>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {description}
        </p>
      </div>
      <span
        aria-hidden="true"
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
          checked
            ? 'theme-btn-primary border-transparent'
            : 'border-slate-300 bg-slate-200 dark:border-white/15 dark:bg-white/10'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </span>
    </button>
  );
}

function SectionHeading({
  icon,
  title,
  subtitle,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <div className="theme-accent-soft theme-accent-text mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
        {icon}
      </div>
      <div className="min-w-0">
        <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
          {title}
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
      </div>
    </div>
  );
}

export function AppSettingsModal({
  settings,
  onUpdateSettings,
  onClearLocalReadCache,
  onClose,
}: AppSettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsSectionId>('apariencia');
  const bodyScrollRef = useRef<HTMLDivElement>(null);
  const [primaryHexDraft, setPrimaryHexDraft] = useState(
    settings.customPrimary
  );
  const [secondaryHexDraft, setSecondaryHexDraft] = useState(
    settings.customSecondary
  );
  const [cacheMessage, setCacheMessage] = useState<string | null>(null);
  const [confirmClearSession, setConfirmClearSession] = useState(false);
  const [copiedEndpoint, setCopiedEndpoint] = useState(false);

  useEffect(() => {
    setPrimaryHexDraft(settings.customPrimary);
  }, [settings.customPrimary]);

  useEffect(() => {
    setSecondaryHexDraft(settings.customSecondary);
  }, [settings.customSecondary]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0;
    }
  }, [activeTab]);

  const activeTheme = resolveActiveThemeColors(settings);

  const handleSelectPreset = (presetId: ThemePresetId) => {
    if (presetId === 'custom') {
      onUpdateSettings({ themePreset: 'custom' });
      return;
    }
    const found = THEME_PRESETS.find((p) => p.id === presetId);
    if (found && found.id !== 'default') {
      onUpdateSettings({
        themePreset: presetId,
        customPrimary: found.primary,
        customSecondary: found.secondary,
      });
    } else {
      onUpdateSettings({ themePreset: presetId });
    }
  };

  const handlePrimaryColorChange = (raw: string) => {
    setPrimaryHexDraft(raw);
    if (isValidHexColor(raw)) {
      onUpdateSettings({
        themePreset: 'custom',
        customPrimary: normalizeHexColor(
          raw,
          DEFAULT_APP_SETTINGS.customPrimary
        ),
      });
    }
  };

  const handleSecondaryColorChange = (raw: string) => {
    setSecondaryHexDraft(raw);
    if (isValidHexColor(raw)) {
      onUpdateSettings({
        themePreset: 'custom',
        customSecondary: normalizeHexColor(
          raw,
          DEFAULT_APP_SETTINGS.customSecondary
        ),
      });
    }
  };

  const handleResetAppearance = () => {
    onUpdateSettings({
      themePreset: DEFAULT_APP_SETTINGS.themePreset,
      customPrimary: DEFAULT_APP_SETTINGS.customPrimary,
      customSecondary: DEFAULT_APP_SETTINGS.customSecondary,
      compactMessages: false,
      reduceMotion: false,
    });
  };

  const handleClearImageCache = () => {
    const cleared = clearAppwriteImageCache();
    setCacheMessage(
      cleared > 0
        ? `Caché local de imágenes limpiada (${cleared} ${
            cleared === 1 ? 'archivo liberado' : 'archivos liberados'
          }).`
        : 'La caché local de imágenes ya estaba vacía.'
    );
  };

  const handleConfirmClearSessionCache = () => {
    clearAppwriteImageCache();
    onClearLocalReadCache();
    setConfirmClearSession(false);
    setCacheMessage(
      'Caché local de imágenes y estado de lectura reiniciados correctamente.'
    );
  };

  const handleCopyEndpoint = async () => {
    try {
      await navigator.clipboard.writeText(APPWRITE_CONFIG.endpoint);
      setCopiedEndpoint(true);
      window.setTimeout(() => setCopiedEndpoint(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleSelectTab = (sectionId: SettingsSectionId) => {
    setActiveTab(sectionId);
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0;
    }
  };

  const previewBg = buildGradientBackground(
    activeTheme.primary,
    activeTheme.secondary,
    activeTheme.isCustomOrPreset
  );

  const navItems: Array<{
    id: SettingsSectionId;
    label: string;
    icon: ReactNode;
  }> = [
    {
      id: 'apariencia',
      label: 'Apariencia',
      icon: <Palette className="h-3.5 w-3.5" />,
    },
    {
      id: 'notificaciones',
      label: 'Notificaciones',
      icon: <Bell className="h-3.5 w-3.5" />,
    },
    {
      id: 'privacidad',
      label: 'Privacidad',
      icon: <Shield className="h-3.5 w-3.5" />,
    },
    {
      id: 'datos',
      label: 'Datos',
      icon: <Database className="h-3.5 w-3.5" />,
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/65 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="theme-panel-surface theme-border flex h-[94dvh] w-full flex-col overflow-hidden rounded-t-2xl border text-slate-900 shadow-2xl dark:text-slate-100 sm:h-auto sm:max-h-[88dvh] sm:max-w-2xl sm:rounded-2xl">
        {/* Sticky Header */}
        <div className="theme-header-surface theme-border shrink-0 border-b px-4 pt-3.5 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="theme-accent-soft theme-accent-text flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
                <Settings className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <h2
                  id="app-settings-title"
                  className="truncate font-display text-base font-bold text-slate-900 dark:text-white"
                >
                  Ajustes de la app
                </h2>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  Preferencias generales de NexoChat
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar ajustes de la app"
              className="theme-btn-soft theme-focus-ring flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors dark:text-slate-400"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Independent horizontal tab bar */}
          <div
            role="tablist"
            aria-label="Secciones de ajustes"
            className="nexo-scroll -mx-4 mt-3 flex flex-nowrap items-stretch gap-1 overflow-x-auto px-4 scroll-smooth sm:-mx-6 sm:px-6"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  id={`nexo-settings-tab-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={`nexo-settings-panel-${item.id}`}
                  onClick={() => handleSelectTab(item.id)}
                  className={`theme-focus-ring relative inline-flex shrink-0 items-center gap-1.5 rounded-t-lg px-3 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'theme-accent-soft theme-accent-text'
                      : 'theme-hover-accent text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-0.5 rounded-full"
                      style={{ backgroundColor: 'var(--theme-accent)' }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Content (renders ONLY active tab) */}
        <div
          ref={bodyScrollRef}
          className="nexo-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 pb-8 sm:px-6"
        >
          {/* 1. APARIENCIA */}
          {activeTab === 'apariencia' && (
            <section
              id="nexo-settings-panel-apariencia"
              role="tabpanel"
              aria-labelledby="nexo-settings-tab-apariencia"
              className="space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <SectionHeading
                  icon={<Palette className="h-4 w-4" />}
                  title="Apariencia"
                  subtitle="Degradados oscuros difuminados y densidad del chat."
                />
                <button
                  type="button"
                  onClick={handleResetAppearance}
                  className="theme-btn-soft theme-focus-ring inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Restablecer</span>
                </button>
              </div>

              {/* Dual-color gradient presets (dark-only) */}
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-slate-300">
                  Temas oscuros con colores difuminados
                </p>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {THEME_PRESETS.map((preset) => {
                    const isSelected = settings.themePreset === preset.id;
                    const label = preset.label;
                    const swatchBg = buildGradientBackground(
                      preset.primary,
                      preset.secondary,
                      preset.id !== 'default'
                    );

                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectPreset(preset.id)}
                        aria-pressed={isSelected}
                        className={`theme-focus-ring group flex flex-col gap-2 rounded-xl border p-2 text-left transition-all ${
                          isSelected
                            ? 'theme-accent-border theme-accent-soft nexo-accent-ring'
                            : 'theme-elevated-surface theme-border theme-row-hover'
                        }`}
                      >
                        <div
                          className="relative h-10 w-full overflow-hidden rounded-lg border border-black/10 dark:border-white/10"
                          style={{ background: swatchBg }}
                        >
                          {preset.id !== 'default' && (
                            <div
                              className="absolute bottom-1.5 right-1.5 flex items-center gap-1"
                              aria-hidden="true"
                            >
                              <span
                                className="h-2.5 w-2.5 rounded-full ring-1 ring-white/40"
                                style={{ backgroundColor: preset.primary }}
                              />
                              <span
                                className="h-2.5 w-2.5 rounded-full ring-1 ring-white/40"
                                style={{ backgroundColor: preset.secondary }}
                              />
                            </div>
                          )}
                          {isSelected && (
                            <span className="absolute left-1.5 top-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-slate-900/80 text-white dark:bg-white dark:text-slate-900">
                              <Check className="h-3 w-3" />
                            </span>
                          )}
                        </div>
                        <span className="truncate text-[11px] font-medium text-slate-800 dark:text-slate-200">
                          {label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom 2-color picker + live preview */}
              <div className="theme-elevated-surface theme-border space-y-3 rounded-xl border p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Colores propios (degradado de 2 colores)
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Aplica un difuminado sutil de baja opacidad para conservar
                      la legibilidad.
                    </p>
                  </div>
                  {settings.themePreset === 'custom' && (
                    <span className="nexo-accent-tint-border theme-accent-soft theme-accent-text shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold">
                      Activo
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block space-y-1.5">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Color primario
                    </span>
                    <div className="theme-input flex items-center gap-2 rounded-lg px-2.5 py-1.5">
                      <input
                        type="color"
                        value={normalizeHexColor(
                          settings.customPrimary,
                          DEFAULT_APP_SETTINGS.customPrimary
                        )}
                        onChange={(e) =>
                          handlePrimaryColorChange(e.target.value)
                        }
                        aria-label="Selector de color primario"
                        className="h-7 w-9 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                      />
                      <input
                        type="text"
                        value={primaryHexDraft}
                        onChange={(e) =>
                          handlePrimaryColorChange(e.target.value)
                        }
                        spellCheck={false}
                        maxLength={7}
                        placeholder="#2563eb"
                        aria-label="Código hexadecimal del color primario"
                        className="min-w-0 flex-1 bg-transparent font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:bg-transparent focus:outline-none dark:bg-transparent dark:text-slate-100 dark:focus:bg-transparent"
                      />
                    </div>
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Color secundario / difuminado
                    </span>
                    <div className="theme-input flex items-center gap-2 rounded-lg px-2.5 py-1.5">
                      <input
                        type="color"
                        value={normalizeHexColor(
                          settings.customSecondary,
                          DEFAULT_APP_SETTINGS.customSecondary
                        )}
                        onChange={(e) =>
                          handleSecondaryColorChange(e.target.value)
                        }
                        aria-label="Selector de color secundario"
                        className="h-7 w-9 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                      />
                      <input
                        type="text"
                        value={secondaryHexDraft}
                        onChange={(e) =>
                          handleSecondaryColorChange(e.target.value)
                        }
                        spellCheck={false}
                        maxLength={7}
                        placeholder="#06b6d4"
                        aria-label="Código hexadecimal del color secundario"
                        className="min-w-0 flex-1 bg-transparent font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:bg-transparent focus:outline-none dark:bg-transparent dark:text-slate-100 dark:focus:bg-transparent"
                      />
                    </div>
                  </label>
                </div>

                {/* Live contrast preview */}
                <div
                  className="theme-border overflow-hidden rounded-xl border p-3"
                  style={{ background: previewBg }}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                    <span className="font-medium">Vista previa del fondo</span>
                    <span className="font-mono opacity-80">
                      {activeTheme.primary} · {activeTheme.secondary}
                    </span>
                  </div>
                  <div className="mt-2.5 flex flex-col gap-1.5">
                    <div className="theme-panel-surface theme-border max-w-[75%] self-start rounded-xl rounded-tl-sm border px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100">
                      Contraste equilibrado para leer cómodo.
                    </div>
                    <div
                      className="max-w-[70%] self-end rounded-xl rounded-tr-sm px-3 py-1.5 text-xs text-white"
                      style={{
                        background: activeTheme.isCustomOrPreset
                          ? `linear-gradient(135deg, ${activeTheme.primary} 0%, ${activeTheme.secondary} 100%)`
                          : 'var(--theme-gradient)',
                      }}
                    >
                      Así lucen tus mensajes enviados.
                    </div>
                  </div>
                </div>
              </div>

              {/* Density & motion toggles */}
              <div className="space-y-2.5">
                <SettingToggleRow
                  title="Vista compacta de mensajes"
                  description="Reduce el espaciado vertical y el relleno de las burbujas para ver más mensajes en pantalla."
                  checked={settings.compactMessages}
                  onChange={(next) =>
                    onUpdateSettings({ compactMessages: next })
                  }
                />
                <SettingToggleRow
                  title="Reducir animaciones"
                  description="Desactiva transiciones, desplazamientos suaves y efectos pulsantes en la interfaz."
                  checked={settings.reduceMotion}
                  onChange={(next) => onUpdateSettings({ reduceMotion: next })}
                />
              </div>
            </section>
          )}

          {/* 2. NOTIFICACIONES */}
          {activeTab === 'notificaciones' && (
            <section
              id="nexo-settings-panel-notificaciones"
              role="tabpanel"
              aria-labelledby="nexo-settings-tab-notificaciones"
              className="space-y-4"
            >
              <SectionHeading
                icon={<Bell className="h-4 w-4" />}
                title="Notificaciones"
                subtitle="Controla qué indicadores y contadores de no leídos se muestran."
              />

              <div className="space-y-2.5">
                <SettingToggleRow
                  title="Badges de no leídos en DMs"
                  description="Muestra contadores rojos y accesos directos de mensajes privados sin leer."
                  checked={settings.showDmUnreadBadges}
                  onChange={(next) =>
                    onUpdateSettings({ showDmUnreadBadges: next })
                  }
                />
                <SettingToggleRow
                  title="Badges de no leídos en canales"
                  description="Muestra contadores de mensajes sin leer dentro de los canales de servidor."
                  checked={settings.showChannelUnreadBadges}
                  onChange={(next) =>
                    onUpdateSettings({ showChannelUnreadBadges: next })
                  }
                />
                <SettingToggleRow
                  title="Badges de no leídos en servidores"
                  description="Muestra indicadores numéricos en los iconos de servidores de la barra izquierda."
                  checked={settings.showServerUnreadBadges}
                  onChange={(next) =>
                    onUpdateSettings({ showServerUnreadBadges: next })
                  }
                />
                <SettingToggleRow
                  title="Avisos de solicitudes pendientes"
                  description="Muestra el contador de solicitudes de amistad recibidas en las pestañas Amigos y Pendientes."
                  checked={settings.showFriendRequestBadges}
                  onChange={(next) =>
                    onUpdateSettings({ showFriendRequestBadges: next })
                  }
                />
              </div>
            </section>
          )}

          {/* 3. PRIVACIDAD Y SOCIAL */}
          {activeTab === 'privacidad' && (
            <section
              id="nexo-settings-panel-privacidad"
              role="tabpanel"
              aria-labelledby="nexo-settings-tab-privacidad"
              className="space-y-4"
            >
              <SectionHeading
                icon={<EyeOff className="h-4 w-4" />}
                title="Privacidad y social"
                subtitle="Ajusta la visibilidad de notas y vistas previas en tus listas."
              />

              <div className="space-y-2.5">
                <SettingToggleRow
                  title="Mostrar notas de amigos en Estados (24h)"
                  description="Muestra las notas rápidas de tus amigos junto a los círculos de estados de 24 horas."
                  checked={settings.showFriendNotesInStatusRow}
                  onChange={(next) =>
                    onUpdateSettings({ showFriendNotesInStatusRow: next })
                  }
                />
                <SettingToggleRow
                  title="Ocultar previsualizaciones en lista"
                  description="Oculta notas, bios y descripciones en la lista de amigos y canales para mayor privacidad."
                  checked={settings.hideListPreviews}
                  onChange={(next) =>
                    onUpdateSettings({ hideListPreviews: next })
                  }
                />
              </div>
            </section>
          )}

          {/* 4. DATOS Y CACHÉ */}
          {activeTab === 'datos' && (
            <section
              id="nexo-settings-panel-datos"
              role="tabpanel"
              aria-labelledby="nexo-settings-tab-datos"
              className="space-y-4"
            >
              <SectionHeading
                icon={<HardDrive className="h-4 w-4" />}
                title="Datos y caché"
                subtitle="Limpieza de archivos en memoria y detalles de conexión."
              />

              <div className="space-y-2.5">
                <div className="theme-elevated-surface theme-border flex flex-col gap-2.5 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      Caché local de imágenes
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Libera URLs de imágenes guardadas en memoria durante esta
                      sesión.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearImageCache}
                    className="theme-btn-soft theme-focus-ring inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Limpiar imágenes</span>
                  </button>
                </div>

                <div className="theme-elevated-surface theme-border flex flex-col gap-2.5 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      Caché local de sesión y lectura
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Borra la caché de imágenes y el registro local de mensajes
                      leídos en este navegador.
                    </p>
                  </div>
                  {confirmClearSession ? (
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={handleConfirmClearSessionCache}
                        className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60 whitespace-nowrap"
                      >
                        Confirmar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearSession(false)}
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearSession(true)}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500/50 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70 whitespace-nowrap"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Limpiar caché</span>
                    </button>
                  )}
                </div>

                {cacheMessage && (
                  <p className="nexo-accent-tint-border theme-accent-soft theme-accent-text rounded-lg border px-3 py-2 text-xs font-medium">
                    {cacheMessage}
                  </p>
                )}

                {/* Read-only App version & Appwrite Endpoint */}
                <div className="theme-elevated-surface theme-border space-y-3 rounded-xl border p-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                      <Info className="h-3.5 w-3.5" />
                      <span>Versión de NexoChat</span>
                    </span>
                    <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                      v{APP_VERSION}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="appwrite-endpoint-readonly"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                    >
                      Endpoint de Appwrite (solo lectura)
                    </label>
                    <div className="theme-input flex items-center gap-2 rounded-lg px-2.5 py-2">
                      <input
                        id="appwrite-endpoint-readonly"
                        type="text"
                        readOnly
                        value={APPWRITE_CONFIG.endpoint}
                        className="min-w-0 flex-1 bg-transparent font-mono text-xs text-slate-800 focus:bg-transparent focus:outline-none dark:bg-transparent dark:text-slate-200 dark:focus:bg-transparent"
                      />
                      <button
                        type="button"
                        onClick={handleCopyEndpoint}
                        title="Copiar endpoint"
                        aria-label="Copiar endpoint de Appwrite"
                        className="theme-btn-soft inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                      >
                        {copiedEndpoint ? (
                          <>
                            <Check className="theme-accent-text h-3 w-3" />
                            <span>Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Copiar</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="theme-header-surface theme-border flex shrink-0 items-center justify-between gap-3 border-t px-4 py-3 sm:px-6">
          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
            Los cambios se guardan automáticamente en este navegador.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="theme-btn-primary theme-focus-ring shrink-0 rounded-lg px-4 py-2 text-xs font-semibold transition-opacity"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );
}
