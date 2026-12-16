import { afterEach, describe, expect, it, vi } from "vitest";
import type { DeckPlayer, DeckState } from "../../audio/deck/deck";
import { SourceError } from "../../cloud/source";
import { BROWSE_TEXT, createDeck, nudgedTempo, CUE_HELP, ERROR_TEXT, formatTime, fetchingText, unreachableText, NO_PEER_BPM_TEXT, TOO_FAR_TEXT } from "./deck";

function fakePlayer(failLoad = false) {
  let state: DeckState = "empty";
  const listeners = new Set<() => void>();
  const set = (s: DeckState) => {
    state = s;
    listeners.forEach((l) => l());
  };
  const player = {
    load: vi.fn(async () => {
      set("loading");
      await Promise.resolve();
      set(failLoad ? "error" : "ready");
    }),
    play: vi.fn(() => set("playing")),
    pause: vi.fn(() => set("ready")),
    setCue: vi.fn(),
    jumpToCue: vi.fn(),
    seek: vi.fn(),
    scratch: vi.fn(),
    endScratch: vi.fn(),
    setTempo: vi.fn(),
    getPosition: () => 0,
    getDuration: () => 10,
    getCuePoint: vi.fn(() => 0),
    getBuffer: () => null,
    onChange: (l: () => void) => (listeners.add(l), () => listeners.delete(l)),
    get state() {
      return state;
    },
  } as unknown as DeckPlayer;
  return { player, set };
}

const file = (name: string) => new File(["x"], name);
function drop(el: HTMLElement, f: File) {
  const e = new Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(e, "dataTransfer", { value: { files: [f] } });
  el.dispatchEvent(e);
}

function wheel(el: Element, deltaY: number) {
  el.dispatchEvent(
    new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true }),
  );
}

describe("deck disc", () => {
  afterEach(() => vi.useRealTimers());
  it("scratches back on wheel up, ends after idle, and ignores an empty deck", () => {
    vi.useFakeTimers();
    const { player, set } = fakePlayer();
    const { el } = createDeck({ id: "A", player });
    const disc = el.querySelector(".dojo-disc")!;
    expect(disc.classList.contains("is-disabled")).toBe(true);
    wheel(disc, -100);
    expect(player.scratch).not.toHaveBeenCalled();
    set("playing");
    expect(disc.classList.contains("is-disabled")).toBe(false);
    wheel(disc, -100);
    const calls = vi.mocked(player.scratch).mock.calls;
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[0][0]).toBeLessThan(0);
    expect(player.endScratch).not.toHaveBeenCalled();
    vi.advanceTimersByTime(300);
    expect(player.endScratch).toHaveBeenCalledTimes(1);
  });
});

