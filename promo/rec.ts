/** Promo recording kit: page audio tap, a sync flash + beep, a visible cursor and a CDP screencast. */
import type { Page } from '@playwright/test';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { Dojo, PAGE_HELPERS } from '../e2e/dojo';

export const TAP = () => {
  const w = window as any;
  const connect = AudioNode.prototype.connect as any;
  (AudioNode.prototype as any).connect = function (dest: any, ...rest: any[]) {
    const r = connect.call(this, dest, ...rest);
    if (dest instanceof AudioDestinationNode && this.context instanceof AudioContext) {
      const ctx = this.context as AudioContext;
      const c = ctx as any;
      if (!c.__tap) { c.__tap = ctx.createMediaStreamDestination(); w.__ctx = ctx; }
      connect.call(this, c.__tap);
    }
    return r;
  };
  w.__startRec = () => {
    const c = w.__ctx;
    const rec = new MediaRecorder(c.__tap.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 256000 });
    w.__chunks = [];
    rec.ondataavailable = (e: BlobEvent) => w.__chunks.push(e.data);
    rec.start(1000);
    w.__rec = rec;
  };
  w.__stopRec = async () => {
    const rec = w.__rec;
    await new Promise((r) => { rec.onstop = r; rec.stop(); });
    const buf = await new Blob(w.__chunks, { type: 'audio/webm' }).arrayBuffer();
    let s = ''; const u = new Uint8Array(buf);
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
    return btoa(s);
  };
  /** A white flash on screen and a beep in the tap at the same audio-clock moment, for lining up later. */
  w.__mark = () => new Promise<void>((done) => {
    const ctx = w.__ctx as AudioContext;
    const at = ctx.currentTime + 0.3;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.value = 2000; g.gain.value = 0.5;
    o.connect(g); connect.call(g, ctx.destination); connect.call(g, ctx.__tap ?? (ctx as any).__tap);
    o.start(at); o.stop(at + 0.05);
    const flash = document.createElement('div');
    flash.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:99999;display:none';
    document.body.append(flash);
    const tick = () => {
      if (ctx.currentTime >= at) { flash.style.display = 'block'; setTimeout(() => { flash.remove(); done(); }, 120); }
      else requestAnimationFrame(tick);
    };
    tick();
  });
  // A visible mouse pointer for the film.
  addEventListener('DOMContentLoaded', () => {
    const p = document.createElement('div');
    p.id = 'promo-cursor';
    const touch = (window as any).__promoTouch;
    p.innerHTML = touch ? '<div style="width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:rgba(17,17,17,.28);border:3px solid rgba(255,253,248,.9);box-shadow:0 0 0 2px rgba(17,17,17,.5)"></div>' : '<svg width="28" height="28" viewBox="0 0 28 28"><path d="M4 2 L4 22 L9.5 17 L13 25 L16.5 23.5 L13 16 L20 16 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    p.style.cssText = 'position:fixed;left:-50px;top:-50px;z-index:99998;pointer-events:none;transform:translate(-3px,-2px);transition:transform 80ms';
    document.documentElement.append(p);
    addEventListener('pointermove', (e) => { p.style.left = e.clientX + 'px'; p.style.top = e.clientY + 'px'; }, true);
    if (touch) { p.style.opacity = '0'; p.style.transition = 'opacity 180ms'; }
    addEventListener('pointerdown', () => { p.style.transform = 'translate(-3px,-2px) scale(0.85)'; if (touch) p.style.opacity = '1'; }, true);
    addEventListener('pointerup', () => { p.style.transform = 'translate(-3px,-2px)'; if (touch) p.style.opacity = '0'; }, true);
  });
};

export interface Shot { frames: { t: number; file: string }[]; dir: string }

