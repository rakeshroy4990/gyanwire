<script setup>
defineProps({
  title: { type: String, default: 'Kite' },
  eyebrow: { type: String, default: 'Share market' },
  backLabel: { type: String, default: 'MCP servers' },
  backTo: { type: [String, Object], default: () => ({ name: 'mcp-servers' }) },
  connected: { type: Boolean, default: false },
  syncedLabel: { type: String, default: '' },
  valuesHidden: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  busy: { type: Boolean, default: false },
});

defineEmits(['toggle-values', 'refresh', 'disconnect']);
</script>

<template>
  <header class="kh">
    <router-link class="kh__back" :to="backTo">
      <span aria-hidden="true">←</span> {{ backLabel }}
    </router-link>

    <div class="kh__row">
      <div class="kh__identity">
        <div class="kh__logo" aria-hidden="true">{{ title.charAt(0) }}</div>
        <div class="kh__titles">
          <p class="kh__eyebrow">{{ eyebrow }}</p>
          <h1 class="kh__title">{{ title }}</h1>
        </div>
        <span v-if="connected" class="kh__chip">
          <i class="kh__dot" aria-hidden="true"></i>
          Connected<template v-if="syncedLabel"> · {{ syncedLabel }}</template>
        </span>
        <span v-else-if="loading" class="kh__chip kh__chip--skeleton" aria-hidden="true"></span>
      </div>

      <div class="kh__actions">
        <button
          class="kh__btn"
          type="button"
          :aria-pressed="valuesHidden"
          :aria-label="valuesHidden ? 'Show values' : 'Hide values'"
          @click="$emit('toggle-values')"
        >
          <span aria-hidden="true">{{ valuesHidden ? '🙈' : '👁' }}</span>
          <span class="kh__btn-text">{{ valuesHidden ? 'Show values' : 'Hide values' }}</span>
        </button>
        <button
          v-if="connected"
          class="kh__btn"
          type="button"
          aria-label="Refresh"
          :disabled="busy"
          @click="$emit('refresh')"
        >
          <span aria-hidden="true">↻</span><span class="kh__btn-text">Refresh</span>
        </button>
        <button
          v-if="connected"
          class="kh__btn kh__btn--ghost"
          type="button"
          aria-label="Disconnect"
          :disabled="busy"
          @click="$emit('disconnect')"
        >
          Disconnect
        </button>
      </div>
    </div>

    <slot name="stats" />
  </header>
</template>

<style scoped>
.kh { padding-top: var(--kite-page-pad-top); display: flex; flex-direction: column; gap: var(--kite-header-gap); }
.kh__back { font-size: var(--kite-body-sm); opacity: .75; text-decoration: none; width: fit-content; color: inherit; }
.kh__back:hover { opacity: 1; }
.kh__row { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.kh__identity { display: flex; align-items: center; gap: 14px; min-width: 0; flex-wrap: wrap; }
.kh__logo { width: var(--kite-logo-size); height: var(--kite-logo-size); border-radius: 12px; display: grid; place-items: center; font-weight: 700; font-size: 20px; background: color-mix(in srgb, currentColor 10%, transparent); }
.kh__eyebrow { margin: 0; font-size: var(--kite-eyebrow-size); letter-spacing: var(--kite-eyebrow-track); text-transform: uppercase; opacity: .65; }
.kh__title { margin: 2px 0 0; font-family: 'Fraunces', serif; font-size: var(--kite-title-size); font-weight: var(--kite-title-weight); line-height: 1.1; }
.kh__chip { display: inline-flex; align-items: center; gap: 8px; height: 28px; padding: 0 12px; border-radius: var(--kite-radius-pill); font-size: 12px; border: 1px solid color-mix(in srgb, currentColor 18%, transparent); }
.kh__chip--skeleton { width: 140px; background: color-mix(in srgb, currentColor 8%, transparent); }
@media (prefers-reduced-motion: no-preference) {
  .kh__chip--skeleton { animation: kh-shimmer 1.2s ease-in-out infinite; }
}
.kh__dot { width: 8px; height: 8px; border-radius: 50%; background: var(--good); display: inline-block; }
.kh__actions { display: flex; gap: 8px; align-items: center; }
.kh__btn { height: var(--kite-control-h); padding: 0 14px; display: inline-flex; align-items: center; gap: 8px; border-radius: var(--kite-radius-pill); border: 1px solid color-mix(in srgb, currentColor 18%, transparent); background: transparent; color: inherit; font: inherit; font-size: var(--kite-body-sm); cursor: pointer; }
.kh__btn:hover { background: color-mix(in srgb, currentColor 6%, transparent); }
.kh__btn:disabled { opacity: .5; cursor: default; }
.kh__btn:focus-visible { outline: 2px solid var(--accent, #e0a526); outline-offset: 2px; }
.kh__btn--ghost { border-color: transparent; opacity: .8; }
@keyframes kh-shimmer { 0%,100% { opacity: .5 } 50% { opacity: 1 } }
@media (max-width: 767px) {
  .kh__back {
    display: inline-flex;
    align-items: center;
    min-height: 2.75rem;
  }
  .kh__btn {
    min-height: 2.75rem;
    min-width: 2.75rem;
    height: auto;
  }
}
@media (max-width: 640px) { .kh__btn-text { display: none; } .kh__btn { padding: 0 12px; } }
</style>
