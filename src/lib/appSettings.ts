export type ThemePresetId =
  | 'default'
  | 'ocean'
  | 'emerald'
  | 'violet'
  | 'crimson'
  | 'amber'
  | 'cyan'
  | 'rose'
  | 'custom';

export interface ThemePresetDefinition {
  id: Exclude<ThemePresetId, 'custom'>;
  label: string;
  primary: string;
  secondary: string;
}

export interface AppSettings {
  themePreset: ThemePresetId;
  customPrimary: string;
  customSecondary: string;
  compactMessages: boolean;
  reduceMotion: boolean;
  showDmUnreadBadges: boolean;
  showChannelUnreadBadges: boolean;
  showServerUnreadBadges: boolean;
  showFriendRequestBadges: boolean;
  showFriendNotesInStatusRow: boolean;
  hideListPreviews: boolean;
}

export const APP_SETTINGS_STORAGE_KEY = 'nexochat_app_settings_v1';
export const APP_VERSION = '1.0.0';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  themePreset: 'default',
  customPrimary: '#2563eb',
  customSecondary: '#06b6d4',
  compactMessages: false,
  reduceMotion: false,
  showDmUnreadBadges: true,
  showChannelUnreadBadges: true,
  showServerUnreadBadges: true,
  showFriendRequestBadges: true,
  showFriendNotesInStatusRow: true,
  hideListPreviews: false,
};

export const THEME_PRESETS: ThemePresetDefinition[] = [
  {
    id: 'default',
    label: 'Neutro (Estándar)',
    primary: '#2563eb',
    secondary: '#3b82f6',
  },
  {
    id: 'ocean',
    label: 'Azul y negro',
    primary: '#2563eb',
    secondary: '#0ea5e9',
  },
  {
    id: 'emerald',
    label: 'Verde y negro',
    primary: '#10b981',
    secondary: '#0d9488',
  },
  {
    id: 'violet',
    label: 'Morado y negro',
    primary: '#8b5cf6',
    secondary: '#6366f1',
  },
  {
    id: 'crimson',
    label: 'Rojo/vino y negro',
    primary: '#e11d48',
    secondary: '#9f1239',
  },
  {
    id: 'amber',
    label: 'Ámbar y negro',
    primary: '#f59e0b',
    secondary: '#ea580c',
  },
  {
    id: 'cyan',
    label: 'Cian y negro',
    primary: '#06b6d4',
    secondary: '#2563eb',
  },
  {
    id: 'rose',
    label: 'Rosa/magenta y negro',
    primary: '#ec4899',
    secondary: '#c026d3',
  },
];

export function isValidHexColor(value: string): boolean {
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value.trim());
}

export function normalizeHexColor(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (!isValidHexColor(trimmed)) return fallback;
  if (trimmed.length === 4) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return trimmed.toLowerCase();
}

