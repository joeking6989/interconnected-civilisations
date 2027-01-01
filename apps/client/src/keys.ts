import type { Game } from './game';

/** How fast the marker crosses the screen, in CSS pixels a second. */
const PACE = 260;
const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * Plays every world without a pointer. The arrow keys move a marker over the world, and holding the space bar does what a
 * finger held there would do, dragging included.
 */
export class Keys {
  private readonly marker = document.getElementById('marker') as HTMLElement;
  private readonly held = new Set<string>();
  private at: { x: number; y: number } | null = null;
  private pressing = false;

  constructor(
    private readonly game: Game,
    canvas: HTMLCanvasElement,
  ) {
    canvas.addEventListener('keydown', (event) => {
      if (event.key !== ' ' && !(event.key in ARROWS)) return;
      event.preventDefault();
      if (event.repeat) return;
      this.at ??= { x: innerWidth / 2, y: innerHeight / 2 };
      if (event.key === ' ') {
        this.pressing = true;
        game.press(this.at.x, this.at.y);
      } else this.held.add(event.key);
    });
    canvas.addEventListener('keyup', ({ key }) => {
      this.held.delete(key);
      if (key === ' ') this.letGo();
    });
    canvas.addEventListener('blur', () => {
      this.held.clear();
      this.letGo();
      this.at = null;
      this.marker.hidden = true;
    });
  }

  private letGo(): void {
    if (this.pressing) this.game.lift();
    this.pressing = false;
  }

  update(milliseconds: number): void {
    const { at, marker, held } = this;
    if (!at) return;
    marker.hidden = false;
    for (const key of held) {
      const [x, y] = ARROWS[key] ?? [0, 0];
      const step = (PACE * Math.min(milliseconds, 100)) / 1000;
      at.x = Math.max(0, Math.min(innerWidth, at.x + x * step));
      at.y = Math.max(0, Math.min(innerHeight, at.y + y * step));
    }
    if (this.pressing && held.size > 0) this.game.drag(at.x, at.y);
    marker.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -50%)`;
    marker.classList.toggle('down', this.pressing);
  }
}
