import { nextTick, ref } from 'vue';
import { requestIdeas, requestLaunchPlan, rescoreIdeas, saveIdea } from '../services/product.service.js';

const STAGE_LABELS = {
  signals: 'Reading the full article',
  gate: 'Checking for a real buyer',
  angles: 'Choosing commercial angles',
  'idea-build': 'Building offers & live demand check',
  critic: 'Scoring & verifying evidence',
};

function sortByScore(rows) {
  return [...(rows || [])].sort((a, b) => Number(b?.score || 0) - Number(a?.score || 0));
}

export function useIdeas() {
  const ideas = ref([]);
  const idea = ref(null);
  const loading = ref(false);
  const error = ref('');
  const limitReached = ref(false);
  const gate = ref(null);
  const removed = ref([]);
  const pipeline = ref(false);
  const emptyReason = ref('');
  const unreadable = ref(false);
  const stageLabel = ref('');
  const demandPulse = ref(null);
  const scholarEvidence = ref(null);
  const verifiedFacts = ref([]);
  const launchPlan = ref(null);
  const planError = ref('');
  const planLoadingId = ref('');
  const savingId = ref('');
  const savedIds = ref([]);

  function applyIdeaFrame(data) {
    gate.value = data?.gate || null;
    removed.value = Array.isArray(data?.removed) ? data.removed : [];
    pipeline.value = String(data?.pipeline || '').startsWith('idea-pipeline.v');
    emptyReason.value = data?.emptyReason || '';
    unreadable.value = Boolean(data?.unreadable);
    if (data?.demandPulse) demandPulse.value = data.demandPulse;
    if (data?.scholarEvidence) scholarEvidence.value = data.scholarEvidence;
    if (Array.isArray(data?.verifiedFacts) && data.verifiedFacts.length) {
      verifiedFacts.value = data.verifiedFacts;
    }
  }

  async function runFromNews(body) {
    loading.value = true;
    error.value = '';
    limitReached.value = false;
    ideas.value = [];
    idea.value = null;
    gate.value = null;
    removed.value = [];
    demandPulse.value = null;
    scholarEvidence.value = null;
    verifiedFacts.value = [];
    emptyReason.value = '';
    unreadable.value = false;
    stageLabel.value = 'Reading the full article';
    launchPlan.value = null;
    planError.value = '';
    try {
      const data = await requestIdeas(body, async (event) => {
        if (event.type === 'status' && event.stage) {
          stageLabel.value = STAGE_LABELS[event.stage] || 'Writing ideas';
        } else if (event.type === 'meta') {
          applyIdeaFrame(event.data);
        } else if (event.type === 'item' && event.item) {
          const row = event.item;
          const key = row.id || row.title;
          if (key && ideas.value.some((item) => (item.id || item.title) === key)) return;
          ideas.value = sortByScore([...ideas.value, row]);
          idea.value = ideas.value[0] || null;
          await nextTick();
        }
      });
      applyIdeaFrame(data);
      const rows = sortByScore(data?.ideas);
      ideas.value = rows;
      idea.value = rows[0] || null;
      const blocked = (gate.value && gate.value.proceed === false) || unreadable.value;
      if (!rows.length && !blocked && !pipeline.value && !emptyReason.value) {
        error.value = 'No idea fit this profile.';
      }
    } catch (err) {
      if (err.status === 402) limitReached.value = true;
      error.value = err.message || 'Could not build ideas.';
      // Keep any cards that already arrived on the stream.
    } finally {
      loading.value = false;
      stageLabel.value = '';
    }
  }

  async function buildPlan(ideaId) {
    planError.value = '';
    planLoadingId.value = ideaId;
    try {
      launchPlan.value = await requestLaunchPlan(ideaId);
    } catch (err) {
      planError.value = err.message || 'Could not build that plan.';
      launchPlan.value = null;
    } finally {
      planLoadingId.value = '';
    }
  }

  function closePlan() {
    launchPlan.value = null;
    planError.value = '';
  }

  async function rescore(profile) {
    if (!ideas.value.length) return;
    const data = await rescoreIdeas(ideas.value, profile);
    if (Array.isArray(data?.ideas) && data.ideas.length) {
      ideas.value = sortByScore(data.ideas);
      idea.value = ideas.value[0] || null;
    }
  }

  async function save(ideaId) {
    savingId.value = ideaId;
    try {
      await saveIdea(ideaId);
      savedIds.value = [...savedIds.value, ideaId];
    } catch (err) {
      error.value = err.message || 'Could not save that idea.';
    } finally {
      savingId.value = '';
    }
  }

  return {
    idea,
    ideas,
    loading,
    error,
    limitReached,
    gate,
    removed,
    pipeline,
    emptyReason,
    unreadable,
    stageLabel,
    demandPulse,
    scholarEvidence,
    verifiedFacts,
    launchPlan,
    planError,
    planLoadingId,
    savingId,
    savedIds,
    runFromNews,
    rescore,
    buildPlan,
    closePlan,
    save,
  };
}
