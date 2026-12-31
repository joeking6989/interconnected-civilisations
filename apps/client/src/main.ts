import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/josefin-sans/latin-600.css';
import './style.css';
import type { Side } from '@holobiont/simulation';
import { hasGraduated } from './coach';
import { Game } from './game';
import { hideMenu, showMenu } from './menu';

const canvas = document.getElementById('sea') as HTMLCanvasElement;
const seed = new URLSearchParams(location.search).get('seed') ?? crypto.randomUUID();
const game = new Game(canvas, seed);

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
addEventListener('resize', () => game.resize());

// Messages come and go in the header, so only its fixed part counts towards the framing.
const header = document.getElementById('goals') as HTMLElement;
const panel = document.getElementById('panel') as HTMLElement;
const reframe = new ResizeObserver(() =>
  game.frame(header.getBoundingClientRect().bottom, innerHeight - panel.getBoundingClientRect().top),
);
reframe.observe(header);
reframe.observe(panel);

const WORLDS: Record<Side, { title: string; note: string }> = {
  coast: { title: 'Keep the lighthouse', note: 'Guide the supply boats home through the fog' },
  reef: { title: 'Keep the reef', note: 'Push air down to the homes under the sea' },
};

function play(side: Side, lessons: boolean): void {
  hideMenu();
  game.playSolo(side, lessons);
}

function choose(side: Side): void {
  if (!hasGraduated(side)) return play(side, true);
  game.look(side);
  showMenu('You have already done these lessons.', [
    { title: 'Start night 1', press: () => play(side, false) },
    { title: 'Do the lessons again', press: () => play(side, true) },
    { title: 'Back', press: home },
  ]);
}

function home(): void {
  game.stop();
  showMenu('A town above the water. A town below it. Pick one and keep it alive.', [
    { ...WORLDS.coast, press: () => choose('coast') },
    { ...WORLDS.reef, press: () => choose('reef') },
    {
      title: 'Try both sides on this device',
      note: 'Swap between them and see what one does to the other',
      press: () => {
        hideMenu();
        game.playTwoSeats();
        game.say('You are playing both sides. Swap whenever you like. The other side keeps going.', 8);
      },
    },
  ]);
}
home();
document.getElementById('leave')?.addEventListener('click', home);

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
  game.update(elapsed);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Lets the browser play-test read the game while developing. Stripped from real builds.
if (import.meta.env.DEV) Object.assign(window, { holobiont: game });
