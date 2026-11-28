<script setup>
import { computed } from 'vue';
import { Toaster } from 'vue-sonner';
import { useUiStore } from '../../stores/ui.store.js';

const ui = useUiStore();
const theme = computed(() => (ui.theme === 'light' ? 'light' : 'dark'));
</script>

<template>
  <Toaster :theme="theme" position="bottom-center" :duration="4500" close-button />
</template>
