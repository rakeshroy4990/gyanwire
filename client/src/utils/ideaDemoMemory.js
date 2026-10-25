const DEMO_KEY = 'gyanwire.ideaDemo.v1';
const WORK_KEY = 'gyanwire.ideaWork.v1';

function read(key) {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function write(key, value) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or quota. The open page still shows the demo.
  }
}

export function rememberDemo(planId, demo) {
  if (!planId || !demo) return;
  const all = read(DEMO_KEY);
  all[String(planId)] = demo;
  write(DEMO_KEY, all);
}

export function loadDemo(planId) {
  if (!planId) return null;
  return read(DEMO_KEY)[String(planId)] || null;
}

export function workKey(source) {
  return String(source?.newsId || source?.url || '');
}

export function rememberWork(source, row) {
  const key = workKey(source);
  if (!key || !row) return;
  const all = read(WORK_KEY);
  all[key] = row;
  write(WORK_KEY, all);
}

export function loadWork(source) {
  const key = workKey(source);
  if (!key) return null;
  return read(WORK_KEY)[key] || null;
}

export function nextStepTitle(plan) {
  const steps = Array.isArray(plan?.steps) ? plan.steps : [];
  const next = steps.find((step) => !step?.done);
  return String(next?.title || next?.goal || '').trim();
}
