<script setup>
import { computed, ref } from 'vue';
import { useStorage } from '@vueuse/core';
import { Maximize2 } from '@lucide/vue';
import { parseMicroStep } from '../../utils/microStepKit.js';
import AppDialog from '../ui/AppDialog.vue';
import KitList from './KitList.vue';
import KitPage from './KitPage.vue';
import OutputExample from './OutputExample.vue';

const props = defineProps({
  lines: { type: Array, default: () => [] },
  /** localStorage key for ticked rows; UI state only. */
  storageKey: { type: String, default: '' },
  fromAction: { type: Boolean, default: false },
  /** Whole-plan summary. Absent hides the full-page view. */
  brief: { type: Object, default: null },
  planId: { type: String, default: '' },
  ideaId: { type: String, default: '' },
  path: { type: String, default: 'open_source' },
  /** Picture of this step's output. */
  example: { type: Object, default: null },
});

const ticked = useStorage(computed(() => `gw-kit:${props.storageKey || 'none'}`), {});
const fullPage = ref(false);

const rowCount = computed(() => props.lines.map((line, i) => parseMicroStep(line, i)).filter(Boolean).length);
const doneCount = computed(() => {
  const marks = ticked.value || {};
  return props.lines.reduce((sum, line, i) => {
    const item = parseMicroStep(line, i);
    return item && marks[item.id] ? sum + 1 : sum;
  }, 0);
});
</script>

<template>
  <section class="kit" aria-labelledby="kit-h">
    <header class="kit__head">
      <h3 id="kit-h" class="kit__h">Work kit</h3>
      <span class="kit__tools">
        <span class="kit__count">{{ doneCount }} of {{ rowCount }}</span>
        <RouterLink
          v-if="planId"
          class="kit__full"
          :to="{ name: 'action-plan-blueprint', params: { id: planId } }"
        >
          <Maximize2 class="ui-icon" aria-hidden="true" />
          Full Blueprint
        </RouterLink>
        <button
          v-else-if="brief"
          type="button"
          class="kit__full"
          @click="fullPage = true"
        >
          <Maximize2 class="ui-icon" aria-hidden="true" />
          Full page
        </button>
      </span>
    </header>

    <OutputExample v-if="example" :example="example" />
    <KitList :lines="lines" :from-action="fromAction" :storage-key="storageKey" />

    <AppDialog v-if="brief" v-model:open="fullPage" title="Whole plan" hide-title page>
      <KitPage :brief="brief" :plan-id="planId" :idea-id="ideaId" :path="path" @back="fullPage = false" />
    </AppDialog>
  </section>
</template>
