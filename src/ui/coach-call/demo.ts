import '../../styles/fonts';
import '../../styles/tokens.css';
import '../../styles/global.css';
import type { CallView } from '../../game/tricks/caller';
import { createCoachCall } from './coach-call';

// One call per moment, each beside a stand-in for the coach.
const root = document.getElementById('demo')!;
root.style.cssText = 'display:grid;gap:var(--space-6);padding:var(--space-5);justify-items:start';

const views: CallView[] = [
  { call: { id: 'swop', band: 'low' }, status: 'open', barsLeft: 16 },
  { call: { id: 'drop' }, status: 'open', barsLeft: 3 },
  { call: { id: 'marsta' }, status: 'landed', barsLeft: 9, points: 900 },
];
for (const v of views) {
  const call = createCoachCall({ onDismiss: () => (call.el.hidden = true) });
  call.render(v);
  // In the app it hangs beside the coach; here each one sits in the page flow.
  call.el.style.cssText = 'position:relative;inset:auto;width:320px;transform:none';
  root.append(call.el);
}
