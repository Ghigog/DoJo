import '../../styles/fonts';
import '../../styles/tokens.css';
import '../../styles/global.css';
import * as store from '../../cloud/credentials';
import { createButton } from '../controls';
import { createFakeSource, FAKE_DESCRIPTOR } from './fake-source';
import { createSourceSheet } from './source-sheet';

// Sign in with any email and the password "right"; "down" as the password simulates an outage.
const sheet = createSourceSheet({
  store,
  sources: [
    {
      descriptor: FAKE_DESCRIPTOR,
      create: (creds) => createFakeSource(creds, { failing: creds.password === 'down' }),
    },
    ...(['Google Drive', 'Dropbox', 'OneDrive'] as const).map((displayName) => ({
      descriptor: { ...FAKE_DESCRIPTOR, id: displayName.toLowerCase().replace(' ', '-'), displayName, icon: displayName },
      comingSoon: true,
    })),
  ],
  onPick: (pick) => {
    log.textContent = `Picked ${pick.name} (${pick.path}) for deck ${pick.deckId}`;
  },
});

const log = document.createElement('p');
log.style.fontFamily = 'var(--font-mono)';
const root = document.getElementById('demo')!;
root.style.cssText = 'display:grid;justify-items:center;gap:var(--space-4);padding:var(--space-6) var(--space-4)';
const a = createButton({ label: 'Load deck A from cloud', tool: 'cue', onPress: () => sheet.open('A') });
const b = createButton({ label: 'Load deck B from cloud', tool: 'tempo', onPress: () => sheet.open('B') });
root.append(a.el, b.el, log, sheet.el);
