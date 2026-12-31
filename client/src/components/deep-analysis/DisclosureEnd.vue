<script setup>
import { ChevronUp } from '@lucide/vue';
function collapse(event) {
  const details = event.currentTarget.closest('details');
  const summary = details?.querySelector(':scope > summary');
  if (!details || !summary) return;
  details.open = false;
  summary.focus({preventScroll:true});
  summary.scrollIntoView({block:'start'});
}
</script>
<template>
  <button type="button" class="disclosure-end" @click="collapse"><ChevronUp :size="16" aria-hidden="true"/> Collapse details</button>
</template>
<style scoped>
.disclosure-end{display:flex;align-items:center;justify-content:center;gap:5px;margin:10px 0 0 auto;padding:7px 12px;min-height:40px;border:1px solid var(--line,#aaa);border-radius:8px;background:var(--surface,#fff);color:var(--ink,currentColor);font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.disclosure-end:focus-visible{outline:2px solid var(--accent,currentColor);outline-offset:2px}
</style>
