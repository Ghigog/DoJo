import '@fontsource/nunito/500.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import '../../styles/tokens.css';
import '../../styles/global.css';
import { getAudioContext } from '../../audio/context';
import { createMixer } from '../../audio/mixer/mixer';
import { createMixerPanel } from './mixer-panel';

const root = document.getElementById('demo')!;
root.style.padding = 'var(--space-4)';
root.append(createMixerPanel({ mixer: createMixer(getAudioContext()) }).el);
