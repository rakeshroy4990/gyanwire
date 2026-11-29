<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { usePreferredReducedMotion } from '@vueuse/core';
import { ArrowRight, Check, Coins, Lightbulb, ListChecks, Newspaper, Users } from '@lucide/vue';
import cssUrl from '../vendor/scrollcraft.css?url';
import '../vendor/scrollcraft.js';
import { attachWires } from './landingWires.js';
import HeroMorph from '../components/landing/HeroMorph.vue';
import { useAuth } from '../composables/useAuth.js';
import { effortLabel, useShowcase } from '../composables/useShowcase.js';
import { useIndustryNames } from '../composables/useIndustryNames.js';
import { setLoginContinue } from '../services/loginContinue.js';
import './landing.css';

const TOKENS = `:root {
  --sc-canvas: var(--canvas);
  --sc-surface: var(--surface);
  --sc-ink: var(--ink);
  --sc-ink-soft: var(--ink-soft);
  --sc-accent: var(--accent);
  --sc-accent-ink: var(--accent-ink);
  --sc-font-display: var(--font-display);
  --sc-font-text: var(--font-text);
}
html { scroll-behavior: auto; }`;

const router = useRouter();
const root = ref(null);
const { isAuthenticated, openRegisterPopup } = useAuth();
const { items, isExample } = useShowcase();
const reduced = usePreferredReducedMotion();
const motionOk = computed(() => reduced.value !== 'reduce');
const featured = computed(() => items.value[0]);
const { names: industries } = useIndustryNames();
const fields = computed(() => industries.value.filter((name) => name !== 'GitHub'));

let api = null;
let stopWires = null;
let link = null;
let tokens = null;
let previousTitle = '';

function cue(value) {
  return motionOk.value ? value : null;
}

function startFree(next = { name: 'research' }) {
  if (isAuthenticated.value) {
    router.push(next);
    return;
  }
  setLoginContinue(next);
  openRegisterPopup();
}

function pickIndustry(name) {
  startFree({ name: 'research', query: { industry: name } });
}

onMounted(async () => {
  previousTitle = document.title;
  document.title = 'Gyanwire · News to ideas';
  await nextTick();
  link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = cssUrl;
  tokens = document.createElement('style');
  tokens.setAttribute('data-sc-tokens', '');
  tokens.textContent = TOKENS;
  link.addEventListener('load', () => api?.layout());
  document.head.append(link, tokens);
  api = window.ScrollCraft.mount(root.value);
  stopWires = attachWires(root.value);
});

onUnmounted(() => {
  stopWires?.();
  stopWires = null;
  api?.destroy();
  api = null;
  link?.remove();
  tokens?.remove();
  if (previousTitle) document.title = previousTitle;
});
</script>

