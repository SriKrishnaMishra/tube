import { ThemeMode } from './types';

export interface ThemeDefinition {
  id: ThemeMode;
  name: string;
  icon: string;
  bgClass: string;
  headerBgClass: string;
  cardBgClass: string;
  borderClass: string;
  textClass: string;
  textMutedClass: string;
  primaryAccentClass: string;
  badgeClass: string;
  accentGradient: string;
}

export const THEMES: Record<ThemeMode, ThemeDefinition> = {
  dark: {
    id: 'dark',
    name: 'Figma Dark Canvas',
    icon: '',
    bgClass: 'bg-[#0D0D0F]',
    headerBgClass: 'bg-[#141417] border-white/[0.08]',
    cardBgClass: 'bg-[#18181C] hover:bg-[#202026]',
    borderClass: 'border-white/[0.08]',
    textClass: 'text-zinc-100',
    textMutedClass: 'text-zinc-400',
    primaryAccentClass: 'text-[#0D99FF]',
    badgeClass: 'bg-[#0D99FF]/10 text-[#0D99FF] border-[#0D99FF]/25',
    accentGradient: 'from-[#0D99FF] to-[#0D99FF]',
  },
  light: {
    id: 'light',
    name: 'Figma Paper Frame',
    icon: '',
    bgClass: 'bg-[#F5F5F7]',
    headerBgClass: 'bg-white border-zinc-200',
    cardBgClass: 'bg-white hover:bg-zinc-50',
    borderClass: 'border-zinc-200',
    textClass: 'text-zinc-900',
    textMutedClass: 'text-zinc-500',
    primaryAccentClass: 'text-[#0D99FF]',
    badgeClass: 'bg-[#0D99FF]/10 text-[#0B87E0] border-[#0D99FF]/25',
    accentGradient: 'from-[#0D99FF] to-[#0D99FF]',
  },
  cyberpunk: {
    id: 'cyberpunk',
    name: 'Slate Cobalt',
    icon: '',
    bgClass: 'bg-[#0B0E14]',
    headerBgClass: 'bg-[#11151E] border-white/[0.08]',
    cardBgClass: 'bg-[#161B26] hover:bg-[#1D2432] border-white/[0.08]',
    borderClass: 'border-white/[0.08]',
    textClass: 'text-slate-100',
    textMutedClass: 'text-slate-400',
    primaryAccentClass: 'text-[#0D99FF]',
    badgeClass: 'bg-[#0D99FF]/10 text-[#0D99FF] border-[#0D99FF]/25',
    accentGradient: 'from-[#0D99FF] to-[#0D99FF]',
  },
  emerald: {
    id: 'emerald',
    name: 'Charcoal Sage',
    icon: '',
    bgClass: 'bg-[#0C110F]',
    headerBgClass: 'bg-[#121916] border-white/[0.08]',
    cardBgClass: 'bg-[#161F1B] hover:bg-[#1D2823] border-white/[0.08]',
    borderClass: 'border-white/[0.08]',
    textClass: 'text-zinc-100',
    textMutedClass: 'text-zinc-400',
    primaryAccentClass: 'text-[#10B981]',
    badgeClass: 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/25',
    accentGradient: 'from-[#10B981] to-[#10B981]',
  },
  sunset: {
    id: 'sunset',
    name: 'Graphite Amber',
    icon: '',
    bgClass: 'bg-[#110F0D]',
    headerBgClass: 'bg-[#171412] border-white/[0.08]',
    cardBgClass: 'bg-[#1D1916] hover:bg-[#26211D] border-white/[0.08]',
    borderClass: 'border-white/[0.08]',
    textClass: 'text-zinc-100',
    textMutedClass: 'text-zinc-400',
    primaryAccentClass: 'text-[#F59E0B]',
    badgeClass: 'bg-[#F59E0B]/10 text-[#F59E0B] border-[#F59E0B]/25',
    accentGradient: 'from-[#F59E0B] to-[#F59E0B]',
  },
};
