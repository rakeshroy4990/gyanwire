const KICKERS = {
  start: 'How you start',
  process: 'The process',
  done: 'Done when',
};

const PHASE_LABELS = {
  learn: 'Learn',
  build: 'Build',
  prove: 'Prove',
  decide: 'Decide',
};

/** Short label for the week rail. Empty when the prior week already named the same tool. */
export function weekRailLabel(week, prevWeek) {
  if (!week) return '';
  const toolKey = week.toolId || week.toolName || '';
  const prevKey = prevWeek ? (prevWeek.toolId || prevWeek.toolName || '') : '';
  if (prevWeek && toolKey && toolKey === prevKey) {
    return '';
  }
  if (week.toolName) return week.toolName;
  return PHASE_LABELS[week.phase] || '';
}

export function phaseLabel(phase) {
  return PHASE_LABELS[phase] || '';
}

export const SCENE_MS = {
  start: 1600,
  process: 1500,
  done: 2200,
};

/** Detail block for one week card on the accumulating tree. */
export function weekDetail(week, allWeeks = [], lineById = null) {
  if (!week) {
    return {
      kicker: '',
      title: '',
      body: '',
      tasks: [],
      toolName: '',
      toolId: '',
      toolUrl: '',
      toolBlurb: '',
      metric: '',
      phase: '',
    };
  }
  const tasks = Array.isArray(week.tasks) ? week.tasks.filter(Boolean) : [];
  const last = allWeeks.length
    ? allWeeks[allWeeks.length - 1]?.weekNo === week.weekNo
    : false;
  const phase = week.phase || '';
  let kicker = PHASE_LABELS[phase] || 'Week';
  if (week.weekNo === 1) kicker = KICKERS.start;
  else if (last) kicker = KICKERS.done;
  const line = lineById?.get?.(week.toolId) || null;
  const toolUrl = week.toolUrl || line?.url || '';
  const toolBlurb = week.toolBlurb || line?.blurb || '';
  return {
    kicker,
    title: week.goal || `Week ${week.weekNo}`,
    body: tasks[0] || '',
    tasks,
    toolName: week.toolName || '',
    toolId: week.toolId || '',
    toolUrl,
    toolBlurb,
    metric: week.metric || '',
    phase,
  };
}

function asWeeks(plan) {
  return [...(plan?.weeks || [])]
    .filter((week) => week && week.weekNo != null)
    .sort((a, b) => a.weekNo - b.weekNo);
}

function sceneFor(week, act, metrics = []) {
  const tasks = Array.isArray(week.tasks) ? week.tasks : [];
  return {
    act,
    kicker: KICKERS[act],
    weekNo: week.weekNo,
    title: act === 'done' ? (week.metric || '') : (week.goal || ''),
    body: act === 'done' ? (week.goal || '') : (tasks[0] || ''),
    toolName: week.toolName || '',
    toolId: week.toolId || '',
    metric: week.metric || '',
    phase: week.phase || '',
    metrics,
  };
}

/**
 * Turns a skill plan into an ordered story: how you start, the middle weeks, then the done-when ending.
 * One-week plans still get a done scene. Empty plans return no scenes.
 */
export function buildPlanStory(plan) {
  const weeks = asWeeks(plan);
  if (!weeks.length) return [];

  const metrics = weeks.map((week) => ({
    weekNo: week.weekNo,
    metric: week.metric || '',
    toolName: week.toolName || '',
  }));

  const scenes = [sceneFor(weeks[0], 'start')];
  if (weeks.length === 1) {
    scenes.push(sceneFor(weeks[0], 'done', metrics));
    return scenes;
  }
  for (const week of weeks.slice(1, -1)) {
    scenes.push(sceneFor(week, 'process'));
  }
  scenes.push(sceneFor(weeks[weeks.length - 1], 'done', metrics));
  return scenes;
}

