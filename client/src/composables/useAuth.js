import { storeToRefs } from 'pinia';
import { useAuthSessionStore } from '../stores/authSession.store.js';
import { useAuthFormStore } from '../stores/authForm.store.js';
import { useUiStore } from '../stores/ui.store.js';
import {
  loginWithGoogle,
  loginWithPassword,
  logoutUser,
  openLoginPopup,
  openRegisterPopup,
  registerAccount,
  setAccountPassword,
} from '../services/auth.service.js';

/**
 * Single auth surface for components — composable over Pinia + services.
 */
export function useAuth() {
  const authSession = useAuthSessionStore();
  const authForm = useAuthFormStore();
  const ui = useUiStore();

  const {
    userId,
    userDisplayName,
    fullName,
    email,
    firstName,
    lastName,
    role,
    profilePic,
    isAuthenticated,
    shortName,
    greetingName,
    loginDisplayName,
    hasPassword,
  } = storeToRefs(authSession);

  const {
    identity,
    password,
    emailError,
    authError,
    loginInfoMessage,
    registerFirstName,
    registerLastName,
    registerEmail,
    registerPassword,
    registerError,
    isSubmitting,
    isGoogleSubmitting,
    canSubmitLogin,
  } = storeToRefs(authForm);

  const { isLoginOpen, isRegisterOpen, isAnyPopupOpen, authStory, authIntent } = storeToRefs(ui);

  return {
    // session
    userId,
    userDisplayName,
    fullName,
    email,
    firstName,
    lastName,
    role,
    profilePic,
    isAuthenticated,
    shortName,
    greetingName,
    loginDisplayName,
    hasPassword,

    // form
    identity,
    password,
    emailError,
    authError,
    loginInfoMessage,
    registerFirstName,
    registerLastName,
    registerEmail,
    registerPassword,
    registerError,
    isSubmitting,
    isGoogleSubmitting,
    canSubmitLogin,

    // popups
    isLoginOpen,
    isRegisterOpen,
    isAnyPopupOpen,
    authStory,
    authIntent,
    openLoginPopup,
    openRegisterPopup,
    closePopup: () => ui.closePopup(),

    // actions
    setIdentity: (value) => authForm.setIdentity(value),
    setPassword: (value) => authForm.setPassword(value),
    loginWithPassword,
    loginWithGoogle,
    registerAccount,
    setAccountPassword,
    logoutUser,
  };
}
