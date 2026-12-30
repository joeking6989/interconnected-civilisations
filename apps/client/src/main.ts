import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/josefin-sans/latin-600.css';
import './style.css';
import { Sound } from './audio';
import { Coach, hasGraduated } from './coach';
import { Hud } from './hud';
import { Stage } from './scene/stage';
import { Session } from './session';

const canvas = document.getElementById('sea') as HTMLCanvasElement;
const title = document.getElementById('title') as HTMLElement;
const soundButton = document.getElementById('sound') as HTMLButtonElement;

let sound: Sound | undefined;
const seed = new URLSearchParams(location.search).get('seed') ?? crypto.randomUUID();
const session = new Session(seed, (events, refused) => {
  hud.tell(events);
  coach.tell(events);
  if (session.paused) hud.hush();
  sound?.tell(events);
  refused.forEach(({ reason }) => hud.refuse(reason));
});
const stage = new Stage(canvas);
const coach = new Coach(session);
const hud = new Hud(session, stage, coach);

let playing = false;
let last = performance.now();

function point(event: PointerEvent): void {
  // The light lands exactly where the finger is. Lifting it clear of the thumb looks kinder, but far out at sea a
  // few pixels are a long way, and it sent boats away from where the player was pointing.
  session.aim = stage.pick(event.clientX, event.clientY);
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
const header = document.getElementById('goals') as HTMLElement;
const panel = document.getElementById('panel') as HTMLElement;
const reframe = new ResizeObserver(() =>
  stage.frame(header.getBoundingClientRect().bottom, innerHeight - panel.getBoundingClientRect().top),
);
reframe.observe(header);
reframe.observe(panel);

function start(lessons: boolean): void {
  title.classList.add('gone');
  title.inert = true;
  document.body.classList.add('playing');
  playing = true;
  coach.begin(lessons);
}
const skip = document.getElementById('skip') as HTMLButtonElement;
skip.hidden = !hasGraduated();
skip.addEventListener('click', () => start(false));
document.getElementById('start')?.addEventListener('click', () => start(true));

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
  coach.update();
  stage.draw(session, playing ? coach.guide : null, elapsed);
  hud.update();
  sound?.follow(session.state.raining, session.shining);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Lets the browser play-test read the game while developing. Stripped from real builds.
if (import.meta.env.DEV) Object.assign(window, { holobiont: { session, stage, coach } });
