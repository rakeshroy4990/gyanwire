<script setup>
import { onMounted, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { useAuth } from '../composables/useAuth.js';
import { listMyActionPlans } from '../services/actionPlan.service.js';
import { listSavedIdeas } from '../services/product.service.js';
import EmptyState from '../components/ui/EmptyState.vue';
import PageSkeleton from '../components/ui/PageSkeleton.vue';

const { isAuthenticated, openLoginPopup } = useAuth();
const ideas = ref([]);
const plans = ref([]);
const loading = ref(false);
const error = ref('');

async function load() {
  if (!isAuthenticated.value) {
    ideas.value = [];
    plans.value = [];
    return;
  }
  loading.value = true;
  error.value = '';
  try {
    const [ideaData, planData] = await Promise.all([listSavedIdeas(), listMyActionPlans()]);
    ideas.value = Array.isArray(ideaData?.ideas) ? ideaData.ideas : [];
    plans.value = Array.isArray(planData?.plans) ? planData.plans : [];
  } catch (err) {
    ideas.value = [];
    plans.value = [];
    error.value = err?.message || 'Could not load your ideas.';
  } finally {
    loading.value = false;
  }
}

onMounted(load);
watch(isAuthenticated, load);

function ideaTo(idea) {
  return {
    name: 'idea',
    query: {
      url: idea.newsUrl || '',
      title: idea.newsTitle || idea.title || '',
      industry: idea.industry || '',
    },
  };
}
</script>

<template>
  <main class="page idea-hub">
    <header class="idea-hub__head">
      <h1>My ideas</h1>
      <p>Ideas you saved, and plans you started.</p>
    </header>

    <EmptyState
      v-if="!isAuthenticated"
      title="Sign in to see your ideas"
      text="Saved ideas and plans in progress live here."
    >
      <button type="button" class="btn btn--primary" @click="openLoginPopup()">Sign in</button>
    </EmptyState>

    <PageSkeleton v-else-if="loading" label="Loading your ideas" />

    <p v-else-if="error" class="form-error" role="alert">{{ error }}</p>

    <EmptyState
      v-else-if="!ideas.length && !plans.length"
      title="Nothing saved yet"
      text="Pick a story, save an idea, and it will show up here."
    >
      <RouterLink class="btn btn--primary" :to="{ name: 'research' }">Browse news</RouterLink>
    </EmptyState>

    <div v-else class="idea-hub__lists">
      <section v-if="plans.length" aria-labelledby="hub-plans">
        <h2 id="hub-plans">Plans in progress</h2>
        <ul class="idea-hub__list">
          <li v-for="plan in plans" :key="plan.planId">
            <RouterLink :to="{ name: 'action-plan', params: { id: plan.planId } }">
              {{ plan.label || 'First-week plan' }}
            </RouterLink>
          </li>
        </ul>
      </section>
      <section v-if="ideas.length" aria-labelledby="hub-ideas">
        <h2 id="hub-ideas">Saved ideas</h2>
        <ul class="idea-hub__list">
          <li v-for="idea in ideas" :key="idea.id">
            <RouterLink v-if="idea.newsUrl" :to="ideaTo(idea)">{{ idea.title }}</RouterLink>
            <span v-else>{{ idea.title }}</span>
            <p v-if="idea.who" class="idea-hub__meta">For {{ idea.who }}</p>
            <p v-if="idea.price" class="idea-hub__meta">{{ idea.price }}</p>
            <p v-if="idea.whyNow" class="idea-hub__meta">{{ idea.whyNow }}</p>
          </li>
        </ul>
      </section>
    </div>
  </main>
</template>
