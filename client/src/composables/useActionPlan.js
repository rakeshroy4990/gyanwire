import { computed, ref, watch } from 'vue';
import {
  fetchActionPlan,
  fetchStepDetails,
  postTiming,
  toggleActionPlanStep,
} from '../services/actionPlan.service.js';
import {
  clearSession,
  matchesPlanId,
  sessionActive,
  sessionError,
  sessionPlan,
  sessionStage,
  stageLabel,
  startCreate,
} from './actionPlanSession.js';
import { showStepDone } from './stepDoneToast.js';

export function useActionPlan() {
  const plan = ref(null);
  const loading = ref(false);
  const error = ref('');
  const pasteRequired = ref(false);
  const limitReached = ref(false);
  const buildStopped = ref(false);
  const stage = ref('');

  const path = ref('open_source');
  /** `${planId}|${path}` → { stepKey → detail } */
  const detailCache = ref({});
  const detailsLoading = ref(false);
  const detailsError = ref('');

  const steps = computed(() => (Array.isArray(plan.value?.steps) ? plan.value.steps : []));
  const doneCount = computed(() => steps.value.filter((s) => s.done).length);
  const pathTotals = computed(() => plan.value?.pathTotals || null);
  const buildStatus = computed(() => String(plan.value?.buildStatus || 'ready'));
  const isBuilding = computed(() => buildStatus.value === 'building');
  const isReady = computed(() => buildStatus.value === 'ready' || !plan.value?.buildStatus);
  const activeStage = computed(() => stage.value || sessionStage.value || '');
  const stageText = computed(() => {
    const labeled = stageLabel(activeStage.value);
    if (labeled) return labeled;
    if (isBuilding.value) return 'Building your plan';
    return '';
  });

  const progress = computed(() => {
    if (isBuilding.value && !buildStopped.value) {
      const label = stageText.value
        ? `${stageText.value}… · steps unlock when ready`
        : 'Building your plan… · steps unlock when ready';
      return {
        done: 0,
        total: steps.value.length,
        remainingMin: 0,
        label,
        building: true,
      };
    }
    const total = steps.value.length;
    const done = doneCount.value;
    const usePaid = path.value === 'paid';
    const remainingMin = steps.value
      .filter((s) => !s.done)
      .reduce((sum, s) => {
        const os = Number(s.durationMin) || 0;
        const paid = Number(s.paidDurationMin);
        const min = usePaid && Number.isFinite(paid) ? paid : os;
        return sum + min;
      }, 0);
    return {
      done,
      total,
      remainingMin,
      label: total ? `${done} of ${total} steps · ${formatMinutes(remainingMin)} left` : '',
      building: false,
    };
  });

  watch(sessionPlan, (value) => {
    if (value && matchesPlanId(value.planId) && plan.value?.planId === value.planId) {
      plan.value = value;
      if (value.buildStatus === 'ready') {
        pasteRequired.value = false;
        buildStopped.value = false;
      }
      if (value.buildStatus === 'failed' || value.buildStatus === 'paste') {
        pasteRequired.value = false;
        buildStopped.value = true;
      }
    }
  });

  watch(sessionStage, (value) => {
    if (sessionActive.value && matchesPlanId(plan.value?.planId)) {
      stage.value = value || '';
    }
  });

  watch(sessionError, (value) => {
    if (!value || !matchesPlanId(plan.value?.planId)) return;
    pasteRequired.value = false;
    if (plan.value?.buildStatus === 'failed' || plan.value?.buildStatus === 'paste') {
      buildStopped.value = true;
    }
    error.value = value;
  });

  async function generate(payload) {
    loading.value = true;
    error.value = '';
    pasteRequired.value = false;
    limitReached.value = false;
    buildStopped.value = false;
    stage.value = '';
    try {
      const first = await startCreate(payload);
      plan.value = first;
      loading.value = false;
      return first;
    } catch (err) {
      if (err.status === 402 || err.code === 'LIMIT_REACHED') {
        limitReached.value = true;
      }
      if (err.status === 422 || err.code === 'ARTICLE_UNREADABLE' || err.code === 'BRIEF_UNUSABLE') {
        if (sessionPlan.value) plan.value = sessionPlan.value;
        buildStopped.value = true;
      }
      error.value = err.message || 'Could not build the plan.';
      throw err;
    } finally {
      loading.value = false;
    }
  }

  async function load(id) {
    if (matchesPlanId(id) && sessionPlan.value) {
      plan.value = sessionPlan.value;
      loading.value = false;
      error.value = '';
      pasteRequired.value = false;
      buildStopped.value =
        sessionPlan.value.buildStatus === 'failed'
        || sessionPlan.value.buildStatus === 'paste'
        || (sessionPlan.value.buildStatus === 'building' && !sessionActive.value);
      stage.value = sessionStage.value || '';
      return plan.value;
    }

    loading.value = true;
    error.value = '';
    pasteRequired.value = false;
    buildStopped.value = false;
    stage.value = '';
    try {
      const loaded = await fetchActionPlan(id);
      plan.value = loaded;
      if (loaded?.buildStatus === 'failed' || loaded?.buildStatus === 'paste') {
        buildStopped.value = true;
      } else if (loaded?.buildStatus === 'building' && !sessionActive.value) {
        buildStopped.value = true;
      }
      return loaded;
    } catch (err) {
      error.value = err.message || 'Plan not found.';
      throw err;
    } finally {
      loading.value = false;
    }
  }

  async function toggleStep(stepKey, done, options = {}) {
    if (!isReady.value) return;
    if (!plan.value?.planId) {
      if (plan.value?.steps) {
        plan.value = {
          ...plan.value,
          steps: plan.value.steps.map((s) => (s.id === stepKey ? { ...s, done: !!done } : s)),
        };
      }
      return;
    }
    const updated = await toggleActionPlanStep(plan.value.planId, stepKey, done);
    if (updated?.steps) {
      plan.value = updated;
    } else if (plan.value?.steps) {
      plan.value = {
        ...plan.value,
        steps: plan.value.steps.map((s) => (s.id === stepKey ? { ...s, done: !!done } : s)),
      };
    }
    if (done && options.promptTiming !== false) {
      announceDone(stepKey);
    }
  }

  function announceDone(stepKey) {
    const list = steps.value;
    const index = list.findIndex((s) => s.id === stepKey);
    const step = list[index];
    const usePaid = path.value === 'paid';
    const paid = Number(step?.paidDurationMin);
    const plannedMin = usePaid && Number.isFinite(paid) ? paid : Number(step?.durationMin) || 0;
    const planId = plan.value?.planId;
    showStepDone({
      title: index >= 0 ? `Step ${index + 1} done` : 'Step done',
      detail: `${doneCount.value} of ${list.length} steps done`,
      plannedMin,
      onUndo: () => toggleStep(stepKey, false),
      onMinutes: planId ? (minutes) => submitTiming(stepKey, minutes) : null,
    });
  }

  async function submitTiming(stepKey, minutes, toolId) {
    if (!plan.value?.planId || !stepKey) return;
    const n = Number(minutes);
    if (!Number.isFinite(n) || n < 0 || n > 1440) return;
    await postTiming(plan.value.planId, stepKey, {
      minutes: Math.round(n),
      ...(toolId ? { toolId } : {}),
    });
  }

  function setPlan(value) {
    plan.value = value;
  }

  function detailPath(value = path.value) {
    if (value === 'paid') return 'paid';
    if (value === 'free') return 'free';
    return 'open_source';
  }

  const details = computed(() => {
    const id = plan.value?.planId;
    return id ? detailCache.value[`${id}|${detailPath()}`] || null : null;
  });

  /** One request per plan and path; the board reads every step from this cache. */
  async function loadDetails(force = false) {
    const id = plan.value?.planId;
    if (!id || !isReady.value) return null;
    const key = `${id}|${detailPath()}`;
    if (!force && detailCache.value[key]) return detailCache.value[key];
    detailsLoading.value = true;
    detailsError.value = '';
    try {
      const data = await fetchStepDetails(id, detailPath());
      const byKey = {};
      for (const row of data?.steps || []) {
        if (row?.stepKey) byKey[row.stepKey] = row;
      }
      detailCache.value = { ...detailCache.value, [key]: byKey };
      return byKey;
    } catch (err) {
      detailsError.value = err.message || 'Could not load step details.';
      return null;
    } finally {
      detailsLoading.value = false;
    }
  }

  function setPath(value) {
    const next = String(value || 'open_source');
    path.value = ['open_source', 'paid', 'free'].includes(next) ? next : 'open_source';
  }

  return {
    plan,
    loading,
    error,
    pasteRequired,
    limitReached,
    buildStopped,
    stage,
    activeStage,
    stageText,
    isBuilding,
    isReady,
    buildStatus,
    path,
    setPath,
    steps,
    pathTotals,
    progress,
    generate,
    load,
    toggleStep,
    submitTiming,
    setPlan,
    clearSession,
    details,
    detailsLoading,
    detailsError,
    loadDetails,
  };
}

function formatMinutes(min) {
  const n = Math.max(0, Number(min) || 0);
  const h = Math.floor(n / 60);
  const m = n % 60;
  if (h <= 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}
