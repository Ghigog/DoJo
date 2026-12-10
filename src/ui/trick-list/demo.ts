import '../../styles/fonts';
import '../../styles/tokens.css';
import '../../styles/global.css';
import { createTricks } from '../tricks/tricks';
import { createTrickList } from './trick-list';

const root = document.getElementById('demo')!;
root.style.cssText = 'display:grid;justify-items:center;padding:var(--space-5) var(--space-4)';
const list = createTrickList();
const tricks = createTricks({ onOpenList: (part) => list.open(part) });
root.append(tricks.board, list.el);
list.open('tricks');