export function hexToRgbString(hex: string, fallback = '37, 99, 235'): string {
  const normalized = normalizeHexColor(hex, '');
  if (!normalized) return fallback;
  const r = parseInt(normalized.slice(1, 3), 16);
  const g = parseInt(normalized.slice(3, 5), 16);
  const b = parseInt(normalized.slice(5, 7), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return fallback;
  return `${r}, ${g}, ${b}`;
}

export function mixHexColors(
  hexA: string,
  hexB: string,
  weightA: number
): string {
  const a = normalizeHexColor(hexA, '#2563eb');
  const b = normalizeHexColor(hexB, '#000000');
  const w = Math.max(0, Math.min(1, weightA));
  const r = Math.round(
    parseInt(a.slice(1, 3), 16) * w + parseInt(b.slice(1, 3), 16) * (1 - w)
  );
  const g = Math.round(
    parseInt(a.slice(3, 5), 16) * w + parseInt(b.slice(3, 5), 16) * (1 - w)
  );
  const bl = Math.round(
    parseInt(a.slice(5, 7), 16) * w + parseInt(b.slice(5, 7), 16) * (1 - w)
  );
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl.toString(16).padStart(2, '0')}`;
}

export function resolveActiveThemeColors(settings: AppSettings): {
  primary: string;
  secondary: string;
  isCustomOrPreset: boolean;
} {
  if (settings.themePreset === 'custom') {
    return {
      primary: normalizeHexColor(
        settings.customPrimary,
        DEFAULT_APP_SETTINGS.customPrimary
      ),
      secondary: normalizeHexColor(
        settings.customSecondary,
        DEFAULT_APP_SETTINGS.customSecondary
      ),
      isCustomOrPreset: true,
    };
  }

  const preset = THEME_PRESETS.find((p) => p.id === settings.themePreset);
  if (!preset || preset.id === 'default') {
    return {
      primary: '#2563eb',
      secondary: '#3b82f6',
      isCustomOrPreset: false,
    };
  }

  return {
    primary: preset.primary,
    secondary: preset.secondary,
    isCustomOrPreset: true,
  };
}

export function buildGradientBackground(
  primary: string,
  secondary: string,
  isActive: boolean
): string {
  if (!isActive) {
    return '#0B101B';
  }

  const rgb1 = hexToRgbString(primary, '37, 99, 235');
  const rgb2 = hexToRgbString(secondary, '14, 165, 233');
  const darkBase = mixHexColors(primary, '#050608', 0.04);

  return [
    `radial-gradient(ellipse 85% 65% at 15% 12%, rgba(${rgb1}, 0.22), transparent 65%)`,
    `radial-gradient(ellipse 80% 60% at 88% 85%, rgba(${rgb2}, 0.16), transparent 68%)`,
    `linear-gradient(145deg, rgba(${rgb1}, 0.09) 0%, ${darkBase} 48%, rgba(${rgb2}, 0.1) 100%)`,
  ].join(', ');
}

export function buildSidebarGradient(
  primary: string,
  secondary: string,
  isActive: boolean
): string {
  if (!isActive) {
    return '#0f172a';
  }

  const rgb1 = hexToRgbString(primary, '37, 99, 235');
  const rgb2 = hexToRgbString(secondary, '14, 165, 233');
  const darkPanel = mixHexColors(primary, '#07080c', 0.06);

  return [
    `radial-gradient(circle at 0% 0%, rgba(${rgb1}, 0.16), transparent 60%)`,
    `radial-gradient(circle at 100% 100%, rgba(${rgb2}, 0.12), transparent 60%)`,
    darkPanel,
  ].join(', ');
}

export function buildRailGradient(
  primary: string,
  secondary: string,
  isActive: boolean
): string {
  if (!isActive) {
    return '#070B13';
  }

  const rgb1 = hexToRgbString(primary, '37, 99, 235');
  const rgb2 = hexToRgbString(secondary, '14, 165, 233');
  const midBase = mixHexColors(primary, '#040508', 0.05);

  return `linear-gradient(180deg, rgba(${rgb1}, 0.24) 0%, ${midBase} 52%, rgba(${rgb2}, 0.2) 100%)`;
}

export function loadAppSettings(): AppSettings {
  if (typeof window === 'undefined') return DEFAULT_APP_SETTINGS;
  try {
    const raw = window.localStorage.getItem(APP_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_APP_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings> | null;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_APP_SETTINGS;

    const validPresets = new Set<ThemePresetId>([
      'default',
      'ocean',
      'emerald',
      'violet',
      'crimson',
      'amber',
      'cyan',
      'rose',
      'custom',
    ]);

    return {
      themePreset:
        parsed.themePreset && validPresets.has(parsed.themePreset)
          ? parsed.themePreset
          : DEFAULT_APP_SETTINGS.themePreset,
      customPrimary:
        typeof parsed.customPrimary === 'string' &&
        isValidHexColor(parsed.customPrimary)
          ? normalizeHexColor(
              parsed.customPrimary,
              DEFAULT_APP_SETTINGS.customPrimary
            )
          : DEFAULT_APP_SETTINGS.customPrimary,
      customSecondary:
        typeof parsed.customSecondary === 'string' &&
        isValidHexColor(parsed.customSecondary)
          ? normalizeHexColor(
              parsed.customSecondary,
              DEFAULT_APP_SETTINGS.customSecondary
            )
          : DEFAULT_APP_SETTINGS.customSecondary,
      compactMessages: Boolean(parsed.compactMessages),
      reduceMotion: Boolean(parsed.reduceMotion),
      showDmUnreadBadges:
        typeof parsed.showDmUnreadBadges === 'boolean'
          ? parsed.showDmUnreadBadges
          : DEFAULT_APP_SETTINGS.showDmUnreadBadges,
      showChannelUnreadBadges:
        typeof parsed.showChannelUnreadBadges === 'boolean'
          ? parsed.showChannelUnreadBadges
          : DEFAULT_APP_SETTINGS.showChannelUnreadBadges,
      showServerUnreadBadges:
        typeof parsed.showServerUnreadBadges === 'boolean'
          ? parsed.showServerUnreadBadges
          : DEFAULT_APP_SETTINGS.showServerUnreadBadges,
      showFriendRequestBadges:
        typeof parsed.showFriendRequestBadges === 'boolean'
          ? parsed.showFriendRequestBadges
          : DEFAULT_APP_SETTINGS.showFriendRequestBadges,
      showFriendNotesInStatusRow:
        typeof parsed.showFriendNotesInStatusRow === 'boolean'
          ? parsed.showFriendNotesInStatusRow
          : DEFAULT_APP_SETTINGS.showFriendNotesInStatusRow,
      hideListPreviews: Boolean(parsed.hideListPreviews),
    };
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

export function saveAppSettings(settings: AppSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      APP_SETTINGS_STORAGE_KEY,
      JSON.stringify(settings)
    );
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

export function applyAppSettingsToDocument(settings: AppSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.add('dark');

  const { primary, secondary, isCustomOrPreset } =
    resolveActiveThemeColors(settings);
  const rgb1 = hexToRgbString(primary, '37, 99, 235');
  const rgb2 = hexToRgbString(secondary, '14, 165, 233');

  const getRelativeLuminance = (hex: string): number => {
    const norm = normalizeHexColor(hex, '#2563eb');
    const r = parseInt(norm.slice(1, 3), 16) / 255;
    const g = parseInt(norm.slice(3, 5), 16) / 255;
    const b = parseInt(norm.slice(5, 7), 16) / 255;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const primaryLum = getRelativeLuminance(primary);
  const accentText = mixHexColors(
    primary,
    '#ffffff',
    primaryLum < 0.2 ? 0.42 : 0.56
  );

  const bgMain = isCustomOrPreset
    ? mixHexColors(primary, '#050608', 0.04)
    : '#0b101b';

  const bgPanel = isCustomOrPreset
    ? mixHexColors(primary, '#07080c', 0.07)
    : '#0f172a';

  const bgElevated = isCustomOrPreset
    ? mixHexColors(primary, '#111218', 0.11)
    : '#141d31';

  const borderColor = isCustomOrPreset ? `rgba(${rgb1}, 0.24)` : '#1e293b';

  const headerBg = isCustomOrPreset
    ? `rgba(${hexToRgbString(bgPanel, '7, 8, 12')}, 0.82)`
    : '#0f172a';

  const accentSoft = `rgba(${rgb1}, 0.18)`;
  const accentSoftStrong = `rgba(${rgb1}, 0.28)`;
  const gradient = `linear-gradient(135deg, ${primary} 0%, ${secondary} 100%)`;
  const appBg = buildGradientBackground(primary, secondary, isCustomOrPreset);
  const sidebarBg = buildSidebarGradient(primary, secondary, isCustomOrPreset);
  const railBg = buildRailGradient(primary, secondary, isCustomOrPreset);

  root.dataset.customTheme = isCustomOrPreset ? 'true' : 'false';
  root.dataset.reduceMotion = settings.reduceMotion ? 'true' : 'false';
  root.dataset.compactMessages = settings.compactMessages ? 'true' : 'false';

  // Primary requested --theme-* variables
  root.style.setProperty('--theme-accent', primary);
  root.style.setProperty('--theme-accent-2', secondary);
  root.style.setProperty('--theme-accent-rgb', rgb1);
  root.style.setProperty('--theme-accent-2-rgb', rgb2);
  root.style.setProperty('--theme-accent-soft', accentSoft);
  root.style.setProperty('--theme-accent-soft-strong', accentSoftStrong);
  root.style.setProperty('--theme-accent-text', accentText);
  root.style.setProperty('--theme-bg-main', bgMain);
  root.style.setProperty('--theme-bg-panel', bgPanel);
  root.style.setProperty('--theme-bg-elevated', bgElevated);
  root.style.setProperty('--theme-border', borderColor);
  root.style.setProperty('--theme-header-bg', headerBg);
  root.style.setProperty('--theme-gradient', gradient);
  root.style.setProperty('--theme-app-bg', appBg);
  root.style.setProperty('--theme-sidebar-bg', sidebarBg);
  root.style.setProperty('--theme-rail-bg', railBg);

  // Backwards-compatible aliases
  root.style.setProperty('--nexo-accent', primary);
  root.style.setProperty('--nexo-accent-2', secondary);
  root.style.setProperty('--nexo-accent-rgb', rgb1);
  root.style.setProperty('--nexo-accent-2-rgb', rgb2);
  root.style.setProperty('--nexo-accent-soft', accentSoft);
  root.style.setProperty('--nexo-app-bg', appBg);
  root.style.setProperty('--nexo-sidebar-bg', sidebarBg);
  root.style.setProperty('--nexo-rail-bg', railBg);
}
