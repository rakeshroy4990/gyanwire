import { describe, expect, it, vi } from 'vitest';

vi.mock('vue-sonner', () => ({ toast: { custom: vi.fn(() => 7), dismiss: vi.fn() } }));
vi.mock('../../components/actionplan/StepDoneToast.vue', () => ({ default: {} }));

const { minuteOptions, showStepDone } = await import('../stepDoneToast.js');
const { toast } = await import('vue-sonner');

describe('minuteOptions', () => {
  it('offers half, planned and double, rounded to 5', () => {
    expect(minuteOptions(30)).toEqual([15, 30, 60]);
    expect(minuteOptions(12)).toEqual([5, 10, 25]);
  });

  it('falls back when the plan has no duration', () => {
    expect(minuteOptions(0)).toEqual([15, 30, 60]);
    expect(minuteOptions(undefined)).toEqual([15, 30, 60]);
  });
});

describe('showStepDone', () => {
  it('dismisses the toast before undoing', async () => {
    const onUndo = vi.fn();
    showStepDone({ title: 'Step 1 done', plannedMin: 20, onUndo, onMinutes: vi.fn() });
    const props = toast.custom.mock.calls[0][1].componentProps;
    expect(props.minuteOptions).toEqual([10, 20, 40]);
    await props.onUndo();
    expect(toast.dismiss).toHaveBeenCalledWith(7);
    expect(onUndo).toHaveBeenCalled();
  });
});
