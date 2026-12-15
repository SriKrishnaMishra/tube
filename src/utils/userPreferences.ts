export type LearnerLevel = 'beginner' | 'intermediate' | 'advanced';

export interface UserPreferences {
  level: LearnerLevel;
  language: string;
  goal: string;
  strictTechOnly: boolean;
  onboardingCompleted: boolean;
  onboardingDismissed: boolean;
}

const PREFS_KEY = 'devtube_user_prefs_v1';
export const USER_PREFS_UPDATED_EVENT = 'devtube-user-prefs-updated';

export const GLOBAL_LANGUAGES: { id: string; label: string; nativeLabel: string }[] = [
  { id: 'English', label: 'English', nativeLabel: 'Global' },
  { id: 'Hindi', label: 'Hindi / Hinglish', nativeLabel: 'हिन्दी' },
  { id: 'Tamil', label: 'Tamil', nativeLabel: 'தமிழ்' },
  { id: 'Telugu', label: 'Telugu', nativeLabel: 'తెలుగు' },
  { id: 'Bengali', label: 'Bengali', nativeLabel: 'বাংলা' },
  { id: 'Marathi', label: 'Marathi', nativeLabel: 'मराठी' },
  { id: 'Spanish', label: 'Spanish', nativeLabel: 'Español' },
  { id: 'Portuguese', label: 'Portuguese', nativeLabel: 'Português' },
  { id: 'French', label: 'French', nativeLabel: 'Français' },
  { id: 'Japanese', label: 'Japanese', nativeLabel: '日本語' },
];

export const LEARNING_GOALS: { id: string; label: string; domainFilter?: string; queryHint: string }[] = [
  { id: 'all', label: 'Explore Everything', queryHint: '' },
  { id: 'first-job', label: 'First Tech Job / DSA', domainFilter: 'Software Engineering Practice', queryHint: 'python dsa javascript tutorial' },
  { id: 'ai-llms', label: 'AI & Agents', domainFilter: 'AI & Machine Learning', queryHint: 'ai llm rag agent' },
  { id: 'web-apps', label: 'Build Websites & Apps', domainFilter: 'Web Development', queryHint: 'react nextjs fullstack' },
  { id: 'cloud-sys', label: 'Cloud & System Design', domainFilter: 'Cloud & DevOps', queryHint: 'docker kubernetes system design' },
];

const DEFAULT_PREFS: UserPreferences = {
  level: 'beginner',
  language: 'English',
  goal: 'all',
  strictTechOnly: true,
  onboardingCompleted: false,
  onboardingDismissed: false,
};

export function getUserPreferences(): UserPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw);
    return {
      level:
        parsed?.level === 'intermediate' || parsed?.level === 'advanced'
          ? parsed.level
          : 'beginner',
      language: typeof parsed?.language === 'string' && parsed.language ? parsed.language : 'English',
      goal: typeof parsed?.goal === 'string' && parsed.goal ? parsed.goal : 'all',
      strictTechOnly: typeof parsed?.strictTechOnly === 'boolean' ? parsed.strictTechOnly : true,
      onboardingCompleted: Boolean(parsed?.onboardingCompleted),
      onboardingDismissed: Boolean(parsed?.onboardingDismissed),
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function updateUserPreferences(patch: Partial<UserPreferences>): UserPreferences {
  const next: UserPreferences = {
    ...getUserPreferences(),
    ...patch,
  };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(USER_PREFS_UPDATED_EVENT, { detail: next }));
    } catch {}
  }
  return next;
}