/** Scene index for a week dot. Prefers the start or process beat over the done card. */
export function sceneIndexForWeek(scenes, weekNo) {
  const list = scenes || [];
  const open = list.findIndex((scene) => scene.weekNo === weekNo && scene.act !== 'done');
  if (open >= 0) return open;
  return list.findIndex((scene) => scene.weekNo === weekNo);
}

/**
 * Subject of a week goal, with the leading verb and trailing tool name removed.
 * "Practice online course on rates in Notion" becomes "online course on rates".
 */
export function weekTopic(goal, toolName = '') {
  let text = String(goal || '').replace(/\s+/g, ' ').trim().replace(/\.+$/, '');
  if (!text) return 'this idea';
  const original = text;
  text = text
    .replace(/^Write the offer for\s+/i, '')
    .replace(/^Practice\s+/i, '')
    .replace(/^Ship a small piece of\s+/i, '')
    .replace(/^Show\s+/i, '')
    .replace(/^Decide if someone would pay for\s+/i, '')
    .replace(/^Decide if\s+/i, '')
    .replace(/^Decide what to practice next on\s+/i, '')
    .replace(/\s+to one person$/i, '')
    .replace(/\s+is a piece you can show for a job$/i, '')
    .trim();
  const tool = String(toolName || '').trim();
  if (tool) {
    const escaped = tool.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp(`\\s+in\\s+${escaped}$`, 'i'), '').trim();
  }
  return text || original;
}

function sampleSentence(text) {
  const clean = String(text || '').trim().replace(/\.+$/, '');
  if (!clean) return '';
  return `${clean.charAt(0).toUpperCase()}${clean.slice(1)}.`;
}

/**
 * Two examples of the finished work for one week. Copy stays tied to that week's
 * goal, tool, and done-when line.
 */
export function weekOutputSamples(week) {
  if (!week) return [];
  const topic = weekTopic(week.goal, week.toolName);
  const named = sampleSentence(topic);
  const tool = String(week.toolName || '').trim() || 'your notes';
  const metric = String(week.metric || '').trim().replace(/\.+$/, '');
  const done = metric ? ` Done when: ${metric}.` : '';
  const phase = week.phase || 'build';

  if (phase === 'learn') {
    return [
      {
        label: 'Sample offer',
        text: `${named} For people who already do this work, with one result they can use this week.`,
      },
      {
        label: 'Sample buyer line',
        text: `Who pays: someone already spending time on ${topic}. What they get: a version they can use without a walkthrough.${done}`,
      },
    ];
  }
  if (phase === 'prove') {
    return [
      {
        label: 'Sample message',
        text: `I made a first version of ${topic}. Would you use it? A yes or no is enough.`,
      },
      {
        label: 'Sample log',
        text: `Asked one person. They have seen ${topic}.${done}`,
      },
    ];
  }
  if (phase === 'decide') {
    return [
      {
        label: 'Sample: continue',
        text: `Continue. ${named} It still matches the offer from week 1.${done}`,
      },
      {
        label: 'Sample: stop',
        text: `Stop. What shipped does not match the offer. Reason: nobody asked for the next version of ${topic}.`,
      },
    ];
  }
  return [
    {
      label: 'Sample artifact',
      text: `${named} Saved in ${tool}, so someone else can open it without a walkthrough.`,
    },
    {
      label: 'Sample note',
      text: `${metric ? `${sampleSentence(metric)} ` : ''}Named, saved in ${tool}, and ready to show.`.trim(),
    },
  ];
}

/** Tool chips for the strip. Catalog lines win; otherwise the first time each week tool appears. */
export function storyTools(plan) {
  const lines = Array.isArray(plan?.lines) ? plan.lines : [];
  if (lines.length) {
    return lines
      .filter((line) => line && (line.name || line.id))
      .map((line) => ({
        id: line.id || line.name,
        name: line.name || line.id,
      }));
  }
  const seen = new Set();
  const tools = [];
  for (const week of asWeeks(plan)) {
    const id = week.toolId || week.toolName;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    tools.push({ id, name: week.toolName || id });
  }
  return tools;
}
