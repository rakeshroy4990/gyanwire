import { markRaw } from 'vue';
import { toast } from 'vue-sonner';
import StepDoneToast from '../components/actionplan/StepDoneToast.vue';

/** Three quick answers around the planned time, rounded to 5 minutes. */
export function minuteOptions(plannedMin) {
  const planned = Number(plannedMin);
  if (!Number.isFinite(planned) || planned <= 0) return [15, 30, 60];
  const round = (n) => Math.max(5, Math.round(n / 5) * 5);
  return [...new Set([round(planned * 0.5), round(planned), round(planned * 2)])];
}

export function showStepDone({ title, detail, plannedMin, onUndo, onMinutes }) {
  let id;
  id = toast.custom(markRaw(StepDoneToast), {
    duration: 8000,
    unstyled: true,
    class: 'step-toast-host',
    componentProps: {
      title,
      detail,
      minuteOptions: onMinutes ? minuteOptions(plannedMin) : [],
      onUndo: async () => {
        toast.dismiss(id);
        await onUndo();
      },
      onMinutes: async (minutes) => {
        try {
          await onMinutes(minutes);
        } finally {
          setTimeout(() => toast.dismiss(id), 900);
        }
      },
    },
  });
  return id;
}
