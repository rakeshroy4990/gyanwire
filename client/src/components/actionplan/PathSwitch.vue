<script setup>
import { RadioGroupItem, RadioGroupRoot } from 'reka-ui';

defineProps({
  modelValue: { type: String, default: 'open_source' },
  /** Minutes per path, shown under each label when known. */
  minutes: { type: Object, default: () => ({}) },
});

const emit = defineEmits(['update:modelValue']);

const options = [
  { id: 'open_source', label: 'Open source' },
  { id: 'free', label: 'Free tools' },
  { id: 'paid', label: 'Paid' },
];
</script>

<template>
  <RadioGroupRoot
    class="path-switch"
    orientation="horizontal"
    aria-label="Tool path"
    :model-value="modelValue === 'mix' ? 'open_source' : modelValue"
    @update:model-value="(v) => emit('update:modelValue', v)"
  >
    <RadioGroupItem
      v-for="opt in options"
      :key="opt.id"
      :value="opt.id"
      class="path-switch__btn"
      :class="{ 'is-active': modelValue === opt.id }"
    >
      <span>{{ opt.label }}</span>
      <small v-if="minutes[opt.id]" class="path-switch__min">{{ minutes[opt.id] }}</small>
    </RadioGroupItem>
  </RadioGroupRoot>
</template>
