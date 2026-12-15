<script setup>
import { nextTick, onMounted, ref, watch } from 'vue';

const props = defineProps({
  code: { type: String, required: true },
  title: { type: String, default: 'Diagram' },
});

const svg = ref('');
const failed = ref(false);
let mermaidApi = null;
let renderSeq = 0;

async function loadMermaid() {
  if (mermaidApi) return mermaidApi;
  const mod = await import('mermaid');
  mermaidApi = mod.default;
  mermaidApi.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'neutral',
    flowchart: { curve: 'basis', htmlLabels: false },
  });
  return mermaidApi;
}

async function renderDiagram() {
  const src = String(props.code || '').trim();
  if (!src) {
    svg.value = '';
    return;
  }
  try {
    const mermaid = await loadMermaid();
    renderSeq += 1;
    const id = `gw-mmd-${Date.now()}-${renderSeq}`;
    const result = await mermaid.render(id, src);
    svg.value = result?.svg || '';
    failed.value = !svg.value;
  } catch {
    failed.value = true;
    svg.value = '';
  }
}

onMounted(() => nextTick(renderDiagram));
watch(() => props.code, () => nextTick(renderDiagram));
</script>

<template>
  <figure class="blueprint-diagram" :aria-label="title">
    <div v-if="svg" class="blueprint-diagram__svg" v-html="svg" />
    <pre v-else-if="failed" class="blueprint-diagram__fallback">{{ code }}</pre>
    <p v-else class="blueprint-diagram__loading">Rendering diagram…</p>
  </figure>
</template>
