// Caption overlays (transparent PNGs at the frame size) and the end card, in DoJo's own fonts and colours.
// node overlays.mjs <outDir> <width> <height>
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const [out, W, H] = [process.argv[2], Number(process.argv[3]), Number(process.argv[4])];
mkdirSync(out, { recursive: true });
const nm = new URL('../node_modules/', import.meta.url).href;
const narrow = W < 1300;
const tall = H > W;
const fs = narrow ? 58 : 68;
const bottom = tall ? 90 : narrow ? 60 : 86;
const css = `
@font-face { font-family: Archivo; src: url(${nm}@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2) format('woff2'); font-weight: 100 900; font-stretch: 62% 125%; }
@font-face { font-family: 'Space Mono'; src: url(${nm}@fontsource/space-mono/files/space-mono-latin-700-normal.woff2); font-weight: 700; }
:root { --ink:#111; --card:#fffdf8; --ground:#f1ece2; --red:#ff3b1f; --yellow:#ffd000; --pink:#ff5ca8; --blue:#2340ff; --green:#00b86b; --violet:#7a3cff; }
html,body { margin:0; width:${W}px; height:${H}px; background:transparent; font-family:Archivo, sans-serif; }
.cap { position:absolute; left:50%; bottom:${bottom}px; transform:translateX(-50%) rotate(-1.2deg); display:flex; flex-wrap:wrap; justify-content:center; align-items:center; gap:18px;
  max-width:${Math.round(W * 0.84)}px; width:max-content; box-sizing:border-box; text-align:center;
  background:var(--ink); color:var(--card); padding:20px 36px 22px; font-weight:900; font-stretch:112%; font-size:${fs}px; letter-spacing:-0.01em;
  text-transform:uppercase; box-shadow:10px 10px 0 var(--hl, var(--yellow)); line-height:1.02; }
.cap.top { bottom:auto; top:${tall ? 150 : 40}px; }
.key { display:inline-flex; align-items:center; justify-content:center; min-width:${fs + 8}px; height:${fs + 8}px; padding:0 14px; box-sizing:border-box;
  background:var(--card); color:var(--ink); border:4px solid var(--card); outline:4px solid var(--ink); box-shadow:0 7px 0 #cfc8bc;
  font-family:'Space Mono', monospace; font-size:${Math.round(fs * 0.53)}px; font-weight:700; text-transform:none; }
.plus { font-size:${Math.round(fs * 0.65)}px; color:#cfc8bc; }
.end { position:absolute; inset:0; background:var(--ground); display:flex; flex-direction:column; align-items:center; justify-content:center; gap:${tall ? 48 : 34}px; }
.end img.coach { height:${tall ? 330 : 250}px; }
.end img.wm { width:${tall ? 640 : narrow ? 480 : 520}px; }
.tag { font-weight:800; font-size:${narrow ? 54 : 62}px; color:var(--ink); text-align:center; max-width:${Math.round(W * 0.86)}px; line-height:1.1; }
`;
const k = (t) => `<span class="key">${t}</span>`;
const caps = {
  'kat-play': ['Press play.', 'green'],
  'kat-sync': ['Match the tempo.', 'blue'],
  'kat-drop': ['Drop it on the one.', 'pink'],
  'kat-line': ['Lock the kicks.', 'green'],
  'kat-cut': [`Cut on the beat. ${k('Alt')}<span class="plus">+</span>${k('D')}`, 'red', 'top'],
  'kat-cut-touch': ['Cut on the beat.', 'red', 'top'],
  'kat-land': ['Land tricks. Stack points.', 'yellow'],
  'marsta-speed': ['Match the speed by ear.', 'blue'],
  'marsta-nosync': ['No sync button.', 'red'],
  'marsta-push': ['Push the record into line.', 'pink'],
  'marsta-land': ['Beatmatched by hand.', 'yellow'],
  'call-tap': ['Tap the coach.', 'yellow'],
  'call-calls': ['It calls a trick.', 'violet'],
  'call-land': ['Land it for ×1.5.', 'green'],
  'call-next': ['Then the next one.', 'pink'],
  'lesson-teach': ['Teach me.', 'yellow'],
  'lesson-marks': ['The coach lights the way.', 'green'],
  'lesson-count': ['Nail it on the count.', 'red'],
  'lesson-belt': ['Earn your belt.', 'yellow'],
  'crate-dig': ['Dig through your crate.', 'pink'],
  'crate-pick': ['Pick a track.', 'green'],
  'crate-swap': ['Swap records in a flick.', 'blue'],
  'any-title': ['Any screen.', 'yellow', 'top'],
  'any-phone': ['Desktop. Tablet. Phone.', 'pink'],
};
const b = await chromium.launch();
const app = await b.newPage({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 4 });
await app.goto('http://localhost:5174/');
await app.waitForTimeout(1500);
await app.evaluate(() => { for (const el of document.querySelectorAll('[class*=character] svg')) el.style.overflow = 'visible'; });
await app.locator('header .dojo-character').first().screenshot({ omitBackground: true, path: `${out}/coach.png` });
await app.locator('h1').first().screenshot({ omitBackground: true, path: `${out}/wordmark.png` });
const p = await b.newPage({ viewport: { width: W, height: H } });
const page = `/tmp/promo-ov-${W}x${H}.html`;
const show = async (body) => { writeFileSync(page, `<!doctype html><meta charset=utf-8><style>${css}</style>${body}`); await p.goto(`file://${page}`); await p.evaluate(() => document.fonts.ready); };
for (const [name, [html, hl, pos]] of Object.entries(caps)) {
  await show(`<div class="cap ${pos ?? ''}" style="--hl:var(--${hl})">${html}</div>`);
  await p.screenshot({ path: `${out}/${name}.png`, omitBackground: true });
}
const url = (f) => 'data:image/png;base64,' + readFileSync(`${out}/${f}`).toString('base64');
await show(`<div class="end"><img class="coach" src="${url('coach.png')}"><img class="wm" src="${url('wordmark.png')}"><div class="tag">Learn to DJ. Right in your browser.</div></div>`);
await p.screenshot({ path: `${out}/end.png` });
await b.close();
