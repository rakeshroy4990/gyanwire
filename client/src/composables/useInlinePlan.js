import { ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useActionPlan } from './useActionPlan.js';
import {
  nextStepTitle,
  rememberWork,
} from '../utils/ideaDemoMemory.js';

import {
  BUSINESS_TRACKS,
  DISTRIBUTION_FORMATS,
  SPRINT_HOURS,
  inferTrackFromAngle,
  trackLabel,
} from '../utils/businessTracks.js';

export {
  BUSINESS_TRACKS,
  DISTRIBUTION_FORMATS,
  SPRINT_HOURS,
  inferTrackFromAngle,
  trackLabel,
};

export function useInlinePlan() {
  const router = useRouter();
  const planApi = useActionPlan();
  const format = ref('mvp_tool');
  const budgetMinutes = ref(1200);
  const budgetHours = ref(20);
  const includeDistribution = ref(false);
  const distributionFormat = ref('linkedin_post');
  const selectedKey = ref('');
  const buildError = ref('');
  const building = ref(false);
  const source = ref(null);
  const activeIdea = ref(null);

  function select(idea) {
    const key = String(idea?.id || idea?.title || '');
    if (selectedKey.value === key) {
      selectedKey.value = '';
      activeIdea.value = null;
    } else {
      selectedKey.value = key;
      activeIdea.value = idea || null;
      format.value = inferTrackFromAngle(idea?.angleType);
    }
    buildError.value = '';
  }

  function isSelected(idea) {
    const key = String(idea?.id || idea?.title || '');
    return Boolean(key) && selectedKey.value === key;
  }

  async function build(idea, story, options = {}) {
    source.value = story || null;
    activeIdea.value = idea || null;
    const url = story?.url || (story?.newsId ? `https://gyanwire.local/news/${story.newsId}` : '');
    if (!url) {
      buildError.value = 'Missing news URL for this plan.';
      return null;
    }
    const chosenTrack = options.track || format.value || inferTrackFromAngle(idea?.angleType);
    const chosenHours = Number(options.budgetHours ?? budgetHours.value) || 20;
    const withDist = options.includeDistribution ?? includeDistribution.value;
    const distFmt = options.distributionFormat || distributionFormat.value || 'linkedin_post';

    building.value = true;
    buildError.value = '';
    try {
      const plan = await planApi.generate({
        newsUrl: url,
        title: story?.title || idea?.title || '',
        source: story?.source || '',
        type: 'business_launch',
        track: chosenTrack,
        budgetHours: chosenHours,
        budgetMinutes: chosenHours * 60,
        includeDistribution: !!withDist,
        distributionFormat: withDist ? distFmt : '',
        save: true,
        ideaId: idea?.id || null,
        ideaTitle: idea?.title || '',
        whyNow: idea?.whyNow || idea?.oneLiner || '',
        ideaSnapshot: idea || null,
      });
      if (plan?.planId) {
        rememberWork(story, {
          ideaTitle: idea?.title || '',
          format: chosenTrack,
          formatLabel: trackLabel(chosenTrack),
          planId: plan.planId,
          nextStep: nextStepTitle(plan),
        });
      }
      return plan;
    } catch (err) {
      buildError.value = err.message || 'Could not build that plan.';
      return null;
    } finally {
      building.value = false;
    }
  }

  watch(planApi.plan, (plan) => {
    if (!plan?.planId || !source.value) return;
    rememberWork(source.value, {
      ideaTitle: activeIdea.value?.title || plan.label || '',
      format: plan.planTrack || format.value,
      formatLabel: plan.trackLabel || trackLabel(format.value),
      planId: plan.planId,
      nextStep: nextStepTitle(plan),
    });
  });

  function openStep(stepKey) {
    const id = planApi.plan.value?.planId;
    if (!id || !stepKey || !planApi.isReady.value) return;
    const path = planApi.path.value;
    router.push({
      name: 'action-plan',
      params: { id },
      query: { step: stepKey, ...(path && path !== 'open_source' ? { path } : {}) },
    });
  }

  function resetSelection() {
    selectedKey.value = '';
    activeIdea.value = null;
    buildError.value = '';
  }

  return {
    format,
    budgetMinutes,
    budgetHours,
    includeDistribution,
    distributionFormat,
    selectedKey,
    buildError,
    building,
    source,
    select,
    isSelected,
    build,
    openStep,
    resetSelection,
    plan: planApi.plan,
    planError: planApi.error,
    buildStopped: planApi.buildStopped,
    stageText: planApi.stageText,
    activeStage: planApi.activeStage,
    isBuilding: planApi.isBuilding,
    isReady: planApi.isReady,
    path: planApi.path,
    setPath: planApi.setPath,
    pathTotals: planApi.pathTotals,
    progress: planApi.progress,
    toggleStep: planApi.toggleStep,
    planLimitReached: planApi.limitReached,
  };
}