export async function startScreencast(page: Page, dir: string): Promise<{ stop: () => Promise<Shot> }> {
  mkdirSync(dir, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const frames: { t: number; file: string }[] = [];
  let i = 0;
  cdp.on('Page.screencastFrame', async (f: any) => {
    const file = `${dir}/f${String(i++).padStart(6, '0')}.jpg`;
    writeFileSync(file, Buffer.from(f.data, 'base64'));
    frames.push({ t: f.metadata.timestamp, file });
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  const vp = page.viewportSize()!;
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: vp.width * 2, maxHeight: vp.height * 2, everyNthFrame: 1 });
  return {
    stop: async () => {
      await cdp.send('Page.stopScreencast');
      writeFileSync(`${dir}/frames.json`, JSON.stringify(frames));
      return { frames, dir };
    },
  };
}

export async function openPromo(page: Page, tracks: string[], opts: { storage?: Record<string, string>; random0?: boolean; calls?: boolean } = {}): Promise<Dojo> {
  const touch = !!process.env.PROMO_TOUCH;
  await page.addInitScript(({ touch, storage, random0, calls }) => {
    (window as any).__promoTouch = touch;
    for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v);
    if (random0) Math.random = () => 0;
    if (!calls) addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = '.dojo-coach-call{display:none!important}'; document.head.append(st); });
  }, { touch, storage: opts.storage ?? {}, random0: !!opts.random0, calls: !!opts.calls });
  await page.addInitScript(TAP);
  await page.addInitScript(PAGE_HELPERS);
  await page.goto('/?e2e');
  const inputs = page.locator('.dojo-deck input[type=file]');
  for (const [i, path] of tracks.entries()) {
    await inputs.nth(i).setInputFiles({ name: path.split('/').pop()!, mimeType: 'audio/wav', buffer: readFileSync(path) });
  }
  if (tracks.length) await page.waitForFunction((n) => {
    const s = (window as any).__dojo?.snap;
    return s && s.decks.A.bpm && (n < 2 || s.decks.B.bpm);
  }, tracks.length, { timeout: 60_000 });
  await page.mouse.click(5, 5);
  return new Dojo(page);
}

/** Wall-clock marks (seconds, same clock as the screencast's frame timestamps) for the edit. */
export function marker(page: Page) {
  const marks: Record<string, number> = {};
  const rects: Record<string, number[]> = {};
  return {
    marks,
    rects,
    at: async (name: string) => { marks[name] = await page.evaluate(() => Date.now() / 1000); console.log('mark', name, new Date().toISOString().slice(14, 23)); },
    /** The union box of the elements matching `selector` (data-coach keys as `@key`), saved under `name`. */
    rect: async (name: string, ...selectors: string[]) => {
      const boxes: number[][] = [];
      for (const s of selectors) {
        const loc = page.locator(s.startsWith('@') ? `[data-coach="${s.slice(1)}"]` : s).filter({ visible: true }).first();
        const b = await loc.boundingBox({ timeout: 1500 }).catch(() => null);
        if (b && b.width > 0) boxes.push([b.x, b.y, b.x + b.width, b.y + b.height]);
      }
      if (boxes.length) rects[name] = [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
    },
  };
}

/** Starts the recording (screencast, audio tap, sync mark); `finish` saves everything under `out`. */
export async function startFilm(page: Page, out: string) {
  const vp = page.viewportSize()!;
  const cast = await startScreencast(page, `${out}/frames`);
  await page.evaluate(() => (window as any).__startRec());
  await page.mouse.move(vp.width / 2, vp.height * 0.6);
  await page.waitForTimeout(500);
  await page.evaluate(() => (window as any).__mark());
  await page.waitForTimeout(600);
  const m = marker(page);
  return {
    m,
    finish: async (extra: Record<string, unknown> = {}) => {
      const audio = await page.evaluate(() => (window as any).__stopRec());
      writeFileSync(`${out}/audio.webm`, Buffer.from(audio, 'base64'));
      await cast.stop();
      const dpr = await page.evaluate(() => devicePixelRatio);
      const latency = await page.evaluate(() => (window as any).__ctx?.outputLatency ?? 0);
      const events = await page.evaluate(() => {
        const o = performance.timeOrigin / 1000;
        return ((window as any).__dojo?.events ?? []).filter((e: any) => e.type !== 'progress' && e.type !== 'heat')
          .map((e: any) => ({ type: e.type, wall: o + e.at, keys: (e.entries ?? []).map((x: any) => `${x.key}${x.stars ? '*' + x.stars : ''}`), id: e.id, total: e.total }));
      });
      writeFileSync(`${out}/marks.json`, JSON.stringify({ marks: m.marks, rects: m.rects, viewport: vp, dpr, latency, events, ...extra }));
      console.log(events.map((e: any) => `${e.type} ${e.keys.join(',')} ${e.id ?? ''} ${e.total ?? ''}`).join(' | '));
    },
  };
}
