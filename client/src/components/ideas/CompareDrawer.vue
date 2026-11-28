<script setup>
import { computed } from 'vue';
import AppDrawer from '../ui/AppDrawer.vue';
import { compareRows } from '../../utils/ideaView.js';
import { ideaKey } from '../../services/ideaCards.js';

const props = defineProps({
  ideas: { type: Array, default: () => [] },
});

const emit = defineEmits(['use', 'remove']);
const open = defineModel('open', { type: Boolean, default: false });

const rows = computed(() => compareRows(props.ideas));
</script>

<template>
  <AppDrawer v-model:open="open" title="Compare ideas" :description="`${ideas.length} side by side`" wide>
    <div class="compare" :style="{ '--cols': ideas.length }">
      <table class="compare__table">
        <thead>
          <tr>
            <th scope="col"><span class="sr-only">Detail</span></th>
            <th v-for="idea in ideas" :key="ideaKey(idea)" scope="col" class="compare__idea">
              <span class="compare__title">{{ idea.title }}</span>
              <button type="button" class="result__textbtn" @click="emit('remove', idea)">Remove</button>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.key">
            <th scope="row">{{ row.label }}</th>
            <td v-for="(value, i) in row.values" :key="i">
              <span v-if="row.bar" class="studio-bar__track" role="img" :aria-label="value ? `${value} of 5` : 'Not scored'">
                <span v-for="n in 5" :key="n" class="studio-bar__seg" :class="{ 'is-on': n <= value }" />
              </span>
              <template v-else>{{ value || '—' }}</template>
            </td>
          </tr>
          <tr>
            <th scope="row"><span class="sr-only">Action</span></th>
            <td v-for="idea in ideas" :key="ideaKey(idea)">
              <button type="button" class="btn btn--primary" @click="emit('use', idea)">Use this idea</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </AppDrawer>
</template>
