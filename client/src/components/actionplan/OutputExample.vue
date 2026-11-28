<script setup>
import { ChevronDown } from '@lucide/vue';

defineProps({
  example: { type: Object, required: true },
});

const CARD_SLOTS = ['Hook', 'Fact', 'Fact', 'Fact'];
</script>

<template>
  <figure class="example" :class="`example--${example.kind}`">
    <details class="example__fold">
      <summary class="example__cap">
        Example
        <span>{{ example.name }}</span>
        <ChevronDown class="ui-icon example__chev" aria-hidden="true" />
      </summary>
      <div class="example__body">
        <div v-if="example.kind === 'doc'" class="example__doc">
          <p v-for="(line, i) in example.lines" :key="i" class="example__doc-line">
            <span v-if="line.label">{{ line.label }}</span>
            {{ line.text }}
          </p>
          <p v-if="!example.lines.length" class="example__doc-line">{{ example.note || example.name }}</p>
        </div>

        <div v-else-if="example.kind === 'audio'" class="example__audio">
          <span class="example__play" aria-hidden="true" />
          <span class="example__wave" aria-hidden="true" />
          <span class="example__time">{{ example.duration || 'audio' }}</span>
          <p v-for="(line, i) in example.lines" :key="i" class="example__said">“{{ line.text }}”</p>
        </div>

        <div v-else-if="example.kind === 'cards'" class="example__cards">
          <div
            v-for="(card, i) in (example.cards.length ? example.cards : CARD_SLOTS)"
            :key="i"
            class="example__card"
          >
            <span>{{ example.cards.length ? card : CARD_SLOTS[i] || 'Card' }}</span>
          </div>
        </div>

        <div v-else-if="example.kind === 'video'" class="example__phone">
          <span class="example__time">{{ example.duration || 'clip' }}</span>
          <span class="example__phone-play" aria-hidden="true" />
          <p class="example__phone-caption">{{ example.caption || example.title }}</p>
        </div>

        <div v-else-if="example.kind === 'links'" class="example__post">
          <p class="example__post-title">{{ example.title }}</p>
          <p v-if="example.lines[0]" class="example__post-body">{{ example.lines[0].text }}</p>
          <span class="example__url">your post link</span>
        </div>

        <div v-else class="example__reminder">
          <span class="example__day">+2d</span>
          <p>{{ example.title }}</p>
        </div>

        <div v-if="example.extras.includes('reminder')" class="example__reminder example__reminder--extra">
          <span class="example__day">+2d</span>
          <p>Check the result</p>
        </div>
        <p v-else-if="example.extras.length" class="example__also">
          Also {{ example.extras.map((k) => (k === 'doc' ? 'a text file' : k)).join(', ') }}
        </p>
      </div>
    </details>
  </figure>
</template>
