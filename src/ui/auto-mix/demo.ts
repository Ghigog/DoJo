import '../../styles/fonts';
import '../../styles/tokens.css';
import '../../styles/global.css';
import '../key-hints/key-hints';
import { createCharacter } from '../character/character';
import { createAutoMixButton, createAutoMixStatus } from './auto-mix';

// The switch, the coach putting his shades on, and his bubble through a mix. Press the switch to toggle.
const root = document.getElementById('demo')!;
root.style.cssText = 'display:flex;gap:var(--space-5);padding:var(--space-5);align-items:center';

const lines = ['Loading Night Bus…', 'Night Bus in 12 bars', 'Night Bus in 1 bar', 'Blenda! + Swop! into Night Bus', 'Kat! into Harbour Lights'];
let i = 0;
let on = false;
const coach = createCharacter({ getLevel: () => 0, isPlaying: () => false });
coach.el.style.cssText = 'width:96px;height:104px';
const status = createAutoMixStatus();
status.el.style.width = '220px';
const button = createAutoMixButton({
  onToggle: () => {
    on = !on;
    render();
  },
});
function render() {
  button.setOn(on);
  coach.setShades(on);
  status.render({ on, line: lines[i % lines.length] });
}
setInterval(() => {
  i++;
  render();
}, 1500);
render();
root.append(button.el, coach.el, status.el);