<template>
  <div ref="root" class="gw-page lp">
    <span data-sc-progress></span>
    <svg class="gw-wires" viewBox="0 0 80 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path class="gw-wire gw-wire--how" pathLength="1" d="M40 36 C 16 220, 70 420, 34 760" />
    </svg>

    <main>
      <section class="lp-hero" aria-labelledby="lp-title">
        <div class="lp-hero__copy">
          <p class="lp-kicker">News to business ideas</p>
          <h1 id="lp-title" class="lp-title">Today's news is tomorrow's business.</h1>
          <p class="lp-lede">
            Gyanwire reads the day's stories, finds who will pay because of them, and turns each one into
            an idea and a first-week plan you can start now.
          </p>
          <div class="lp-cta">
            <button type="button" class="btn btn--primary lp-cta__main" @click="startFree()">
              Get today's idea free <ArrowRight class="ui-icon" aria-hidden="true" />
            </button>
            <RouterLink class="btn btn--ghost" :to="{ name: 'research' }">Browse today's news</RouterLink>
          </div>
          <ul class="lp-proof">
            <li><Check class="ui-icon" aria-hidden="true" /> 3 free ideas a day</li>
            <li><Check class="ui-icon" aria-hidden="true" /> Every idea links to its source story</li>
            <li><Check class="ui-icon" aria-hidden="true" /> No card needed</li>
          </ul>
        </div>
        <HeroMorph class="lp-hero__morph" :items="items" :is-example="isExample" />
      </section>

      <section
        id="how"
        class="lp-act"
        :data-sc-act="motionOk ? 'pin' : 'flow'"
        :data-sc-span="motionOk ? '3.6' : null"
        data-wire-source="how"
        aria-labelledby="lp-how-title"
      >
        <div data-sc-stage class="lp-act__stage">
          <div class="lp-act__grid">
            <div class="lp-act__intro">
              <p class="lp-kicker">How it works</p>
              <h2 id="lp-how-title" class="lp-h2">One story, four moves.</h2>
              <ol class="lp-beats">
                <li><Newspaper class="ui-icon" aria-hidden="true" /> Read the story</li>
                <li :data-sc-cue="cue('0.18')"><Users class="ui-icon" aria-hidden="true" /> Find who pays</li>
                <li :data-sc-cue="cue('0.4')"><Lightbulb class="ui-icon" aria-hidden="true" /> Shape the idea</li>
                <li :data-sc-cue="cue('0.62')"><ListChecks class="ui-icon" aria-hidden="true" /> Plan the first week</li>
              </ol>
            </div>

            <div class="lp-stack">
              <article class="lp-card">
                <p class="lp-card__kicker"><Newspaper class="ui-icon" aria-hidden="true" /> The story<span v-if="featured.story.source"> · {{ featured.story.source }}</span></p>
                <p class="lp-card__headline">{{ featured.story.title }}</p>
              </article>

              <article v-if="featured.idea.whyTheyPay || featured.idea.forWhom" class="lp-card lp-card--soft" :data-sc-cue="cue('0.18')">
                <p class="lp-card__kicker"><Users class="ui-icon" aria-hidden="true" /> Who pays</p>
                <p class="lp-card__line">
                  <strong v-if="featured.idea.forWhom">{{ featured.idea.forWhom }}.</strong>
                  {{ featured.idea.whyTheyPay || featured.idea.whyNow }}
                </p>
              </article>

              <article class="lp-card lp-card--idea" :data-sc-cue="cue('0.4')">
                <p class="lp-card__kicker lp-card__kicker--accent"><Lightbulb class="ui-icon" aria-hidden="true" /> The idea</p>
                <p class="lp-card__title">{{ featured.idea.title }}</p>
                <ul class="lp-chips">
                  <li v-if="featured.idea.price"><Coins class="ui-icon" aria-hidden="true" /> {{ featured.idea.price }}</li>
                  <li v-if="effortLabel(featured.idea.effort)">{{ effortLabel(featured.idea.effort) }}</li>
                </ul>
              </article>

              <article class="lp-card" :data-sc-cue="cue('0.62')">
                <p class="lp-card__kicker lp-card__kicker--accent"><ListChecks class="ui-icon" aria-hidden="true" /> First week</p>
                <ol class="lp-plan">
                  <li v-for="(step, i) in featured.steps" :key="i" :data-sc-cue="cue(String(0.66 + i * 0.08))">
                    <span class="lp-plan__n">{{ i + 1 }}</span>
                    <span>{{ step }}</span>
                  </li>
                </ol>
                <span class="lp-plan__bar" aria-hidden="true"><span></span></span>
              </article>
            </div>
          </div>
        </div>
      </section>

      <section v-if="fields.length" class="lp-section" aria-labelledby="lp-ind-title">
        <p class="lp-kicker">Pick your field</p>
        <h2 id="lp-ind-title" class="lp-h2">Start with the news you already follow.</h2>
        <div class="lp-industries">
          <button v-for="name in fields" :key="name" type="button" class="lp-industry" @click="pickIndustry(name)">
            {{ name }} <ArrowRight class="ui-icon" aria-hidden="true" />
          </button>
        </div>
      </section>

      <section class="lp-section" aria-labelledby="lp-plans-title">
        <p class="lp-kicker">Plans</p>
        <h2 id="lp-plans-title" class="lp-h2">Free to start. Pro when it's working.</h2>
        <div class="lp-tiers">
          <article class="lp-tier">
            <p class="lp-tier__name">Free</p>
            <p class="lp-tier__price">₹0</p>
            <ul>
              <li><Check class="ui-icon" aria-hidden="true" /> 3 ideas a day from live news</li>
              <li><Check class="ui-icon" aria-hidden="true" /> Content launch plan for each idea</li>
            </ul>
          </article>
          <article class="lp-tier lp-tier--pro">
            <p class="lp-tier__name">Pro</p>
            <p class="lp-tier__price">₹999<span>/month</span></p>
            <ul>
              <li><Check class="ui-icon" aria-hidden="true" /> 30 ideas a day</li>
              <li><Check class="ui-icon" aria-hidden="true" /> Weekly business plans and check-ins</li>
            </ul>
          </article>
        </div>
        <RouterLink class="lp-link" :to="{ name: 'pricing' }">Compare all plans <ArrowRight class="ui-icon" aria-hidden="true" /></RouterLink>
      </section>

      <section class="lp-close" aria-labelledby="lp-close-title">
        <h2 id="lp-close-title" class="lp-h2">Tomorrow's headline is someone's first customer.</h2>
        <button type="button" class="btn btn--primary lp-cta__main" @click="startFree()">
          Get today's idea free <ArrowRight class="ui-icon" aria-hidden="true" />
        </button>
      </section>
    </main>

    <footer class="lp-footer">
      <span>Gyanwire</span>
      <nav aria-label="Legal">
        <RouterLink to="/terms">Terms</RouterLink>
        <RouterLink to="/privacy">Privacy</RouterLink>
        <RouterLink to="/refund">Refunds</RouterLink>
        <RouterLink to="/contact">Contact</RouterLink>
      </nav>
    </footer>
  </div>
</template>
