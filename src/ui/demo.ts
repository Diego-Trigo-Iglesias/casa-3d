import { demoSteps } from "../data/demo";
import type { DemoStep } from "../data/demo";
import type { Design } from "../design/design";
import { get } from "./dom";

/** Seconds that each step stays once it is complete. */
const HOLD = 2.8;
/** Seconds between two changes of the same step. */
const PACE = { furniture: 0.24, changes: 1.1 };
const paceOf = ({ designs }: DemoStep) => (designs.length > 5 ? PACE.furniture : PACE.changes);

interface DemoHost {
  show: (design: Design) => Promise<void> | undefined;
  setView: (view: DemoStep["view"]) => void;
  setTime: (time: DemoStep["time"]) => void;
}

/** Plays what the program does on the stage. Each step can also be opened on its own. */
export const createDemo = ({ show, setView, setTime }: DemoHost) => {
  const text = get("demo-text");
  const playButton = get<HTMLButtonElement>("demo-play");
  /** Changes with each start and each stop, so that what was waiting gives up. */
  let turn = 0;
  let current = 0;
  let isPlaying = false;

  const buttons = demoSteps.map((step, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", `Paso ${index + 1} de ${demoSteps.length}: ${step.text}`);
    button.style.setProperty("--seconds", `${(step.designs.length - 1) * paceOf(step) + HOLD}s`);
    button.addEventListener("click", () => void open(index));
    return button;
  });
  get("demo-steps").replaceChildren(...buttons);

  const refresh = () => {
    get("demo").classList.toggle("is-playing", isPlaying);
    playButton.setAttribute("aria-label", isPlaying ? "Parar la demostración" : "Ver la demostración");
    buttons.forEach((button, index) => {
      button.classList.toggle("is-done", index < current || (index === current && !isPlaying));
      if (index === current) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    });
  };
  const wait = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

  /** Shows a step. Returns whether nothing else was asked for meanwhile. */
  const run = async (index: number, mine: number) => {
    const step = demoSteps[index]!;
    current = index;
    text.textContent = step.text;
    refresh();
    setView(step.view);
    setTime(step.time);
    for (const [count, design] of step.designs.entries()) {
      if (count) await wait(paceOf(step));
      if (mine !== turn) return false;
      await show(design);
    }
    return mine === turn;
  };
  const open = async (index: number) => {
    isPlaying = false;
    await run(index, ++turn);
  };
  const play = async (from = 0) => {
    const mine = ++turn;
    isPlaying = true;
    for (let index = from; index < demoSteps.length; index++) {
      if (!(await run(index, mine))) return;
      await wait(HOLD);
      if (mine !== turn) return;
    }
    isPlaying = false;
    refresh();
  };
  const stop = () => {
    turn++;
    isPlaying = false;
    refresh();
  };

  playButton.addEventListener("click", () => {
    if (isPlaying) stop();
    else void play(current === demoSteps.length - 1 ? 0 : current);
  });

  return {
    /** From the start, or already furnished for whoever prefers no movement. */
    start: () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? open(3) : play()),
    stop,
  };
};
