<script setup>
import { DEMO_BUDGETS, DEMO_FORMATS } from '../../utils/publishableDemo.js';

defineProps({
  format: { type: String, default: 'short_vertical' },
  budgetMinutes: { type: Number, default: 240 },
  submitting: { type: Boolean, default: false },
  error: { type: String, default: '' },
});

const emit = defineEmits(['update:format', 'update:budgetMinutes', 'build']);
</script>

<template>
  <section class="publish-demo" aria-label="Plan setup">
    <fieldset class="publish-demo__group">
      <legend>Format</legend>
      <div class="publish-demo__options" role="radiogroup">
        <label v-for="opt in DEMO_FORMATS" :key="opt.id" class="publish-demo__option">
          <input
            type="radio"
            name="plan-format"
            :value="opt.id"
            :checked="format === opt.id"
            @change="emit('update:format', opt.id)"
          />
          {{ opt.label }}
        </label>
      </div>
    </fieldset>

    <fieldset class="publish-demo__group">
      <legend>Time</legend>
      <div class="publish-demo__options">
        <label v-for="opt in DEMO_BUDGETS" :key="opt.value" class="publish-demo__option">
          <input
            type="radio"
            name="plan-budget"
            :value="opt.value"
            :checked="budgetMinutes === opt.value"
            @change="emit('update:budgetMinutes', Number(opt.value))"
          />
          {{ opt.label }}
        </label>
      </div>
    </fieldset>

    <p v-if="error" class="form-error" role="alert">{{ error }}</p>
    <button
      type="button"
      class="btn btn--primary"
      :disabled="submitting"
      @click="emit('build')"
    >
      {{ submitting ? 'Building…' : 'Build plan' }}
    </button>
  </section>
</template>
