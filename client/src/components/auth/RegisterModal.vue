<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { useAuth } from '../../composables/useAuth.js';
import { useAuthFormStore } from '../../stores/authForm.store.js';
import AuthShell from './AuthShell.vue';
import GoogleButton from './GoogleButton.vue';

const {
  isRegisterOpen,
  authStory,
  authIntent,
  registerError,
  isSubmitting,
  isGoogleSubmitting,
  closePopup,
  openLoginPopup,
  registerAccount,
  loginWithGoogle,
} = useAuth();

const authForm = useAuthFormStore();
const firstNameInput = ref(null);
const showPassword = ref(false);

const collecting = computed(() => authIntent.value === 'collection');
const lede = computed(() => {
  if (collecting.value) return 'Create a free account to keep this story as a collection.';
  if (authStory.value) return 'Free account, 3 ideas a day. Your idea starts the moment you sign up.';
  return 'Free account, 3 ideas a day from today’s news. Saved ideas and plans stay with you.';
});
const title = computed(() => {
  if (!authStory.value) return 'Create your free account';
  return collecting.value ? 'Keep this story' : 'Turn this story into an idea';
});
const submitLabel = computed(() => {
  if (collecting.value) return 'Create account and keep it';
  if (authStory.value) return 'Create account and get the idea';
  return 'Create account';
});

watch(isRegisterOpen, (open) => {
  if (!open) showPassword.value = false;
});

async function focusFirst() {
  await nextTick();
  firstNameInput.value?.focus();
}
</script>

<template>
  <AuthShell
    :open="isRegisterOpen"
    :title="title"
    :lede="lede"
    :story="authStory"
    @close="closePopup()"
    @opened="focusFirst"
  >
    <GoogleButton :loading="isGoogleSubmitting" :disabled="isSubmitting || isGoogleSubmitting" @click="loginWithGoogle()" />

    <div class="auth-divider" role="separator"><span>or register with email</span></div>

    <form class="auth-form" novalidate @submit.prevent="registerAccount()">
      <div class="auth-field-row">
        <label class="auth-field">
          <span class="auth-field__label">First name</span>
          <input
            ref="firstNameInput"
            v-model="authForm.registerFirstName"
            type="text"
            autocomplete="given-name"
            placeholder="First name"
          >
        </label>
        <label class="auth-field">
          <span class="auth-field__label">Last name</span>
          <input
            v-model="authForm.registerLastName"
            type="text"
            autocomplete="family-name"
            placeholder="Last name"
          >
        </label>
      </div>

      <label class="auth-field">
        <span class="auth-field__label">Email</span>
        <input
          id="register-email"
          v-model="authForm.registerEmail"
          name="email"
          type="email"
          inputmode="email"
          autocomplete="email"
          placeholder="you@example.com"
          required
        >
      </label>

      <label class="auth-field">
        <span class="auth-field__label">Password</span>
        <span class="auth-field__control">
          <input
            id="new-password"
            v-model="authForm.registerPassword"
            name="password"
            :type="showPassword ? 'text' : 'password'"
            autocomplete="new-password"
            placeholder="At least 8 characters"
            required
            minlength="8"
            aria-describedby="register-password-hint"
          >
          <button
            type="button"
            class="auth-field__reveal"
            :aria-pressed="showPassword"
            :aria-label="showPassword ? 'Hide password' : 'Show password'"
            @click="showPassword = !showPassword"
          >
            {{ showPassword ? 'Hide' : 'Show' }}
          </button>
        </span>
      </label>
      <p id="register-password-hint" class="auth-field__hint">Use 8+ characters with a letter and a number.</p>
      <p v-if="registerError" class="auth-form__error" role="alert">{{ registerError }}</p>

      <button
        type="submit"
        class="btn btn--primary btn--block"
        :class="{ 'is-loading': isSubmitting }"
        :disabled="isSubmitting || isGoogleSubmitting"
        :aria-busy="isSubmitting"
      >
        <span class="btn__label">{{ submitLabel }}</span>
        <span class="btn__spinner" aria-hidden="true" />
      </button>
    </form>

    <p class="auth-modal__footer">
      Already have an account?
      <button type="button" class="auth-link" @click="openLoginPopup()">Sign in</button>
    </p>
  </AuthShell>
</template>
