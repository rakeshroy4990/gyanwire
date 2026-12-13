<script setup>
import { onMounted } from 'vue';
import { ExternalLink, ShieldCheck } from '@lucide/vue';
import { usePageNav } from '../composables/usePageNav.js';
import { useLayer1Mcp } from '../composables/useLayer1Mcp.js';
import { mcpSegments } from '../utils/mcpCatalog.js';
import { safeHttpUrl } from '../utils/safeUrl.js';

const { goPrevious } = usePageNav();
const { servers: layer1Servers, loading: layer1Loading, load: loadLayer1 } = useLayer1Mcp();

onMounted(() => loadLayer1());

function modeLabel(mode) {
  switch (mode) {
    case 'mcp_connected': return 'MCP Connected';
    case 'mcp_offline_fallback': return 'Fallback Active';
    case 'builtin_api': return 'Built-in Public API';
    case 'builtin_client': return 'Built-in Client';
    case 'optional_sidecar': return 'Optional Docker Sidecar';
    default: return 'Ready';
  }
}

/**
 * Prefer stable API whyKind. Never map mcp_connected → "Why connect" (brokers only).
 * Legacy: optional_sidecar mode still reads as enable if whyKind is missing.
 */
function whyKindOf(engine) {
  const kind = String(engine?.whyKind || '').trim();
  if (kind === 'enable' || kind === 'connect' || kind === 'matters') return kind;
  if (engine?.mode === 'optional_sidecar') return 'enable';
  return 'matters';
}

function whyLabel(kind) {
  switch (kind) {
    case 'enable': return 'Why enable';
    case 'connect': return 'Why connect';
    default: return 'Why it matters';
  }
}

function hasText(value) {
  return String(value || '').trim().length > 0;
}
</script>

<template>
  <main class="account-page">
    <button type="button" class="page-back" @click="goPrevious">← Back</button>
    <header class="account-page__hero">
      <p class="account-page__kicker">Connections</p>
      <h1>MCP servers &amp; commercial-safe intelligence</h1>
      <p>
        Connect a broker for share-market work, or inspect Layer 1 engines that ground ideas, plans, and blueprint exports.
        Each card says why it exists and what you gain inside Gyanwire.
      </p>
    </header>

    <div class="mcp-catalog">
      <section
        v-for="segment in mcpSegments"
        :key="segment.id"
        class="mcp-segment"
        :aria-labelledby="`mcp-segment-${segment.id}`"
      >
        <h2 :id="`mcp-segment-${segment.id}`">{{ segment.title }}</h2>
        <p v-if="segment.blurb" class="mcp-segment__blurb">{{ segment.blurb }}</p>
        <ul class="mcp-servers mcp-servers--detail">
          <li v-for="server in segment.servers" :key="server.id">
            <RouterLink class="mcp-server mcp-server--detail" :to="{ name: server.route }">
              <span class="mcp-server__title">{{ server.title }}</span>
              <span v-if="hasText(server.hint)" class="mcp-server__hint">{{ server.hint }}</span>
              <dl v-if="hasText(server.why) || hasText(server.gains)" class="mcp-value">
                <div v-if="hasText(server.why)" class="mcp-value__row">
                  <dt>Why connect</dt>
                  <dd>{{ server.why }}</dd>
                </div>
                <div v-if="hasText(server.gains)" class="mcp-value__row">
                  <dt>What you gain</dt>
                  <dd>{{ server.gains }}</dd>
                </div>
              </dl>
            </RouterLink>
          </li>
        </ul>
      </section>

      <section class="mcp-segment" aria-labelledby="mcp-segment-layer1">
        <div class="mcp-segment__head">
          <h2 id="mcp-segment-layer1">Layer 1 · Self-hosted commercial-safe intelligence</h2>
          <span class="mcp-safe-pill">
            <ShieldCheck class="ui-icon" aria-hidden="true" /> Public APIs + MIT / Apache-2.0 tooling
          </span>
        </div>
        <p class="mcp-segment__blurb">
          Built-in public APIs and browser exports ground Idea Studio proof and Blueprint deliverables—no connect step.
          Optional Docker sidecars (Playwright, ContextForge) can run for ops experiments; they are not on the product request path yet.
        </p>
        <p v-if="layer1Loading && !layer1Servers.length" class="mcp-server__hint">Checking intelligence engines…</p>
        <ul v-else class="mcp-servers mcp-servers--layer1">
          <li v-for="engine in layer1Servers" :key="engine.id">
            <div class="mcp-server mcp-server--engine mcp-server--detail">
              <div class="mcp-server__top">
                <span class="mcp-server__title">{{ engine.title || engine.name }}</span>
                <span class="mcp-badge" :class="`mcp-badge--${engine.mode}`">{{ modeLabel(engine.mode) }}</span>
              </div>
              <p v-if="hasText(engine.description) || hasText(engine.stage)" class="mcp-server__hint">
                {{ hasText(engine.description) ? engine.description : engine.stage }}
              </p>
              <dl v-if="hasText(engine.why) || hasText(engine.gains)" class="mcp-value">
                <div v-if="hasText(engine.why)" class="mcp-value__row">
                  <dt>{{ whyLabel(whyKindOf(engine)) }}</dt>
                  <dd>{{ engine.why }}</dd>
                </div>
                <div v-if="hasText(engine.gains)" class="mcp-value__row">
                  <dt>What you gain</dt>
                  <dd>{{ engine.gains }}</dd>
                </div>
              </dl>
              <div class="mcp-server__foot">
                <span class="mcp-license">{{ engine.stage }} · {{ engine.license }}</span>
                <a
                  v-if="safeHttpUrl(engine.repoUrl)"
                  class="mcp-repo-link"
                  :href="safeHttpUrl(engine.repoUrl)"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {{ hasText(engine.repoLabel) ? engine.repoLabel : 'GitHub' }}
                  <ExternalLink class="ui-icon" aria-hidden="true" />
                </a>
              </div>
            </div>
          </li>
        </ul>
      </section>
    </div>
  </main>
</template>
