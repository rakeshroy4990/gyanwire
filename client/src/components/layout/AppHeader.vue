<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { useAuth } from '../../composables/useAuth.js';
import { useBilling } from '../../composables/useBilling.js';
import { usePageNav } from '../../composables/usePageNav.js';
import { setLoginContinue } from '../../services/loginContinue.js';
import ThemeSwitch from './ThemeSwitch.vue';

const {
  isAuthenticated,
  shortName,
  email,
  role,
  profilePic,
  openLoginPopup,
  logoutUser,
} = useAuth();

const route = useRoute();
const { cancel, loadStatus, status, isBusy, error } = useBilling();
const menuOpen = ref(false);
const headerEl = ref(null);
const accountMenuEl = ref(null);
const mcpActive = computed(() => {
  const name = String(route.name || '');
  return name === 'mcp-servers' || name.startsWith('tickertape') || name.startsWith('kite');
});
const { homeTo, goHome: leaveForHome } = usePageNav();
let headerObserver;

function closeMenuOnOutside(event) {
  if (menuOpen.value && !accountMenuEl.value?.contains(event.target)) {
    menuOpen.value = false;
  }
}

function closeMenuOnEscape(event) {
  if (event.key !== 'Escape') return;
  menuOpen.value = false;
}

function syncHeaderBlock() {
  const el = headerEl.value;
  if (!el) return;
  const block = Math.ceil(el.getBoundingClientRect().height);
  const root = document.documentElement;
  root.style.setProperty('--header-block', `${block}px`);
  root.style.setProperty('--header-offset', `${block + 4}px`);
}

onMounted(() => {
  syncHeaderBlock();
  document.addEventListener('pointerdown', closeMenuOnOutside);
  document.addEventListener('keydown', closeMenuOnEscape);
  if (typeof ResizeObserver === 'undefined' || !headerEl.value) return;
  headerObserver = new ResizeObserver(syncHeaderBlock);
  headerObserver.observe(headerEl.value);
});

onUnmounted(() => {
  document.removeEventListener('pointerdown', closeMenuOnOutside);
  document.removeEventListener('keydown', closeMenuOnEscape);
  headerObserver?.disconnect();
  headerObserver = null;
});

async function goHome() {
  menuOpen.value = false;
  await leaveForHome();
}

function onSignIn() {
  if (route.name === 'home') setLoginContinue({ name: 'research' });
  openLoginPopup();
}

async function toggleMenu() {
  menuOpen.value = !menuOpen.value;
  if (menuOpen.value) {
    try {
      await loadStatus();
    } catch {
      // ignore
    }
  }
}

async function onCancel() {
  await cancel();
  menuOpen.value = false;
}
</script>

<template>
  <header ref="headerEl" class="site-header">
    <div class="site-header__inner">
      <div class="site-header__leading">
        <RouterLink
          class="brand"
          :to="{ name: 'research' }"
          aria-label="Gyanwire home"
          @click.prevent="goHome"
        >
          <span class="brand__mark" aria-hidden="true" />
          <span class="brand__text">
            <span class="brand__name">Gyanwire</span>
            <span class="brand__tag">News to ideas</span>
          </span>
        </RouterLink>

        <span class="site-header__rule" aria-hidden="true" />
      </div>

      <nav class="site-header__nav" aria-label="Primary">
        <RouterLink class="site-header__nav-link" :to="homeTo" @click.prevent="goHome">Home</RouterLink>
        <a v-if="route.name === 'home'" class="site-header__nav-link" href="#how">How it works</a>
        <RouterLink class="site-header__nav-link" :to="{ name: 'research' }">News</RouterLink>
        <RouterLink v-if="isAuthenticated" class="site-header__nav-link" :to="{ name: 'my-ideas' }">My ideas</RouterLink>
        <RouterLink class="site-header__nav-link" to="/pricing">Pricing</RouterLink>
        <RouterLink
          class="site-header__nav-link"
          :class="{ 'is-active': mcpActive }"
          :aria-current="mcpActive ? 'page' : undefined"
          :to="{ name: 'mcp-servers' }"
        >
          MCP Server
        </RouterLink>
      </nav>

      <div class="site-header__actions">
        <ThemeSwitch />
        <button
          v-if="!isAuthenticated"
          type="button"
          class="btn btn--ghost auth-chrome__signin"
          @click="onSignIn"
        >
          Sign in
        </button>

        <div v-else class="auth-chrome__user">
          <img
            v-if="profilePic"
            class="auth-chrome__avatar"
            :src="profilePic"
            alt=""
            referrerpolicy="no-referrer"
          >
          <div class="auth-chrome__meta">
            <span class="auth-chrome__name" :title="email">{{ shortName }}</span>
            <span v-if="role" class="auth-chrome__role">{{ role }}</span>
          </div>

          <div ref="accountMenuEl" class="account-menu">
            <button
              type="button"
              class="btn btn--ghost"
              :aria-expanded="menuOpen"
              aria-haspopup="menu"
              @click="toggleMenu"
            >
              Account
            </button>
            <div v-if="menuOpen" class="account-menu__panel">
              <p v-if="status" class="account-menu__line">
                Plan: {{ status.planName }}
                <span v-if="status.cancelAtPeriodEnd"> (cancels at period end)</span>
              </p>
              <p v-if="error" class="form-error">{{ error }}</p>
              <RouterLink class="account-menu__link account-menu__link--narrow" to="/pricing" @click="menuOpen = false">
                <span class="account-menu__title">Pricing</span>
                <span class="account-menu__hint">Free and Pro plans</span>
              </RouterLink>
              <RouterLink class="account-menu__link" to="/profile" @click="menuOpen = false">
                <span class="account-menu__title">Profile</span>
                <span class="account-menu__hint">Persona, goals, and referral</span>
              </RouterLink>
              <RouterLink class="account-menu__link" to="/projects" @click="menuOpen = false">
                <span class="account-menu__title">Projects</span>
                <span class="account-menu__hint">Saved research and exports</span>
              </RouterLink>
              <RouterLink class="account-menu__link" to="/pricing" @click="menuOpen = false">
                <span class="account-menu__title">Manage subscription</span>
              </RouterLink>
              <button
                v-if="status?.providerSubscriptionId && status.planId !== 'free' && !status.cancelAtPeriodEnd"
                type="button"
                class="account-menu__link"
                :disabled="isBusy"
                @click="onCancel"
              >
                Cancel at period end
              </button>
              <button type="button" class="account-menu__link" @click="logoutUser(); menuOpen = false">
                Sign out
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </header>
</template>
