<script setup>
import { computed } from 'vue';
import { Check, Clock } from '@lucide/vue';
import { useAuth } from '../../composables/useAuth.js';
import { useUsage } from '../../composables/useUsage.js';
import { resetLabel } from '../../utils/usageReset.js';

const props = defineProps({
  kind: { type: String, default: 'idea' },
  message: { type: String, default: '' },
});

const emit = defineEmits(['go', 'close']);

const { isAuthenticated, openRegisterPopup } = useAuth();
const { planName, ideasToday, ideaLimit, searchesToday, searchLimit, usageReady } = useUsage();

const meter = computed(() => {
  if (!usageReady.value) return null;
  if (props.kind === 'search') {
    return { used: searchesToday.value, total: searchLimit.value, noun: 'searches' };
  }
  if (ideaLimit.value == null) return null;
  return { used: ideasToday.value, total: ideaLimit.value, noun: 'ideas' };
});

const pct = computed(() => {
  const m = meter.value;
  if (!m || !m.total) return 100;
  return Math.min(100, Math.round((m.used / m.total) * 100));
});

const reset = resetLabel();
const isPro = computed(() => /pro/i.test(planName.value || ''));

function createAccount() {
  emit('close');
  openRegisterPopup();
}
</script>

<template>
  <div class="limit-body">
    <p class="ui-dialog__desc">
      {{ message || (isPro
        ? `You have reached your ${planName} plan’s daily limit.`
        : 'Free accounts get a few each day so every idea stays sharp.') }}
    </p>

    <div v-if="meter" class="limit-meter" role="img" :aria-label="`${meter.used} of ${meter.total} ${meter.noun} used today`">
      <div class="limit-meter__row">
        <span>{{ meter.used }} of {{ meter.total }} {{ meter.noun }} used today</span>
        <span class="limit-meter__plan">{{ planName }}</span>
      </div>
      <div class="limit-meter__track"><span class="limit-meter__fill" :style="{ width: `${pct}%` }" /></div>
    </div>

    <p class="limit-reset"><Clock class="ui-icon" aria-hidden="true" /> {{ reset }}</p>

    <ul v-if="!isPro" class="limit-perks">
      <li><Check class="ui-icon" aria-hidden="true" /> 30 ideas a day on Pro</li>
      <li><Check class="ui-icon" aria-hidden="true" /> Weekly plans you can follow step by step</li>
      <li><Check class="ui-icon" aria-hidden="true" /> ₹999 a month, cancel any time</li>
    </ul>

    <div class="limit-actions">
      <button v-if="!isAuthenticated" type="button" class="btn btn--primary" @click="createAccount">Create a free account</button>
      <button v-else-if="!isPro" type="button" class="btn btn--primary" @click="emit('go', { name: 'pricing' })">See Pro</button>
      <button v-if="isAuthenticated" type="button" class="btn btn--ghost" @click="emit('go', { name: 'my-ideas' })">Open my ideas</button>
      <button type="button" class="btn btn--ghost" @click="emit('close')">Not now</button>
    </div>
  </div>
</template>
