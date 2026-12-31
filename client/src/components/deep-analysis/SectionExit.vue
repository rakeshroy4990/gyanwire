<script setup>
import { ArrowUp, X } from '@lucide/vue';
defineProps({ title: String, label: { type: String, default: 'Close section' }, back: Boolean, sticky: { type: Boolean, default: true } });
defineEmits(['close']);
</script>
<template>
  <div class="section-exit" :class="{'section-exit--static':!sticky}">
    <span>{{ title }}</span>
    <button type="button" @click="$emit('close',$event)">
      <ArrowUp v-if="back" :size="16" aria-hidden="true"/><X v-else :size="16" aria-hidden="true"/>{{ label }}
    </button>
  </div>
</template>
<style scoped>
.section-exit{position:sticky;bottom:env(safe-area-inset-bottom,0px);z-index:3;display:flex;align-items:center;justify-content:flex-end;gap:12px;width:max-content;max-width:100%;margin:12px 0 0 auto;padding:0;min-width:0;color:var(--ink,currentColor)}
.section-exit--static{position:static;box-shadow:none}
.section-exit span{font-size:12px;font-weight:600;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--muted,#666)}
.section-exit button{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:40px;padding:7px 12px;border:1px solid var(--line,#aaa);border-radius:999px;background:var(--canvas-lift,#f4f4f4);color:var(--ink,currentColor);font:inherit;font-size:13px;font-weight:650;cursor:pointer;flex:none;text-decoration:none}
.section-exit button:hover{border-color:var(--accent,currentColor)}
.section-exit button:focus-visible{outline:2px solid var(--accent,currentColor);outline-offset:2px}
</style>