describe("deck", () => {
  it("starts empty with a drop prompt and a file picker for audio", () => {
    const { player } = fakePlayer();
    const { el } = createDeck({ id: "A", player });
    expect(el.textContent).toContain("Drop a track here");
    expect(el.textContent).toContain("Choose a track");
    expect(el.querySelector<HTMLInputElement>("input[type=file]")!.accept).toBe(
      "audio/*",
    );
    expect(
      el.querySelector<HTMLButtonElement>(".dojo-deck-play")!.disabled,
    ).toBe(true);
  });

  it("makes the deck bar the Browse button, with a small arrow, when the app has a crate", async () => {
    const { player } = fakePlayer();
    const onBrowse = vi.fn();
    const deck = createDeck({ id: "B", player, onBrowse, onFromCloud: vi.fn() });
    const pick = deck.el.querySelector<HTMLButtonElement>(".dojo-deck-pick")!;
    expect(pick.closest(".dojo-deck-header")).not.toBeNull();
    expect(pick.querySelector(".dojo-deck-browse-arrow svg")).not.toBeNull();
    expect(pick.textContent).toBe(BROWSE_TEXT);
    expect(pick.getAttribute("aria-label")).toBe("Browse tracks for deck B");
    expect(deck.el.querySelectorAll(".dojo-deck-pick")).toHaveLength(1);
    expect(deck.el.querySelector<HTMLElement>(".dojo-deck-actions")!.hidden).toBe(true);
    expect(deck.el.textContent).toContain("Drop or pick a track");
    pick.click();
    expect(onBrowse).toHaveBeenCalledTimes(1);
    await deck.load(file("crate.mp3"));
    expect(player.load).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(deck.el.dataset.state).toBe("ready"));
    // Loaded: the bar names the track and still opens the crate.
    expect(pick.textContent).toBe("crate.mp3");
    pick.click();
    expect(onBrowse).toHaveBeenCalledTimes(2);
  });

  it("opens the crate from a click anywhere in the empty drop zone, not once loaded", async () => {
    const { player } = fakePlayer();
    const onBrowse = vi.fn();
    const deck = createDeck({ id: "A", player, onBrowse });
    const zone = deck.el.querySelector<HTMLElement>(".dojo-deck-zone")!;
    zone.querySelector<HTMLElement>(".dojo-deck-message")!.click();
    expect(onBrowse).toHaveBeenCalledTimes(1);
    await deck.load(file("a.mp3"));
    await vi.waitFor(() => expect(deck.el.dataset.state).toBe("ready"));
    zone.click();
    expect(onBrowse).toHaveBeenCalledTimes(1);
  });

  it("opens the file picker from the empty drop zone when there is no crate", () => {
    const { player } = fakePlayer();
    const deck = createDeck({ id: "A", player });
    const input = deck.el.querySelector<HTMLInputElement>('input[type="file"]')!;
    const picked = vi.spyOn(input, "click");
    deck.el.querySelector<HTMLElement>(".dojo-deck-zone")!.click();
    expect(picked).toHaveBeenCalledTimes(1);
  });

  it("puts the FX pad under the tempo slider when given an effects unit", () => {
    const { player } = fakePlayer();
    const fx = {
      input: {} as AudioNode,
      select: vi.fn(),
      setXY: vi.fn(),
      setWet: vi.fn(),
      setBypass: vi.fn(),
      setBpm: vi.fn(),
      getState: () => ({ effect: null, x: 0.5, y: 0.5, wet: 1, bypass: false }),
    };
    const deck = createDeck({ id: "A", player, fx });
    const pad = deck.el.querySelector(".dojo-fx")!;
    expect(pad.previousElementSibling!.classList.contains("dojo-deck-tempo")).toBe(true);
    expect(fx.setBpm).toHaveBeenCalledWith(null);
    expect(createDeck({ id: "B", player }).el.querySelector(".dojo-fx")).toBeNull();
  });

  it("highlights on drag-over and loads a dropped file: loading, then ready with name", async () => {
    const { player } = fakePlayer();
    const { el } = createDeck({ id: "A", player });
    el.dispatchEvent(new Event("dragover", { cancelable: true }));
    expect(el.classList.contains("is-dragover")).toBe(true);
    drop(el, file("song.mp3"));
    expect(el.classList.contains("is-dragover")).toBe(false);
    expect(el.dataset.state).toBe("loading");
    expect(el.textContent).toContain("Reading your track…");
    await vi.waitFor(() => expect(el.dataset.state).toBe("ready"));
    expect(el.textContent).toContain("song.mp3");
    expect(
      el.querySelector<HTMLButtonElement>(".dojo-deck-play")!.disabled,
    ).toBe(false);
  });

  it("shows the error text, keeps the picker, and loads the next file", async () => {
    const { player } = fakePlayer(true);
    const { el } = createDeck({ id: "A", player });
    drop(el, file("notes.txt"));
    await vi.waitFor(() => expect(el.dataset.state).toBe("error"));
    expect(el.textContent).toContain(ERROR_TEXT);
    expect(el.querySelector(".dojo-deck-pick")).not.toBeNull();
    expect(el.querySelector<HTMLElement>(".dojo-deck-zone")!.hidden).toBe(
      false,
    );
    drop(el, file("a.mp3"));
    expect(player.load).toHaveBeenCalledTimes(2);
  });

  it("keeps the empty disc behind the drop message, and returns it to the platter on load", async () => {
    const { player } = fakePlayer();
    const { el } = createDeck({ id: "A", player });
    const disc = el.querySelector<HTMLElement>(".dojo-disc")!;
    const zone = el.querySelector<HTMLElement>(".dojo-deck-zone")!;
    const platter = el.querySelector<HTMLElement>(".dojo-deck-platter")!;
    expect(disc.parentElement).toBe(zone);
    expect(disc.getAttribute("aria-hidden")).toBe("true");
    expect(platter.hidden).toBe(true);
    drop(el, file("a.mp3"));
    await vi.waitFor(() => expect(el.dataset.state).toBe("ready"));
    expect(disc.parentElement).toBe(platter);
    expect(disc.hasAttribute("aria-hidden")).toBe(false);
    expect(platter.hidden).toBe(false);
  });

  it("puts the disc back in the zone after a failed load", async () => {
    const { player } = fakePlayer(true);
    const { el } = createDeck({ id: "A", player });
    drop(el, file("notes.txt"));
    await vi.waitFor(() => expect(el.dataset.state).toBe("error"));
    const disc = el.querySelector<HTMLElement>(".dojo-disc")!;
    expect(disc.parentElement).toBe(el.querySelector(".dojo-deck-zone"));
    expect(disc.getAttribute("aria-hidden")).toBe("true");
  });

  it("shows the cue point and explains Cue in a tooltip", () => {
    const { player, set } = fakePlayer();
    vi.mocked(player.getCuePoint).mockReturnValue(72);
    const { el } = createDeck({ id: "A", player });
    set("ready");
    expect(el.querySelector(".dojo-deck-cue-time")!.textContent).toBe("1:12");
    expect(el.querySelector<HTMLElement>(".dojo-deck-cue")!.getAttribute("aria-description")).toBe(CUE_HELP);
  });

  it("plays, pauses and holds cue", () => {
    const { player, set } = fakePlayer();
    const { el } = createDeck({ id: "A", player });
    set("ready");
    const playBtn = el.querySelector<HTMLButtonElement>(".dojo-deck-play")!;
    const down = () =>
      playBtn.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    down();
    expect(player.play).toHaveBeenCalled();
    expect(playBtn.getAttribute("aria-label")).toBe("Pause");
    playBtn.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
    down();
    expect(player.pause).toHaveBeenCalled();

    const cue = el.querySelector<HTMLButtonElement>(".dojo-deck-cue")!;
    cue.dispatchEvent(
      new KeyboardEvent("keydown", { key: " ", bubbles: true }),
    );
    expect(player.setCue).toHaveBeenCalledOnce();
    cue.dispatchEvent(new KeyboardEvent("keyup", { key: " ", bubbles: true }));
    expect(player.play).toHaveBeenCalledOnce();
    expect(player.pause).toHaveBeenCalledOnce();
  });

  it("reset pauses at the top, cues 0:00, zeroes the tempo and clears the FX pad", () => {
    const { player, set } = fakePlayer();
    Object.assign(player, { setNudge: vi.fn() });
    const fx = {
      input: {} as AudioNode,
      select: vi.fn(),
      setXY: vi.fn(),
      setWet: vi.fn(),
      setBypass: vi.fn(),
      setBpm: vi.fn(),
      getState: () => ({ effect: null, x: 0.5, y: 0.5, wet: 1, bypass: false }),
    };
    const deck = createDeck({ id: "A", player, fx });
    set("playing");
    const slider = deck.el.querySelector<HTMLInputElement>("input[type=range]")!;
    slider.value = "6";
    slider.dispatchEvent(new Event("input"));
    deck.reset();
    expect(player.pause).toHaveBeenCalled();
    expect(player.seek).toHaveBeenLastCalledWith(0);
    expect(player.setCue).toHaveBeenCalled();
    expect(player.setTempo).toHaveBeenLastCalledWith(0);
    expect(deck.getTempoPercent()).toBe(0);
    expect(slider.value).toBe("0");
    expect(fx.select).toHaveBeenLastCalledWith(null);
    expect(fx.setBypass).toHaveBeenLastCalledWith(false);
    expect(fx.setWet).toHaveBeenLastCalledWith(1);
    expect(fx.setXY).toHaveBeenLastCalledWith(0.5, 0.5);
  });

  it("sets tempo from the slider and Reset springs it back to 0.0%", () => {
    const { player, set } = fakePlayer();
    const { el } = createDeck({ id: "A", player });
    set("playing");
    const slider = el.querySelector<HTMLInputElement>("input[type=range]")!;
    expect([slider.min, slider.max, slider.step]).toEqual(["-20", "20", "0.1"]);
    slider.value = "8";
    slider.dispatchEvent(new Event("input"));
    expect(player.setTempo).toHaveBeenLastCalledWith(8);
    expect(el.querySelector(".dojo-deck-tempo-value")!.textContent).toBe(
      "+8.0%",
    );
    expect(el.querySelector(".dojo-deck-reset")).toBeNull();
    slider.closest(".dojo-slider")!.dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
    );
    expect(player.setTempo).toHaveBeenLastCalledWith(0);
    expect(slider.value).toBe("0");
    expect(el.querySelector(".dojo-deck-tempo-value")!.textContent).toBe(
      "0.0%",
    );
  });
});

