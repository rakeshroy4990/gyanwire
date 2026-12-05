<script setup>
import { computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppHeader from './components/layout/AppHeader.vue';
import LoginModal from './components/auth/LoginModal.vue';
import RegisterModal from './components/auth/RegisterModal.vue';
import AppToast from './components/ui/AppToast.vue';
import LimitDialog from './components/usage/LimitDialog.vue';
import OnboardingModal from './components/profile/OnboardingModal.vue';
import { useAuth } from './composables/useAuth.js';
import { clearLoginContinue, hasLoginContinue, reloadMcpPageAfterLogin, resumeLoginContinue } from './services/loginContinue.js';

const route = useRoute();
const router = useRouter();
const showFooter = computed(() => route.meta.bare !== true);
const {
  isAnyPopupOpen,
  isLoginOpen,
  isRegisterOpen,
  isAuthenticated,
} = useAuth();

watch(isAnyPopupOpen, (open) => {
  document.body.classList.toggle('auth-modal-open', open);
}, { immediate: true });

watch(isAuthenticated, async (signedIn, wasSignedIn) => {
  if (!signedIn || wasSignedIn) return;
  if (reloadMcpPageAfterLogin(signedIn, wasSignedIn)) return;
  if (hasLoginContinue()) {
    await resumeLoginContinue(router);
  } else if (route.name === 'home') {
    await router.replace({ name: 'research' });
  }
});

watch([isLoginOpen, isRegisterOpen], () => {
  if (!isLoginOpen.value && !isRegisterOpen.value && !isAuthenticated.value) {
    clearLoginContinue();
  }
});

</script>

<template>
  <div class="app-shell">
    <AppHeader />
    <div class="app-shell__body">
      <RouterView v-slot="{ Component }">
        <KeepAlive include="ResearchPage">
          <component :is="Component" />
        </KeepAlive>
      </RouterView>
    </div>
    <footer v-if="showFooter" class="site-footer">
      <RouterLink to="/terms">Terms</RouterLink>
      <RouterLink to="/privacy">Privacy</RouterLink>
      <RouterLink to="/refund">Refunds</RouterLink>
      <RouterLink to="/contact">Contact</RouterLink>
    </footer>
  </div>
  <LoginModal />
  <RegisterModal />
  <LimitDialog />
  <OnboardingModal />
  <AppToast />
</template>
