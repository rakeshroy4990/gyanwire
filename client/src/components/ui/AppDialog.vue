<script setup>
import { DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle, VisuallyHidden } from 'reka-ui';
import { X } from '@lucide/vue';

defineProps({
  title: { type: String, required: true },
  description: { type: String, default: '' },
  hideTitle: { type: Boolean, default: false },
  wide: { type: Boolean, default: false },
  /** Covers the viewport. Page content inside still uses the page width. */
  page: { type: Boolean, default: false },
});

const open = defineModel('open', { type: Boolean, default: false });
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="ui-overlay" />
      <DialogContent class="ui-dialog" :class="{ 'ui-dialog--wide': wide, 'ui-dialog--page': page }" v-bind="description ? {} : { 'aria-describedby': undefined }">
        <VisuallyHidden v-if="hideTitle" as-child>
          <DialogTitle>{{ title }}</DialogTitle>
        </VisuallyHidden>
        <DialogTitle v-else class="ui-dialog__title">{{ title }}</DialogTitle>
        <DialogDescription v-if="description" class="ui-dialog__desc">{{ description }}</DialogDescription>
        <slot />
        <DialogClose class="ui-close" aria-label="Close">
          <X class="ui-icon" aria-hidden="true" />
        </DialogClose>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
