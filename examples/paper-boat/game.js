/**
 * Paper Boat: a small game that is nothing to do with Holobiont. It is drawn with a plain canvas, has its own rules, and
 * is complete by itself. If somebody gives it a code, it also feels the weather of one Holobiont world.
 *
 * Hold the left or right half of the screen to lean the boat that way. Stay off the stones.
 */
import { listen } from './holobiont-sdk.js';

const canvas = document.getElementById('stream');
const pen = canvas.getContext('2d');
const word = document.getElementById('word');

const boat = { x: 0, lean: 0, hop: 0 };
let stones = [];
let far = 0;
let best = 0;
/** What the weather is doing here. Each fades by itself, so if nothing more ever arrives the stream goes back to normal. */
const weather = { light: 0, water: 0, soil: 0, warmth: 0 };
/** What one grain is worth in this game. Holobiont has no say in it. */
const WORTH = { light: 0.25, water: 0.2, soil: 0.25, warmth: 0.3 };
const SAYS = {
  light: 'A light, somewhere',
  water: 'The stream is rising',
  soil: 'Muddy water',
  warmth: 'Warm air',
};

function feel({ kind, grains }) {
  weather[kind] = Math.min(1, weather[kind] + grains * WORTH[kind]);
  word.textContent = SAYS[kind];
}

function step(seconds) {
  for (const kind of Object.keys(weather)) weather[kind] = Math.max(0, weather[kind] - seconds * 0.18);
  const speed = 90 + Math.min(far / 20, 70) + weather.water * 50;
  far += (speed * seconds) / 20;
  boat.x = Math.max(-1, Math.min(1, boat.x + boat.lean * seconds * 1.5));
  // Warm air lifts the paper clear of the water.
  boat.hop += ((weather.warmth > 0.25 ? 1 : 0) - boat.hop) * Math.min(1, seconds * 5);
  for (const stone of stones) stone.y += speed * seconds;
  stones = stones.filter(({ y }) => y < 1000);
  const last = Math.min(...stones.map(({ y }) => y), 400);
  if (last > 0) stones.push({ x: Math.random() * 1.8 - 0.9, y: last - 170, r: 22 + Math.random() * 16 });
  const hit = stones.some(
    ({ x, y, r }) => Math.hypot((x - boat.x) * 150, y - 560) < r + 12 && boat.hop < 0.5,
  );
  if (!hit) return;
  best = Math.max(best, far);
  word.textContent = `Sunk at ${Math.floor(far)} m. Best ${Math.floor(best)} m`;
  far = 0;
  stones = [];
}

function draw(time) {
  const { clientWidth: width, clientHeight: height } = canvas;
  const sharp = Math.min(devicePixelRatio, 2);
  if (canvas.width !== Math.round(width * sharp)) {
    canvas.width = Math.round(width * sharp);
    canvas.height = Math.round(height * sharp);
  }
  const scale = height / 800;
  pen.setTransform(scale * sharp, 0, 0, scale * sharp, (width / 2) * sharp, 0);
  pen.fillStyle = '#f3ead8';
  pen.fillRect(-1000, 0, 2000, 800);
  const mud = weather.soil * 60;
  pen.fillStyle = `rgb(${150 + mud}, ${190 - mud * 0.4}, ${196 - mud * 1.6})`;
  const wide = 185 + weather.water * 26;
  pen.fillRect(-wide, 0, wide * 2, 800);
  pen.strokeStyle = 'rgb(255 255 255 / 60%)';
  for (let i = 0; i < 9; i++) {
    const y = (i * 97 + far * 20) % 860;
    pen.beginPath();
    pen.moveTo(-130 + ((i * 71) % 220), y);
    pen.lineTo(-90 + ((i * 71) % 220), y);
    pen.stroke();
  }
  for (const { x, y, r } of stones) {
    pen.fillStyle = '#6d675c';
    pen.beginPath();
    pen.arc(x * 150, y, r, 0, Math.PI * 2);
    pen.fill();
    if (weather.light === 0) continue;
    pen.strokeStyle = `rgb(255 190 70 / ${weather.light * 100}%)`;
    pen.lineWidth = 5;
    pen.stroke();
    pen.lineWidth = 1;
  }
  pen.save();
  pen.translate(boat.x * 150, 560 - boat.hop * 26 + Math.sin(time / 300) * 3);
  pen.rotate(boat.lean * 0.25);
  pen.scale(1 + boat.hop * 0.25, 1 + boat.hop * 0.25);
  pen.fillStyle = '#fffdf6';
  pen.strokeStyle = '#33312c';
  pen.beginPath();
  for (const [x, y] of [
    [-26, 0],
    [26, 0],
    [15, 17],
    [-15, 17],
  ])
    pen.lineTo(x, y);
  pen.closePath();
  pen.moveTo(0, -28);
  pen.lineTo(15, 0);
  pen.lineTo(-15, 0);
  pen.closePath();
  pen.fill();
  pen.stroke();
  pen.restore();
  document.getElementById('far').textContent = `${Math.floor(far)} m`;
}

canvas.addEventListener('pointerdown', ({ clientX }) => (boat.lean = clientX < innerWidth / 2 ? -1 : 1));
for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => (boat.lean = 0));

let feed = null;
document.getElementById('link').addEventListener('submit', (event) => {
  event.preventDefault();
  feed?.stop();
  const code = document.getElementById('code').value.trim();
  // The server to listen to can be changed for testing. Nothing else about the link is this game's business.
  const server = new URLSearchParams(location.search).get('server') ?? 'https://holobiont.onrender.com/';
  feed = code ? listen({ server, code, onEffect: feel }) : null;
  word.textContent = code ? 'Listening' : '';
});

let before = performance.now();
requestAnimationFrame(function turn(now) {
  step(Math.min(0.05, (now - before) / 1000));
  before = now;
  draw(now);
  requestAnimationFrame(turn);
});
Object.assign(globalThis, { paperBoat: { weather, boat } });
