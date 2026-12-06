<script setup>
import { CircleCheck, TriangleAlert } from '@lucide/vue';

defineProps({
  good: { type: Array, default: () => [] },
  bad: { type: Array, default: () => [] },
});

defineEmits(['open']);
</script>

<template>
  <div v-if="good.length || bad.length" class="portfolio-split">
    <section v-if="good.length" class="portfolio-split__good" aria-label="Working">
      <h3>Working</h3>
      <ul>
        <li v-for="item in good" :key="item.id">
          <button type="button" @click="$emit('open', item)">
            <CircleCheck class="ui-icon" :size="18" aria-hidden="true" />
            <span>{{ item.text }}</span>
          </button>
        </li>
      </ul>
    </section>
    <section v-if="bad.length" class="portfolio-split__bad" aria-label="Needs attention">
      <h3>Needs attention</h3>
      <ul>
        <li v-for="item in bad" :key="item.id">
          <button type="button" :class="{ 'is-high': item.severity === 'high' }" @click="$emit('open', item)">
            <TriangleAlert class="ui-icon" :size="18" aria-hidden="true" />
            <span>
              <strong v-if="item.severity === 'high'">High impact. </strong>{{ item.text }}
            </span>
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>
