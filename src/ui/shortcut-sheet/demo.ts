import '../../styles/fonts';
import '../../styles/tokens.css';
import '../../styles/global.css';
import { createButton } from '../controls';
import { createShortcutSheet } from './shortcut-sheet';

const sheet = createShortcutSheet({
  rows: [
    { keys: ['Space'], action: 'Play / pause' },
    { keys: ['S'], action: 'Play from cue' },
    { keys: ['←', 'A'], action: 'Crossfade toward deck A' },
    { keys: ['→', 'D'], action: 'Crossfade toward deck B' },
    { keys: ['Scroll'], action: 'Turn a dial' },
    { keys: ['Scroll'], action: 'Scratch the disc' },
    { keys: ['?'], action: 'Show this sheet' },
    { keys: ['Esc'], action: 'Close this sheet' },
    { keys: ['Tab'], action: 'Move between controls' },
    { keys: ['Enter'], action: 'Press the focused button' },
  ],
});

const open = createButton({ label: 'Shortcuts', tool: 'cue', onPress: () => sheet.open() });
const root = document.getElementById('demo')!;
root.style.cssText = 'display:grid;justify-items:center;padding:var(--space-6) var(--space-4)';
root.append(open.el, sheet.el);
