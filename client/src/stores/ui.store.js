import { defineStore } from 'pinia';
import { markResearchHome } from '../services/researchWorkspace.js';

const THEME_KEY = 'gyanwire-theme';

export function readStoredTheme() {
  try {
    return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function applyTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // Preference stays for this visit when storage is blocked.
  }
  return next;
}

export const useUiStore = defineStore('ui', {
  state: () => ({
    activePopup: null, // 'login' | 'register' | null
    /** Headline the visitor clicked before the auth popup opened. */
    authStory: '',
    /** idea | collection | '' — why the popup opened. */
    authIntent: '',
    /** Bumped when the header brand asks to return to the home workspace. */
    homeNonce: 0,
    theme: 'dark',
    /** Daily-limit dialog: { kind: 'idea' | 'search' | 'plan', message?, resetsAt? } or null. */
    limit: null,
    /** Set right after a new account signs in so the onboarding questions show once. */
    onboardingDue: false,
  }),

  getters: {
    isLoginOpen: (state) => state.activePopup === 'login',
    isRegisterOpen: (state) => state.activePopup === 'register',
    isAnyPopupOpen: (state) => Boolean(state.activePopup),
  },

  actions: {
    openLoginPopup(context) {
      if (context) {
        this.authStory = context.storyTitle || '';
        this.authIntent = context.intent || (context.storyTitle ? 'idea' : '');
      }
      this.activePopup = 'login';
    },
    openRegisterPopup(context) {
      if (context) {
        this.authStory = context.storyTitle || '';
        this.authIntent = context.intent || (context.storyTitle ? 'idea' : '');
      }
      this.activePopup = 'register';
    },
    closePopup() {
      this.activePopup = null;
      this.authStory = '';
      this.authIntent = '';
    },
    requestOnboarding() {
      this.onboardingDue = true;
    },
    finishOnboarding() {
      this.onboardingDue = false;
    },
    openLimit(kind = 'idea', detail = {}) {
      this.limit = { kind, ...detail };
    },
    closeLimit() {
      this.limit = null;
    },
    requestHome() {
      this.closePopup();
      markResearchHome();
      this.homeNonce += 1;
    },
    hydrateTheme() {
      const fromDom = document.documentElement.dataset.theme;
      this.theme = fromDom === 'light' || fromDom === 'dark' ? fromDom : readStoredTheme();
      applyTheme(this.theme);
    },
    setTheme(theme) {
      this.theme = applyTheme(theme);
    },
  },
});
