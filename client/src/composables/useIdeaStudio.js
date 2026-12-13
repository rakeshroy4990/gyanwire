import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useIdeas } from './useIdeas.js';
import { useInlinePlan } from './useInlinePlan.js';
import { useProfile } from './useProfile.js';
import { rememberIdeaSource, resolveIdeaSource } from '../services/ideaSource.js';
import { ideaKey, isPipelineIdea } from '../services/ideaCards.js';
import { rateIdea } from '../services/newsIdeas.service.js';
import { formatLabel } from '../utils/publishableDemo.js';
import { storyFacts } from '../utils/storyFacts.js';
import { loadWork, nextStepTitle, rememberWork } from '../utils/ideaDemoMemory.js';
import { forgetRejectedStory, rememberRejectedStory } from '../utils/rejectedStories.js';

const MAX_COMPARE = 3;

/** One page for /news/:id/ideas and /idea: story, scored ideas, and the launch step. */
export function useIdeaStudio() {
  const route = useRoute();
  const router = useRouter();
  const ideasApi = useIdeas();
  const planApi = useInlinePlan();
  const profileApi = useProfile();

  const source = ref(null);
  const sourceMissing = ref(false);
  const hidden = ref([]);
  const ratingId = ref('');
  const savedWork = ref(null);
  const compareKeys = ref([]);
  const currentProfile = ref({ goal90d: 'side_income', hoursPerWeek: 10 });

  const story = computed(() => {
    const s = source.value || {};
    return {
      url: s.url || '',
      title: s.title || '',
      description: s.description || '',
      industry: s.industry || '',
      signalType: s.signalType || '',
      whyIdea: s.whyIdea || '',
      source: s.source || '',
      newsId: String(route.params.id || s.newsId || ''),
    };
  });

  const facts = computed(() => storyFacts(story.value));
  const visibleIdeas = computed(() => ideasApi.ideas.value.filter((row) => !hidden.value.includes(ideaKey(row))));
  const pipelineMode = computed(() => ideasApi.pipeline.value || ideasApi.ideas.value.some(isPipelineIdea));
  const signalUnreadable = computed(() => !visibleIdeas.value.length && ideasApi.unreadable.value);
  const noOpportunity = computed(() => (
    pipelineMode.value && !visibleIdeas.value.length && !signalUnreadable.value && ideasApi.gate.value?.proceed === false
  ));
  const compareIdeas = computed(() => visibleIdeas.value.filter((row) => compareKeys.value.includes(ideaKey(row))));
  const expectedCount = computed(() => {
    const n = Number(source.value?.ideaCount ?? route.query.ideaCount);
    return Number.isFinite(n) && n > 0 ? Math.min(6, Math.round(n)) : 3;
  });

  async function hydrateSource() {
    sourceMissing.value = false;
    let resolved = resolveIdeaSource(route.query);
    if (!resolved && typeof route.query.src === 'string' && route.query.src && !route.params.id) {
      source.value = null;
      sourceMissing.value = true;
      return 'missing';
    }
    if (route.name === 'idea' && resolved?.url && !resolved.src) {
      const legacy = { ...resolved, ideaCount: route.query.ideaCount };
      const src = await rememberIdeaSource(legacy);
      if (src) {
        source.value = { ...legacy, src };
        await router.replace({ name: 'idea', query: { src } });
        return 'replaced';
      }
    }
    if (!resolved && (typeof route.query.url === 'string' || route.params.id)) {
      resolved = {
        url: typeof route.query.url === 'string' ? route.query.url : '',
        title: typeof route.query.title === 'string' ? route.query.title : '',
        newsId: route.params.id ? String(route.params.id) : '',
      };
    }
    source.value = resolved || null;
    return 'ok';
  }

  function refreshWork() {
    savedWork.value = story.value.url ? loadWork(story.value) : null;
  }

  async function run(force = false) {
    if (!story.value.url && !story.value.newsId) return;
    await ideasApi.runFromNews({
      url: story.value.url || `https://gyanwire.local/news/${story.value.newsId}`,
      title: story.value.title,
      description: story.value.description,
      industry: story.value.industry,
      signalType: story.value.signalType,
      whyIdea: story.value.whyIdea,
      ...(story.value.newsId ? { newsId: story.value.newsId } : {}),
      ...(force ? { force: true } : {}),
    });
  }

  async function boot() {
    const status = await hydrateSource();
    if (status === 'replaced') return;
    hidden.value = [];
    compareKeys.value = [];
    planApi.resetSelection();
    refreshWork();
    profileApi.load().then((p) => {
      if (p) currentProfile.value = { ...currentProfile.value, ...p };
    }).catch(() => {});
    await run(false);
  }

  async function notUseful(idea) {
    const key = ideaKey(idea);
    ratingId.value = idea.id || key;
    try {
      if (idea.id) await rateIdea(idea.id, 'not_useful');
    } catch {
      // Hide the card even if the rating call fails.
    }
    if (!hidden.value.includes(key)) hidden.value = [...hidden.value, key];
    compareKeys.value = compareKeys.value.filter((k) => k !== key);
    if (planApi.selectedKey.value === key) planApi.resetSelection();
    ratingId.value = '';
  }

  async function save(idea) {
    if (!idea?.id) return false;
    await ideasApi.save(idea.id);
    if (!ideasApi.savedIds.value.includes(idea.id)) return false;
    rememberWork(story.value, {
      ideaTitle: idea.title || '',
      format: planApi.format.value,
      formatLabel: formatLabel(planApi.format.value),
      planId: planApi.plan.value?.planId || savedWork.value?.planId || '',
      nextStep: nextStepTitle(planApi.plan.value) || savedWork.value?.nextStep || '',
    });
    refreshWork();
    return true;
  }

  async function buildContentPlan(idea, options = {}) {
    const plan = await planApi.build(idea, story.value, options);
    refreshWork();
    return plan;
  }

  function toggleCompare(idea) {
    const key = ideaKey(idea);
    if (compareKeys.value.includes(key)) {
      compareKeys.value = compareKeys.value.filter((k) => k !== key);
      return true;
    }
    if (compareKeys.value.length >= MAX_COMPARE) return false;
    compareKeys.value = [...compareKeys.value, key];
    return true;
  }

  async function refine({ goal90d, hoursPerWeek }) {
    let current = {};
    try {
      current = (await profileApi.load()) || {};
    } catch {
      current = {};
    }
    const nextProfile = {
      persona: 'working',
      incomeBand: '0',
      capitalBand: '0',
      investPct: 10,
      languages: ['en'],
      industries: [story.value.industry || 'AI'],
      ...current,
      consent: true,
      goal90d,
      hoursPerWeek,
    };
    await profileApi.save(nextProfile);
    currentProfile.value = nextProfile;
    // Instant zero-quota deterministic rescore instead of burning another daily idea credit.
    await ideasApi.rescore(nextProfile);
  }

  watch(
    () => `${route.name}|${route.params.id || ''}|${route.query.src || ''}|${route.query.url || ''}`,
    (next, prev) => {
      if (route.name !== 'news-ideas' && route.name !== 'idea') return;
      if (next !== prev) boot();
    },
  );

  watch(planApi.plan, () => refreshWork());

  watch(noOpportunity, (rejected) => {
    if (rejected && story.value.url) {
      rememberRejectedStory(story.value.url, ideasApi.gate.value?.reason);
    }
  });

  watch(visibleIdeas, (list) => {
    if (list.length > 0 && story.value.url) {
      forgetRejectedStory(story.value.url);
    }
  });

  return {
    ...ideasApi,
    ...planApi,
    planError: planApi.planError,
    story,
    facts,
    source,
    sourceMissing,
    visibleIdeas,
    pipelineMode,
    signalUnreadable,
    noOpportunity,
    expectedCount,
    ratingId,
    savedWork,
    compareKeys,
    compareIdeas,
    maxCompare: MAX_COMPARE,
    currentProfile,
    profileSaving: profileApi.saving,
    boot,
    run,
    notUseful,
    save,
    buildContentPlan,
    toggleCompare,
    refine,
  };
}
