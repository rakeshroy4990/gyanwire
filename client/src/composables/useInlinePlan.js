import { ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useActionPlan } from './useActionPlan.js';
import { buildDemo } from '../utils/publishableDemo.js';
import { storyFacts } from '../utils/storyFacts.js';
import {
  nextStepTitle,
  rememberDemo,
  rememberWork,
} from '../utils/ideaDemoMemory.js';

export function useInlinePlan() {
  const router = useRouter();
  const planApi = useActionPlan();
  const format = ref('short_vertical');
  const budgetMinutes = ref(240);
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
    }
    buildError.value = '';
  }

  function isSelected(idea) {
    const key = String(idea?.id || idea?.title || '');
    return Boolean(key) && selectedKey.value === key;
  }

  async function build(idea, story) {
    source.value = story || null;
    activeIdea.value = idea || null;
    if (!story?.url) {
      buildError.value = 'Missing news URL for this plan.';
      return null;
    }
    building.value = true;
    buildError.value = '';
    const facts = storyFacts(story);
    try {
      const plan = await planApi.generate({
        newsUrl: story.url,
        title: story.title || '',
        budgetMinutes: budgetMinutes.value,
        demo: true,
        format: format.value,
        save: true,
        ideaTitle: idea?.title || '',
        whyNow: idea?.whyNow || idea?.oneLiner || '',
      });
      if (plan?.planId) {
        const demo = buildDemo(idea, format.value, facts);
        rememberDemo(plan.planId, demo);
        rememberWork(story, {
          ideaTitle: idea?.title || '',
          format: format.value,
          formatLabel: demo.formatLabel,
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
      ideaTitle: activeIdea.value?.title || plan.title || '',
      format: format.value,
      formatLabel: buildDemo(activeIdea.value, format.value, storyFacts(source.value)).formatLabel,
      planId: plan.planId,
      nextStep: nextStepTitle(plan),
    });
  });

  function openStep(stepKey) {
    const id = planApi.plan.value?.planId;
    if (!id || !stepKey || !planApi.isReady.value) return;
    const path = planApi.path.value === 'mix' ? 'open_source' : planApi.path.value;
    router.push({
      name: 'action-plan-step',
      params: { id, stepKey },
      query: path && path !== 'open_source' ? { path } : {},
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
    timingPrompt: planApi.timingPrompt,
    timingMinutes: planApi.timingMinutes,
    timingSaving: planApi.timingSaving,
    submitTiming: planApi.submitTiming,
    dismissTiming: planApi.dismissTiming,
  };
}
