<script setup>
import { DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle, VisuallyHidden } from 'reka-ui';
import { X } from '@lucide/vue';

defineProps({
  title: { type: String, required: true },
  description: { type: String, default: '' },
  wide: { type: Boolean, default: false },
});

const open = defineModel('open', { type: Boolean, default: false });
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="ui-overlay" />
      <DialogContent class="ui-drawer" :class="{ 'ui-drawer--wide': wide }">
        <span class="ui-drawer__handle" aria-hidden="true" />
        <header class="ui-drawer__head">
          <DialogTitle class="ui-drawer__title">{{ title }}</DialogTitle>
          <slot name="head" />
        </header>
        <VisuallyHidden v-if="description">
          <DialogDescription>{{ description }}</DialogDescription>
        </VisuallyHidden>
        <div class="ui-drawer__body">
          <slot />
        </div>
        <DialogClose class="ui-close" aria-label="Close">
          <X class="ui-icon" aria-hidden="true" />
        </DialogClose>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