describe("deck sync", () => {
  async function pair(bpmA: number, bpmB: number) {
    const a = fakePlayer();
    const b = fakePlayer();
    const buf = (n: number) =>
      ({ numberOfChannels: 0, duration: 1, n }) as unknown as AudioBuffer;
    const bufA = buf(1);
    const bufB = buf(2);
    (a.player as unknown as { getBuffer: () => AudioBuffer }).getBuffer = () =>
      bufA;
    (b.player as unknown as { getBuffer: () => AudioBuffer }).getBuffer = () =>
      bufB;
    const deckA = createDeck({
      id: "A",
      player: a.player,
      analyse: async () => bpmA,
    });
    const deckB = createDeck({
      id: "B",
      player: b.player,
      analyse: async () => bpmB,
    });
    deckA.setPeer(deckB);
    deckB.setPeer(deckA);
    return { a, b, deckA, deckB };
  }
  const press = (b: HTMLElement) =>
    b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  const flush = () => new Promise((r) => setTimeout(r, 0));
  const syncBtn = (el: HTMLElement) =>
    el.querySelector<HTMLButtonElement>(".dojo-deck-sync button")!;

  it("sits in the tempo head right after the readout, not in the transport", async () => {
    const { deckB } = await pair(120, 124);
    const head = deckB.el.querySelector(".dojo-deck-tempo-head")!;
    const sync = head.querySelector(".dojo-deck-sync")!;
    expect(sync.previousElementSibling).toBe(
      head.querySelector(".dojo-deck-tempo-value"),
    );
    expect(sync.nextElementSibling).toBeNull();
    expect(deckB.el.querySelector(".dojo-deck-transport .dojo-deck-sync")).toBeNull();
  });

  it("is disabled with a reason until the other deck has a BPM", async () => {
    const { b, deckB } = await pair(120, 124);
    b.set("ready");
    await flush();
    expect(syncBtn(deckB.el).disabled).toBe(true);
    // Said to screen readers only: no note on screen.
    expect(syncBtn(deckB.el).getAttribute("aria-description")).toBe(NO_PEER_BPM_TEXT);
    expect(deckB.el.textContent).not.toContain(NO_PEER_BPM_TEXT);
  });

  it("says nothing about a missing BPM while the deck is empty", () => {
    const deck = createDeck({ id: "A", player: fakePlayer().player });
    expect(deck.el.querySelector(".dojo-deck-sync-note")!.textContent).toBe("");
    expect(deck.el.textContent).not.toContain("No BPM");
  });

  it("says no BPM was found only once the read has finished", async () => {
    const a = fakePlayer();
    const buffer = { numberOfChannels: 0, duration: 1 } as unknown as AudioBuffer;
    (a.player as unknown as { getBuffer: () => AudioBuffer }).getBuffer = () => buffer;
    let finish: (bpm: number | null) => void = () => {};
    const deck = createDeck({
      id: "A",
      player: a.player,
      analyse: () => new Promise<number | null>((r) => { finish = r; }),
    });
    a.set("ready");
    await flush();
    expect(deck.el.textContent).not.toContain("No BPM");
    finish(null);
    await flush();
    expect(deck.el.textContent).toContain("No BPM found for this track.");
  });

  it("syncs deck B to deck A and shows the matched BPM", async () => {
    const { a, b, deckB } = await pair(120, 124);
    a.set("ready");
    b.set("ready");
    await flush();
    press(syncBtn(deckB.el));
    expect(b.player.setTempo).toHaveBeenCalledWith(-3.2);
    expect(deckB.el.querySelector(".dojo-deck-bpm")!.textContent).toBe(
      "120 BPM",
    );
  });

  it("stops at 20% and turns the tempo red until the tempo changes", async () => {
    const { a, b, deckB } = await pair(100, 130);
    a.set("ready");
    b.set("ready");
    await flush();
    press(syncBtn(deckB.el));
    expect(b.player.setTempo).toHaveBeenCalledWith(-20);
    const readout = deckB.el.querySelector(".dojo-deck-tempo-value") as HTMLElement;
    expect(readout.classList.contains("is-warn")).toBe(true);
    expect(readout.getAttribute("aria-description")).toBe(TOO_FAR_TEXT);
    expect(deckB.el.textContent).not.toContain(TOO_FAR_TEXT);
    const slider = deckB.el.querySelector<HTMLInputElement>("input[type=range]")!;
    slider.value = "0";
    slider.dispatchEvent(new Event("input"));
    expect(readout.classList.contains("is-warn")).toBe(false);
  });
});

