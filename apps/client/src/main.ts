import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/josefin-sans/latin-600.css';
import './style.css';
import { Sound } from './audio';
import { Hud } from './hud';
import { Stage } from './scene/stage';
import { Session } from './session';

/** Lifts the aim point clear of a thumb, so a hand never covers what it is steering. */
const THUMB_CLEARANCE = 64;

const canvas = document.getElementById('sea') as HTMLCanvasElement;
const title = document.getElementById('title') as HTMLElement;
const soundButton = document.getElementById('sound') as HTMLButtonElement;

let sound: Sound | undefined;
const seed = new URLSearchParams(location.search).get('seed') ?? crypto.randomUUID();
const session = new Session(seed, (events, refused) => {
  hud.tell(events);
  sound?.tell(events);
  refused.forEach(({ reason }) => hud.refuse(reason));
});
const stage = new Stage(canvas);
const hud = new Hud(session, stage);

let playing = false;
let last = performance.now();

function point(event: PointerEvent): void {
  const lift = event.pointerType === 'touch' ? THUMB_CLEARANCE : 0;
  session.aim = stage.pick(event.clientX, event.clientY - lift);
}

canvas.addEventListener('pointerdown', (event) => {
  if (!playing || !event.isPrimary) return;
  canvas.setPointerCapture(event.pointerId);
  point(event);
});
canvas.addEventListener('pointermove', (event) => {
  if (session.aim && event.isPrimary) point(event);
});
for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
  canvas.addEventListener(end, () => (session.aim = null));
}
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
addEventListener('resize', () => stage.resize());

// Messages come and go in the header, so only its fixed part counts towards the framing.
const header = document.getElementById('districts') as HTMLElement;
const panel = document.getElementById('panel') as HTMLElement;
const reframe = new ResizeObserver(() =>
  stage.frame(header.getBoundingClientRect().bottom, innerHeight - panel.getBoundingClientRect().top),
);
reframe.observe(header);
reframe.observe(panel);

document.getElementById('start')?.addEventListener('click', () => {
  title.classList.add('gone');
  document.body.classList.add('playing');
  playing = true;
});

function setSound(on: boolean): void {
  if (on) sound ??= new Sound();
  sound?.setPlaying(on);
  soundButton.setAttribute('aria-pressed', String(on));
  soundButton.textContent = on ? 'Sound on' : 'Sound off';
}
soundButton.addEventListener('click', () => setSound(soundButton.getAttribute('aria-pressed') !== 'true'));

document.addEventListener('visibilitychange', () => {
  session.aim = null;
  if (soundButton.getAttribute('aria-pressed') === 'true') sound?.setPlaying(!document.hidden);
});

function frame(now: number): void {
  const elapsed = now - last;
  last = now;
  if (playing) session.advance(elapsed);
  stage.draw(session, elapsed);
  hud.update();
  sound?.follow(session.state.raining, session.shining);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Lets the browser play-test read the game while developing. Stripped from real builds.
if (import.meta.env.DEV) Object.assign(window, { holobiont: { session, stage } });
