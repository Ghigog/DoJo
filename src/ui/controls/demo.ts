import '../../styles/fonts';
import '../../styles/tokens.css';
import '../../styles/global.css';
import { createButton, createKnob, createSlider, type Tool } from './index';
import { initUiSounds, isUiSoundsMuted, setUiSoundsMuted } from '../ui-sounds';

const TOOLS: Tool[] = ['cue', 'tempo', 'volume', 'eq-low', 'eq-mid', 'eq-high', 'crossfader'];

let ctx: AudioContext | null = null;
initUiSounds(() => (ctx ??= new AudioContext()));

const root = document.getElementById('demo')!;
root.style.display = 'grid';
root.style.gap = 'var(--space-4)';

function panel(title: string): HTMLElement {
  const section = document.createElement('section');
  section.className = 'panel';
  section.style.display = 'flex';
  section.style.flexWrap = 'wrap';
  section.style.alignItems = 'center';
  section.style.gap = 'var(--space-4)';
  const h = document.createElement('h2');
  h.textContent = title;
  h.style.flexBasis = '100%';
  h.style.fontSize = 'var(--text-4)';
  section.append(h);
  root.append(section);
  return section;
}

const mute = createButton({
  label: isUiSoundsMuted() ? 'Sounds off' : 'Sounds on',
  tool: 'crossfader',
  onPress() {
    setUiSoundsMuted(!isUiSoundsMuted());
    mute.el.querySelector('.dojo-button-label')!.textContent = isUiSoundsMuted() ? 'Sounds off' : 'Sounds on';
  },
});
const sounds = panel('UI sounds');
sounds.append(mute.el);
const hint = document.createElement('p');
hint.textContent = 'Scroll over a knob or slider to turn it. Shift + scroll = fine steps.';
hint.style.flexBasis = '100%';
hint.style.fontSize = 'var(--text-3)';
sounds.append(hint);

const buttons = panel('Buttons');
const sliders = panel('Sliders');
const vertical = panel('Vertical sliders');
const knobs = panel('Knobs');
vertical.style.paddingRight = 'var(--space-8)';

for (const tool of TOOLS) {
  buttons.append(createButton({ label: tool, tool, onPress() {} }).el);
  sliders.append(
    createSlider({
      label: `${tool} slider`, orientation: 'horizontal', min: 0, max: 100, step: 1,
      value: 30, defaultValue: 50, tool, format: (v) => `${v}%`, onInput() {},
    }).el,
  );
  vertical.append(
    createSlider({
      label: `${tool} fader`, orientation: 'vertical', min: 0, max: 100, step: 1,
      value: 30, defaultValue: 50, tool, format: (v) => `${v}%`, onInput() {},
    }).el,
  );
  knobs.append(
    createKnob({
      label: `${tool} knob`, min: -12, max: 12, step: 1,
      value: 0, defaultValue: 0, tool, format: (v) => `${v} dB`, onInput() {},
    }).el,
  );
}
const off = createButton({ label: 'disabled', tool: 'cue', onPress() {} });
off.setDisabled(true);
buttons.append(off.el);
buttons.append(createButton({ label: 'Play', icon: '▶', tool: 'cue', onPress() {} }).el);
