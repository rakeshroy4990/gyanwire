<script setup>
import { points } from '../../services/concentration/format.js';

defineProps({
  trend: { type: Object, required: true },
  watches: { type: Array, required: true },
  alerts: { type: Boolean, default: false },
});
</script>

<template>
  <section class="conc-section">
    <h3>Over time</h3>
    <p v-if="!trend.previous">This month’s snapshot is saved on this device. A change list appears once a later month is saved.</p>
    <template v-else>
      <p>
        Since {{ trend.previous.month }}, the saved score moved from {{ trend.previous.score ?? '—' }} to {{ trend.current.score ?? '—' }}.
      </p>
      <ul v-if="trend.changes.length" class="conc-bars">
        <li v-for="change in trend.changes" :key="change.sector">
          <span>{{ change.sector }}</span>
          <span />
          <span>{{ points(change.drift) }}</span>
        </li>
      </ul>
      <p v-else>No sector weight moved by 2 percentage points or more.</p>
    </template>
    <div>
      <p class="conc-kicker">Watch items</p>
      <p v-if="!alerts">Alerts are off. Turn them on in settings to list limit breaches here.</p>
      <ul v-else-if="watches.length">
        <li v-for="item in watches" :key="item">{{ item }}</li>
      </ul>
      <p v-else>Nothing on the watch list is breaching.</p>
    </div>
  </section>
</template>
