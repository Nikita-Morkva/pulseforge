export type ThemeId =
  | 'mission-control-dark'
  | 'cyber-emerald'
  | 'cyber-amber'
  | 'arctic-light';

export interface ThemePreset {
  id: ThemeId;
  label: string;
  isDark: boolean;
  canvasBg: string;
  cardBg: string;
  elevatedBg: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  accentPrimary: string;
  accentSecondary: string;
  anomaly: string;
  healthy: string;
  warning: string;
}

export const THEME_PRESETS: Record<ThemeId, ThemePreset> = {
  'mission-control-dark': {
    id: 'mission-control-dark',
    label: 'Cobalt Ops',
    isDark: true,
    canvasBg: '#0B0F19',
    cardBg: '#111827',
    elevatedBg: '#172033',
    border: '#1E293B',
    textPrimary: '#F1F5F9',
    textSecondary: '#94A3B8',
    accentPrimary: '#38BDF8',
    accentSecondary: '#818CF8',
    anomaly: '#F43F5E',
    healthy: '#10B981',
    warning: '#F59E0B',
  },
  'cyber-emerald': {
    id: 'cyber-emerald',
    label: 'Cyber Emerald',
    isDark: true,
    canvasBg: '#07100E',
    cardBg: '#0C1916',
    elevatedBg: '#122420',
    border: '#1B342E',
    textPrimary: '#ECFDF5',
    textSecondary: '#86A89E',
    accentPrimary: '#10B981',
    accentSecondary: '#2DD4BF',
    anomaly: '#F43F5E',
    healthy: '#34D399',
    warning: '#F59E0B',
  },
  'cyber-amber': {
    id: 'cyber-amber',
    label: 'Cyber Amber',
    isDark: true,
    canvasBg: '#09090B',
    cardBg: '#18181B',
    elevatedBg: '#202025',
    border: '#27272A',
    textPrimary: '#FAFAFA',
    textSecondary: '#A1A1AA',
    accentPrimary: '#F59E0B',
    accentSecondary: '#FB923C',
    anomaly: '#EF4444',
    healthy: '#10B981',
    warning: '#F59E0B',
  },
  'arctic-light': {
    id: 'arctic-light',
    label: 'Clean Light',
    isDark: false,
    canvasBg: '#F8FAFC',
    cardBg: '#FFFFFF',
    elevatedBg: '#F1F5F9',
    border: '#E2E8F0',
    textPrimary: '#0F172A',
    textSecondary: '#64748B',
    accentPrimary: '#0284C7',
    accentSecondary: '#6366F1',
    anomaly: '#DC2626',
    healthy: '#059669',
    warning: '#D97706',
  },
};

export function resolveTheme(theme?: string | null): ThemePreset {
  if (theme && theme in THEME_PRESETS) {
    return THEME_PRESETS[theme as ThemeId];
  }
  return THEME_PRESETS['mission-control-dark'];
}
