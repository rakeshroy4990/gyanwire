<script setup>
import { computed, ref } from 'vue';
import { Check, Copy, Download, Layout } from '@lucide/vue';
import { buildLandingHtml, downloadLandingHtml } from '../../utils/starterKitExport.js';

const props = defineProps({
  landingSpec: { type: Object, required: true },
  summary: { type: Object, default: () => ({}) },
  plan: { type: Object, default: () => ({}) },
});

const copied = ref(false);
const html = computed(() => buildLandingHtml(props.landingSpec, props.summary));

async function copyHtml() {
  if (!navigator.clipboard) return;
  try {
    await navigator.clipboard.writeText(html.value);
    copied.value = true;
    setTimeout(() => { copied.value = false; }, 1800);
  } catch {
    // ignore
  }
}

function download() {
  downloadLandingHtml({ ...props.plan, landingSpec: props.landingSpec, summary: props.summary });
}
</script>

<template>
  <section class="artifact-card artifact-card--landing" aria-label="Live landing page starter">
    <header class="artifact-card__head">
      <span class="artifact-card__kicker"><Layout class="ui-icon" aria-hidden="true" /> Landing Page Starter (landing.html)</span>
      <span class="artifact-card__actions">
        <button type="button" class="btn btn--ghost" @click="copyHtml">
          <component :is="copied ? Check : Copy" class="ui-icon" aria-hidden="true" />
          {{ copied ? 'Copied' : 'Copy HTML' }}
        </button>
        <button type="button" class="btn btn--primary" @click="download">
          <Download class="ui-icon" aria-hidden="true" />
          Download
        </button>
      </span>
    </header>
    <div class="landing-preview__frame">
      <iframe
        title="Landing page starter preview"
        sandbox=""
        :srcdoc="html"
        class="landing-preview__iframe"
      />
    </div>
  </section>
</template>
