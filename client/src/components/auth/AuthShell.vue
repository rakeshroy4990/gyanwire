<script setup>
import { DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';
import { Newspaper, X } from '@lucide/vue';

defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, required: true },
  lede: { type: String, default: '' },
  story: { type: String, default: '' },
});

const emit = defineEmits(['close', 'opened']);

function onOpenChange(next) {
  if (!next) emit('close');
}
</script>

<template>
  <DialogRoot :open="open" @update:open="onOpenChange">
    <DialogPortal>
      <div v-if="open" class="auth-modal">
        <DialogOverlay class="auth-modal__backdrop" />
        <DialogContent class="auth-modal__panel" @open-auto-focus.prevent="emit('opened')">
          <DialogClose class="auth-modal__close" aria-label="Close">
            <X class="ui-icon" aria-hidden="true" />
          </DialogClose>

          <div v-if="story" class="auth-story">
            <Newspaper class="ui-icon" aria-hidden="true" />
            <div class="auth-story__body">
              <span class="auth-story__label">Your story</span>
              <span class="auth-story__title">{{ story }}</span>
            </div>
          </div>
          <div v-else class="auth-modal__brand" aria-hidden="true">
            <span class="auth-modal__mark" />
          </div>

          <header class="auth-modal__intro">
            <DialogTitle as="h2">{{ title }}</DialogTitle>
            <DialogDescription class="auth-modal__lede">{{ lede }}</DialogDescription>
          </header>

          <slot />
        </DialogContent>
      </div>
    </DialogPortal>
  </DialogRoot>
</template>
