<script setup>
import { reactive } from 'vue';
import AppDialog from '../ui/AppDialog.vue';

defineProps({
  saving: { type: Boolean, default: false },
  error: { type: String, default: '' },
});

const emit = defineEmits(['submit']);
const open = defineModel('open', { type: Boolean, default: false });

const GOALS = [
  { value: 'first_income', label: 'First income' },
  { value: 'side_income', label: 'Side income' },
  { value: 'start_business', label: 'Start a business' },
  { value: 'switch_job', label: 'Switch job' },
  { value: 'learn', label: 'Learn' },
];
const HOURS = [5, 10, 20, 40];
const form = reactive({ goal90d: 'side_income', hoursPerWeek: 10 });
</script>

<template>
  <AppDialog
    v-model:open="open"
    title="Fit these ideas to you"
    description="We rescore this story with your goal and time. Uses one idea from today’s count."
  >
    <form class="onboard" @submit.prevent="emit('submit', { ...form })">
      <fieldset class="onboard__q">
        <legend class="industry-label">What do you want in 90 days?</legend>
        <div class="topics">
          <button
            v-for="goal in GOALS"
            :key="goal.value"
            type="button"
            class="category"
            :class="{ 'is-active': form.goal90d === goal.value }"
            :aria-pressed="form.goal90d === goal.value"
            @click="form.goal90d = goal.value"
          >{{ goal.label }}</button>
        </div>
      </fieldset>
      <fieldset class="onboard__q">
        <legend class="industry-label">Hours you can give each week</legend>
        <div class="topics">
          <button
            v-for="hours in HOURS"
            :key="hours"
            type="button"
            class="category"
            :class="{ 'is-active': form.hoursPerWeek === hours }"
            :aria-pressed="form.hoursPerWeek === hours"
            @click="form.hoursPerWeek = hours"
          >{{ hours === 40 ? '40+' : hours }} h</button>
        </div>
      </fieldset>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <div class="onboard__actions">
        <button type="button" class="btn btn--ghost" @click="open = false">Cancel</button>
        <button type="submit" class="btn btn--primary" :disabled="saving">{{ saving ? 'Rescoring…' : 'Rescore ideas' }}</button>
      </div>
    </form>
  </AppDialog>
</template>
