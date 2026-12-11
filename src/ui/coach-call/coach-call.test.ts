import { describe, expect, it, vi } from 'vitest';
import { barsText, callText, createCoachCall } from './coach-call';

describe('coach call bubble', () => {
  it('shows the called trick, its bars left and the boost, and hides with no call', () => {
    const onDismiss = vi.fn();
    const call = createCoachCall({ onDismiss });
    expect(call.el.hidden).toBe(true);
    call.render({ call: { id: 'swop', band: 'low' }, status: 'open', barsLeft: 12 });
    expect(call.el.hidden).toBe(false);
    expect(call.el.textContent).toContain('Swop! Lows');
    expect(call.el.textContent).toContain('12 bars left');
    expect(call.el.textContent).toContain('×1.5');
    expect(call.el.querySelector('img')).not.toBeNull();
    call.el.querySelector<HTMLButtonElement>('.is-close')!.click();
    expect(onDismiss).toHaveBeenCalled();
    call.render({ call: { id: 'swop', band: 'low' }, status: 'landed', barsLeft: 5, points: 600 });
    expect(call.el.textContent).toContain('Called it!');
    expect(call.el.textContent).toContain('+600');
    call.render({ call: null, status: null, barsLeft: 16 });
    expect(call.el.hidden).toBe(true);
  });

  it('words the call', () => {
    expect(callText('wosha', 'high')).toContain('highs');
    expect(barsText(1)).toBe('1 bar left');
  });
});
