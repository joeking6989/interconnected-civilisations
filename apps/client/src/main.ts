import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/josefin-sans/latin-600.css';
import './style.css';
import { aboutPage } from './about';
import { openFrontDoor } from './front';
import { Game } from './game';
import { Keys } from './keys';
import { showMenu } from './menu';
import { currentGuide } from './remote';

const canvas = document.getElementById('sea') as HTMLCanvasElement;
const seed = new URLSearchParams(location.search).get('seed') ?? crypto.randomUUID();

/** Without 3D graphics there is no game, so say that plainly and not with an empty screen. */
function start(): Game {
  try {
    return new Game(canvas, seed);
  } catch (error) {
    showMenu(
      'This browser has 3D graphics turned off, so the game cannot be drawn. Turn on graphics acceleration in its settings, or open this page in another browser.',
      [{ title: 'Try again', press: () => location.reload() }],
    );
    throw error;
  }
}
const game = start();

canvas.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary) return;
  canvas.setPointerCapture(event.pointerId);
  // The world is touched exactly where the finger is. Lifting the point clear of the thumb looks kinder, but it
  // sent boats away from where the player was pointing.
  game.press(event.clientX, event.clientY);
});
canvas.addEventListener('pointermove', (event) => {
  if (event.isPrimary) game.drag(event.clientX, event.clientY);
});
for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
  canvas.addEventListener(end, () => game.lift());
}
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
const keys = new Keys(game, canvas);
addEventListener('resize', () => game.resize());

// Messages come and go in the header, so only its fixed part counts towards the framing.
const header = document.getElementById('goals') as HTMLElement;
const panel = document.getElementById('panel') as HTMLElement;
const reframe = new ResizeObserver(() =>
  game.frame(header.getBoundingClientRect().bottom, innerHeight - panel.getBoundingClientRect().top),
);
reframe.observe(header);
reframe.observe(panel);

openFrontDoor(game);
document.getElementById('about')?.addEventListener('click', () => game.showPage('About', aboutPage()));
void currentGuide().then((guide) => guide && game.adopt(guide));

const soundButton = document.getElementById('sound') as HTMLButtonElement;
const soundIsOn = () => soundButton.getAttribute('aria-pressed') === 'true';
soundButton.addEventListener('click', () => {
  const on = !soundIsOn();
  game.setSound(on);
  soundButton.setAttribute('aria-pressed', String(on));
  soundButton.textContent = on ? 'Sound on' : 'Sound off';
});
document.addEventListener('visibilitychange', () => {
  game.lift();
  if (soundIsOn()) game.setSound(!document.hidden);
});

let last = performance.now();
function frame(now: number): void {
  const elapsed = now - last;
  last = now;
  keys.update(elapsed);
  game.update(elapsed);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Lets the browser play-test read the game while developing. Stripped from real builds.
if (import.meta.env.DEV) Object.assign(window, { holobiont: game });
