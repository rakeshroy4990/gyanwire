<script setup>
import { usePageNav } from '../composables/usePageNav.js';
import { mcpSegments } from '../utils/mcpCatalog.js';

const { goPrevious } = usePageNav();
</script>

<template>
  <main class="account-page">
    <button type="button" class="page-back" @click="goPrevious">← Back</button>
    <header class="account-page__hero">
      <p class="account-page__kicker">Connections</p>
      <h1>MCP servers</h1>
      <p>Choose a server. Each segment groups the ones that belong together.</p>
    </header>

    <div class="mcp-catalog">
      <section
        v-for="segment in mcpSegments"
        :key="segment.id"
        class="mcp-segment"
        :aria-labelledby="`mcp-segment-${segment.id}`"
      >
        <h2 :id="`mcp-segment-${segment.id}`">{{ segment.title }}</h2>
        <ul class="mcp-servers">
          <li v-for="server in segment.servers" :key="server.id">
            <RouterLink class="mcp-server" :to="{ name: server.route }">
              <span class="mcp-server__title">{{ server.title }}</span>
              <span class="mcp-server__hint">{{ server.hint }}</span>
            </RouterLink>
          </li>
        </ul>
      </section>
    </div>
  </main>
</template>
