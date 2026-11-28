<script setup>
import { computed } from 'vue';
import { storeToRefs } from 'pinia';
import { useRouter } from 'vue-router';
import AppDialog from '../ui/AppDialog.vue';
import LimitDialogBody from './LimitDialogBody.vue';
import { useUiStore } from '../../stores/ui.store.js';

const ui = useUiStore();
const router = useRouter();
const { limit } = storeToRefs(ui);

const open = computed({
  get: () => Boolean(limit.value),
  set: (next) => {
    if (!next) ui.closeLimit();
  },
});

const TITLES = {
  idea: 'You have used today’s ideas',
  search: 'You have used today’s searches',
  plan: 'You have used today’s plans',
};

const title = computed(() => TITLES[limit.value?.kind] || TITLES.idea);

function go(location) {
  ui.closeLimit();
  router.push(location);
}
</script>

<template>
  <AppDialog v-model:open="open" :title="title">
    <LimitDialogBody v-if="limit" :kind="limit.kind" :message="limit.message || ''" @go="go" @close="ui.closeLimit()" />
  </AppDialog>
</template>