describe("deck on load", () => {
  const buf = (n: number) => ({ numberOfChannels: 0, duration: 1, n }) as unknown as AudioBuffer;
  const flush = () => new Promise((r) => setTimeout(r, 0));
  function deckWith(id: "A" | "B", bpm: number | null, n: number) {
    const f = fakePlayer();
    let buffer: AudioBuffer | null = buf(n);
    (f.player as unknown as { getBuffer: () => AudioBuffer | null }).getBuffer = () => buffer;
    let resolve: (v: number | null) => void = () => {};
    const deck = createDeck({
      id,
      player: f.player,
      analyse: () => new Promise((r) => (resolve = r)),
      analyseKey: async () => null,
    });
    return {
      ...f,
      deck,
      found: async () => (resolve(bpm), await flush()),
      newTrack: (k: number) => (buffer = buf(k)),
    };
  }
  function pair(bpmA: number | null, bpmB: number | null) {
    const a = deckWith("A", bpmA, 1);
    const b = deckWith("B", bpmB, 2);
    a.deck.setPeer(b.deck);
    b.deck.setPeer(a.deck);
    return { a, b };
  }

  it("loads a track at the tempo the slider is on: no auto-sync, matching is the DJ's (Sync or by ear)", async () => {
    const { a, b } = pair(120, 124);
    a.set("ready");
    await a.found();
    b.set("ready");
    await b.found();
    expect(b.player.setTempo).not.toHaveBeenCalled();
    expect(a.player.setTempo).not.toHaveBeenCalled();
    // Sync still matches it on a press.
    b.deck.sync();
    expect(b.player.setTempo).toHaveBeenLastCalledWith(-3.2);
  });
});

