import '../../styles/fonts';
import '../../styles/tokens.css';
import '../../styles/global.css';
import { createSurvivalMeter, createSurvivalOut } from './survival';
import type { SurvivalView } from '../../game/survival/survival';

const demo = document.getElementById('demo')!;
const base: SurvivalView = { phase: 'running', elapsed: 204, score: 1240, goal: 1100, danger: false, dangerLeft: 300, best: 462, newBest: false };
const states: SurvivalView[] = [
  { ...base, phase: 'waiting', elapsed: 0, score: 0, goal: 0 },
  base,
  { ...base, score: 900, goal: 1500 },
  { ...base, elapsed: 431, score: 900, goal: 2400, danger: true, dangerLeft: 252 },
];
for (const v of states) {
  const meter = createSurvivalMeter();
  meter.render(v);
  demo.append(meter.el);
}
const out = createSurvivalOut({ onAgain: () => out.hide(), onClose: () => out.hide() });
demo.append(out.el);
out.show({ ...base, phase: 'out', elapsed: 642, score: 2310, goal: 5900, danger: true, dangerLeft: 0, best: 642, newBest: true });
