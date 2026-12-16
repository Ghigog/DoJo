import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const b = await chromium.launch(); const p = await b.newPage();
await p.goto('http://localhost:5174/');
for (const f of process.argv.slice(2)) {
  const data = readFileSync(f).toString('base64');
  const r = await p.evaluate(async (d) => {
    const m = await import('/src/audio/beat/beat.ts');
    const bytes = Uint8Array.from(atob(d), c => c.charCodeAt(0));
    const ctx = new OfflineAudioContext(2, 44100, 44100);
    const buf = await ctx.decodeAudioData(bytes.buffer);
    try { return JSON.stringify([await m.analyseBeat(buf), await m.analyseBpm(buf)]); } catch (e) { return 'ERR ' + e; }
  }, data);
  console.log(f, r);
}
await b.close();