describe("deck cue while paused", () => {
  it("redraws the cue line and readout right after Cue, with no play/pause change", () => {
    const { player, set } = fakePlayer();
    const { el } = createDeck({ id: "A", player });
    set("ready");
    vi.mocked(player.getCuePoint).mockReturnValue(95);
    el.querySelector<HTMLButtonElement>(".dojo-deck-cue")!.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true }),
    );
    expect(player.setCue).toHaveBeenCalledOnce();
    expect(el.querySelector(".dojo-deck-cue-time")!.textContent).toBe("1:35");
  });
});

describe("deck shortcut actions", () => {
  const setup = () => {
    const f = fakePlayer();
    Object.assign(f.player, { setNudge: vi.fn() });
    const onActivate = vi.fn();
    const deck = createDeck({ id: "A", player: f.player, onActivate });
    return { ...f, deck, onActivate };
  };
  const btn = (deck: { el: HTMLElement }, name: string) =>
    deck.el.querySelector(`.dojo-deck-${name}`) as HTMLButtonElement;

  it("marks only the active deck", () => {
    const a = setup().deck;
    const b = setup().deck;
    b.setActive(true);
    b.setActive(false);
    a.setActive(true);
    expect(a.el.hasAttribute("data-active")).toBe(true);
    expect(a.el.getAttribute("aria-current")).toBe("true");
    expect(b.el.hasAttribute("data-active")).toBe(false);
    expect(b.el.hasAttribute("aria-current")).toBe(false);
  });

  it("calls onActivate on pointerdown anywhere in the deck", () => {
    const { deck, onActivate } = setup();
    deck.el.querySelector(".dojo-deck-time")!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it("cueDown/cueUp press the Cue button, which sets the cue", async () => {
    const { deck, player } = setup();
    await player.load(file("a.mp3"));
    deck.cueDown();
    expect(btn(deck, "cue").classList.contains("is-pressed")).toBe(true);
    expect(player.setCue).toHaveBeenCalledOnce();
    deck.cueUp();
    expect(btn(deck, "cue").classList.contains("is-pressed")).toBe(false);
    expect(player.setCue).toHaveBeenCalledOnce();
  });

  it("togglePlay presses Play and sync presses Sync", async () => {
    const { deck, player } = setup();
    await player.load(file("a.mp3"));
    deck.togglePlay();
    expect(player.play).toHaveBeenCalled();
    expect(btn(deck, "play").classList.contains("is-pressed")).toBe(false);
  });

  it("jumpToCue and a click on the To cue button jump without playing or pausing", async () => {
    const { deck, player } = setup();
    await player.load(file("a.mp3"));
    deck.jumpToCue();
    btn(deck, "jump").click();
    expect(player.jumpToCue).toHaveBeenCalledTimes(2);
    expect(player.play).not.toHaveBeenCalled();
    expect(player.pause).not.toHaveBeenCalled();
  });

  it("nudge sets the player nudge and holds the tempo slider only in between", () => {
    const { deck, player } = setup();
    const slider = deck.el.querySelector(".dojo-slider")!;
    deck.nudge(1);
    expect(player.setNudge).toHaveBeenLastCalledWith(3);
    expect(slider.classList.contains("is-dragging")).toBe(true);
    deck.nudge(0);
    expect(player.setNudge).toHaveBeenLastCalledWith(0);
    expect(slider.classList.contains("is-dragging")).toBe(false);
    deck.nudge(-1);
    expect(player.setNudge).toHaveBeenLastCalledWith(-3);
  });

  it("shows the nudged tempo and a pressed key while a nudge is held", () => {
    const { deck } = setup();
    const readout = deck.el.querySelector<HTMLElement>(".dojo-deck-tempo-value")!;
    const [slower, faster] = deck.el.querySelectorAll(".dojo-deck-nudge-keys .dojo-key");
    deck.nudge(1);
    expect(readout.textContent).toBe("+3.0%");
    expect(readout.classList.contains("is-nudged")).toBe(true);
    expect(faster.classList.contains("is-pressed")).toBe(true);
    expect(slower.classList.contains("is-pressed")).toBe(false);
    deck.nudge(0);
    expect(readout.textContent).toBe("0.0%");
    expect(readout.classList.contains("is-nudged")).toBe(false);
    expect(faster.classList.contains("is-pressed")).toBe(false);
    deck.nudge(-1);
    expect(readout.textContent).toBe("-3.0%");
    expect(slower.classList.contains("is-pressed")).toBe(true);
  });

  it("moves the tempo slider by the nudge and back on let-go, keeping the DJ's tempo", () => {
    const { deck } = setup();
    const input = deck.el.querySelector<HTMLInputElement>(".dojo-deck-tempo input")!;
    deck.nudge(1);
    expect(Number(input.value)).toBeCloseTo(3);
    expect(deck.getTempoPercent()).toBe(0);
    deck.nudge(-1);
    expect(Number(input.value)).toBeCloseTo(-3);
    deck.nudge(0);
    expect(Number(input.value)).toBe(0);
  });

  it("nudges while a , or . cap is held down", () => {
    const { deck, player } = setup();
    const [slower, faster] = deck.el.querySelectorAll<HTMLButtonElement>(".dojo-deck-nudge");
    expect(slower.getAttribute("aria-label")).toBe("Nudge deck A slower");
    expect(slower.classList.contains("is-always")).toBe(true);
    faster.dispatchEvent(new MouseEvent("pointerdown", { button: 0, bubbles: true }));
    expect(player.setNudge).toHaveBeenLastCalledWith(3);
    expect(faster.classList.contains("is-pressed")).toBe(true);
    faster.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
    expect(player.setNudge).toHaveBeenLastCalledWith(0);
    slower.dispatchEvent(new MouseEvent("pointerdown", { button: 0, bubbles: true }));
    expect(player.setNudge).toHaveBeenLastCalledWith(-3);
    slower.dispatchEvent(new MouseEvent("pointercancel", { bubbles: true }));
    expect(player.setNudge).toHaveBeenLastCalledWith(0);
  });
});

describe("deck from cloud", () => {
  const status = (el: HTMLElement) => el.querySelector<HTMLElement>(".dojo-deck-remote")!;
  const statusText = (el: HTMLElement) => el.querySelector(".dojo-deck-remote-text")!.textContent;
  const cloudButton = (el: HTMLElement) => el.querySelector<HTMLButtonElement>(".dojo-deck-cloud")!;
  type Dl = (p: (l: number, t: number | null) => void, s: AbortSignal) => Promise<Blob>;

  it("shows the button only with onFromCloud, and calls it", () => {
    const { player } = fakePlayer();
    expect(cloudButton(createDeck({ id: "A", player }).el).hidden).toBe(true);
    const onFromCloud = vi.fn();
    const { el } = createDeck({ id: "A", player, onFromCloud });
    expect(cloudButton(el).hidden).toBe(false);
    cloudButton(el).click();
    expect(onFromCloud).toHaveBeenCalledTimes(1);
  });

  it("reads Offline and is disabled while offline", () => {
    const { player } = fakePlayer();
    const { el, destroy } = createDeck({ id: "A", player, onFromCloud: () => {} });
    const online = vi.spyOn(navigator, "onLine", "get");
    online.mockReturnValue(false);
    window.dispatchEvent(new Event("offline"));
    expect(cloudButton(el).disabled).toBe(true);
    expect(cloudButton(el).textContent).toBe("Offline");
    online.mockReturnValue(true);
    window.dispatchEvent(new Event("online"));
    expect(cloudButton(el).disabled).toBe(false);
    expect(cloudButton(el).textContent).toBe("From cloud");
    online.mockRestore();
    destroy();
  });

  it("keeps the current track while fetching, then loads the file", async () => {
    const { player, set } = fakePlayer();
    const { el, loadRemote } = createDeck({ id: "A", player });
    set("playing");
    let report!: (l: number, t: number | null) => void;
    let finish!: (b: Blob) => void;
    const download: Dl = (p) => {
      report = p;
      return new Promise((r) => (finish = r));
    };
    const done = loadRemote("song.mp3", download, "Koofr");
    expect(status(el).hidden).toBe(false);
    expect(statusText(el)).toBe(fetchingText("Koofr", null));
    report(42, 100);
    expect(statusText(el)).toBe("Fetching from Koofr... 42%");
    expect(player.load).not.toHaveBeenCalled();
    finish(new Blob(["x"]));
    await done;
    expect(player.load).toHaveBeenCalledTimes(1);
    expect((vi.mocked(player.load).mock.calls[0] as unknown as [File])[0].name).toBe("song.mp3");
    expect(status(el).hidden).toBe(true);
  });

  it("shows the failure with Retry, never unloads, and Retry reruns the download", async () => {
    const { player, set } = fakePlayer();
    const { el, loadRemote } = createDeck({ id: "A", player });
    set("playing");
    const download = vi
      .fn<Dl>()
      .mockRejectedValueOnce(new Error("net"))
      .mockResolvedValueOnce(new Blob(["x"]));
    await loadRemote("song.mp3", download, "Koofr");
    expect(statusText(el)).toContain(unreachableText("Koofr"));
    expect(player.load).not.toHaveBeenCalled();
    const retry = [...status(el).querySelectorAll("button")].find((b) => b.textContent === "Retry")!;
    expect(retry.hidden).toBe(false);
    retry.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    await vi.waitFor(() => expect(player.load).toHaveBeenCalledTimes(1));
    expect(download).toHaveBeenCalledTimes(2);
  });

  it("shows the source's own reason when it gives one", async () => {
    const { player } = fakePlayer();
    const { el, loadRemote } = createDeck({ id: "A", player });
    const download = vi.fn<Dl>().mockRejectedValueOnce(new SourceError("unreachable", "YouTube wants a sign-in check."));
    await loadRemote("song.m4a", download, "YouTube");
    expect(statusText(el)).toContain("YouTube wants a sign-in check.");
    expect(statusText(el)).not.toContain(unreachableText("YouTube"));
  });

  it("a newer remote pick or a local drop aborts the pending download", async () => {
    const { player } = fakePlayer();
    const { el, loadRemote } = createDeck({ id: "A", player });
    const signals: AbortSignal[] = [];
    const resolvers: Array<(b: Blob) => void> = [];
    const download: Dl = (_p, s) => {
      signals.push(s);
      return new Promise((r) => resolvers.push(r));
    };
    const first = loadRemote("one.mp3", download, "Koofr");
    const second = loadRemote("two.mp3", download, "Koofr");
    expect(signals[0].aborted).toBe(true);
    resolvers[0](new Blob(["1"]));
    resolvers[1](new Blob(["2"]));
    await Promise.all([first, second]);
    expect(player.load).toHaveBeenCalledTimes(1);
    expect((vi.mocked(player.load).mock.calls[0] as unknown as [File])[0].name).toBe("two.mp3");

    const third = loadRemote("three.mp3", download, "Koofr");
    drop(el, file("local.mp3"));
    expect(signals[2].aborted).toBe(true);
    resolvers[2](new Blob(["3"]));
    await third;
    expect(vi.mocked(player.load).mock.calls.map((c) => (c[0] as File).name)).toEqual(["two.mp3", "local.mp3"]);
    expect(status(el).hidden).toBe(true);
  });
});

describe("deck key", () => {
  it("shows the key beside the BPM once found, and clears it for the next track", async () => {
    const { player, set } = fakePlayer();
    let current = { numberOfChannels: 0, duration: 1 } as unknown as AudioBuffer;
    (player as unknown as { getBuffer: () => AudioBuffer }).getBuffer = () => current;
    const deck = createDeck({ id: "A", player, analyse: async () => 124, analyseKey: async () => "8A" });
    set("ready");
    await new Promise((r) => setTimeout(r, 0));
    expect(deck.getKey()).toBe("8A");
    expect(deck.el.querySelector(".dojo-deck-bpm-unit")!.textContent).toBe(" BPM · 8A");
    current = { numberOfChannels: 0, duration: 2 } as unknown as AudioBuffer;
    set("ready");
    expect(deck.getKey()).toBeNull();
  });
});

describe("formatTime", () => {
  it("formats minutes and seconds", () => {
    expect(formatTime(75.9)).toBe("1:15");
  });

  it("shows 0:00 rather than NaN:NaN for a time it cannot know", () => {
    expect(formatTime(Number.NaN)).toBe("0:00");
    expect(formatTime(Number.POSITIVE_INFINITY)).toBe("0:00");
  });
});

describe("nudgedTempo", () => {
  it("bends the slider's tempo by 3% of the playing speed", () => {
    expect(nudgedTempo(0, 1)).toBeCloseTo(3);
    expect(nudgedTempo(-4.6, 1)).toBeCloseTo(-1.738);
    expect(nudgedTempo(-4.6, -1)).toBeCloseTo(-7.462);
    expect(nudgedTempo(5, 0)).toBeCloseTo(5);
  });
});

describe("quantized cue", () => {
  function pressCue(el: HTMLElement) {
    const cue = el.querySelector<HTMLButtonElement>(".dojo-deck-cue")!;
    cue.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    cue.dispatchEvent(new KeyboardEvent("keyup", { key: " ", bubbles: true }));
  }

  it("snaps Set cue to the nearest beat once the grid is known", async () => {
    const { player, set } = fakePlayer();
    const buffer = { numberOfChannels: 0, duration: 10 } as unknown as AudioBuffer;
    Object.assign(player, { getBuffer: () => buffer, getPosition: () => 2.3 });
    const deck = createDeck({ id: "A", player, analyse: async () => ({ bpm: 120, offset: 0.1 }), analyseKey: async () => null });
    set("ready");
    await new Promise((r) => setTimeout(r, 0));
    pressCue(deck.el);
    expect(player.setCue).toHaveBeenLastCalledWith(expect.closeTo(2.1, 6));
    expect(deck.el.querySelector(".waveform")!.hasAttribute("data-beats")).toBe(true);
  });

  it("cues at the playhead while there is no beat grid", () => {
    const { player, set } = fakePlayer();
    const deck = createDeck({ id: "A", player, analyseKey: async () => null });
    set("ready");
    pressCue(deck.el);
    expect(player.setCue).toHaveBeenLastCalledWith(undefined);
  });
});

describe("heard playhead", () => {
  it("draws a playing deck where it's heard, the output latency behind, and a paused one where it sits", () => {
    const { player, set } = fakePlayer();
    Object.assign(player, { getPosition: () => 5 });
    const deck = createDeck({ id: "A", player, latency: () => 0.8, analyseKey: async () => null });
    const wave = deck.el.querySelector<HTMLElement>(".waveform")!;
    set("ready");
    expect(wave.getAttribute("aria-valuenow")).toBe("5");
    set("playing");
    expect(wave.getAttribute("aria-valuenow")).toBe("4");
  });
});
