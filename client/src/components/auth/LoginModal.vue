<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { useAuth } from '../../composables/useAuth.js';
import AuthShell from './AuthShell.vue';
import GoogleButton from './GoogleButton.vue';

const {
  isLoginOpen,
  authStory,
  authIntent,
  identity,
  password,
  emailError,
  authError,
  loginInfoMessage,
  isSubmitting,
  isGoogleSubmitting,
  canSubmitLogin,
  closePopup,
  openRegisterPopup,
  loginWithPassword,
  loginWithGoogle,
} = useAuth();

const emailInput = ref(null);
const showPassword = ref(false);

const collecting = computed(() => authIntent.value === 'collection');
const lede = computed(() => {
  if (collecting.value) return 'Sign in to start a collection. This story stays in the news until you do.';
  if (authStory.value) return 'Sign in and we will turn it into a business idea right away.';
  return 'Sign in to get ideas from today’s news and keep your plans.';
});
const title = computed(() => {
  if (!authStory.value) return 'Welcome back';
  return collecting.value ? 'Keep this story' : 'Turn this story into an idea';
});
const submitLabel = computed(() => {
  if (collecting.value) return 'Sign in and keep it';
  if (authStory.value) return 'Sign in and get the idea';
  return 'Sign in';
});

watch(isLoginOpen, (open) => {
  if (!open) showPassword.value = false;
});

async function focusFirst() {
  await nextTick();
  emailInput.value?.focus();
}
</script>

<template>
  <AuthShell
    :open="isLoginOpen"
    :title="title"
    :lede="lede"
    :story="authStory"
    @close="closePopup()"
    @opened="focusFirst"
  >
    <p v-if="loginInfoMessage" class="auth-modal__info" role="status">{{ loginInfoMessage }}</p>

    <GoogleButton :loading="isGoogleSubmitting" :disabled="isSubmitting || isGoogleSubmitting" @click="loginWithGoogle()" />

    <div class="auth-divider" role="separator"><span>or continue with email</span></div>

    <form class="auth-form" novalidate @submit.prevent="loginWithPassword()">
      <label class="auth-field">
        <span class="auth-field__label">Email</span>
        <input
          id="login-email"
          ref="emailInput"
          v-model="identity"
          name="email"
          type="email"
          inputmode="email"
          autocomplete="username"
          placeholder="you@example.com"
          required
          :aria-invalid="Boolean(emailError)"
          :aria-describedby="emailError ? 'login-email-error' : undefined"
        >
      </label>
      <p v-if="emailError" id="login-email-error" class="auth-form__error">{{ emailError }}</p>

      <label class="auth-field">
        <span class="auth-field__label">Password</span>
        <span class="auth-field__control">
          <input
            id="current-password"
            v-model="password"
            name="password"
            :type="showPassword ? 'text' : 'password'"
            autocomplete="current-password"
            placeholder="Enter your password"
            required
            :aria-invalid="Boolean(authError)"
            :aria-describedby="authError ? 'login-auth-error' : undefined"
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
      <p v-if="authError" id="login-auth-error" class="auth-form__error" role="alert">{{ authError }}</p>

      <button
        type="submit"
        class="btn btn--primary btn--block"
        :class="{ 'is-loading': isSubmitting }"
        :disabled="!canSubmitLogin || isSubmitting || isGoogleSubmitting"
        :aria-busy="isSubmitting"
      >
        <span class="btn__label">{{ submitLabel }}</span>
        <span class="btn__spinner" aria-hidden="true" />
      </button>
    </form>

    <p class="auth-modal__footer">
      New to Gyanwire?
      <button type="button" class="auth-link" @click="openRegisterPopup()">Create a free account</button>
    </p>
  </AuthShell>
</template>
