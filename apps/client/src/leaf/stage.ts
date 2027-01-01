import { tideFamily, type Point } from '@holobiont/rules';
import * as THREE from 'three';
import { DragGuide } from '../reef/guide';
import type { Guide } from '../scene/guide';
import { Stage, type Frame } from '../scene/screen';
import { Blade, buildBeyond } from './blade';
import { Buds, Drops } from './dew';
import type { LeafSession } from './session';

const VIEW = { width: 41, bottom: 1, top: tideFamily.leaf.blade.tip / 20 + 2 };
const DISTANCE = 96;
const LEAN = 0.15;

/** Looks straight down on one leaf from very close. */
export class LeafStage extends Stage {
  protected readonly surface = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private readonly beyond = buildBeyond();
  private readonly blade = new Blade();
  private readonly buds = new Buds();
  private readonly drops = new Drops();
  private readonly guide = new DragGuide();
  /** Everything that leans together, turning about the middle of the leaf. */
  private readonly leaf = new THREE.Group();

  constructor() {
    super();
    const lamp = new THREE.DirectionalLight(0xffe2b0, 2.4);
    lamp.position.set(-20, 40, 50);
    this.scene.add(
      new THREE.HemisphereLight(0xbfe8c8, 0x1c3320, 1.7),
      lamp,
      this.beyond.mesh,
      this.guide.group,
    );
    const middle = (VIEW.top + VIEW.bottom) / 2;
    this.leaf.position.y = middle;
    const body = new THREE.Group();
    body.position.y = -middle;
    body.add(this.blade.mesh, this.buds.group, this.drops.mesh);
    this.leaf.add(body);
    this.scene.add(this.leaf);
  }

  protected toRules({ x, y }: THREE.Vector3): Point {
    return { x, y };
  }

  protected pose({ width, height, top, bottom }: Frame): void {
    const { camera } = this;
    const free = Math.max(120, height - top - bottom);
    const scale = Math.min(width / VIEW.width, free / (VIEW.top - VIEW.bottom));
    const middle = (VIEW.top + VIEW.bottom) / 2;
    camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(height / scale / 2 / DISTANCE));
    camera.position.set(0, middle, DISTANCE);
    camera.lookAt(0, middle, 0);
    camera.updateMatrixWorld();
    camera.setViewOffset(width, height, 0, height / 2 - top - free / 2, width, height);
  }

  draw(session: LeafSession, guide: Guide | null, milliseconds: number): void {
    const delta = this.tick(milliseconds);
    const { state, previous, phase, drawn } = session;
    const ease = 1 - Math.exp(-delta * 7);
    const sway = Math.sin(this.time * 0.6) * 0.018;
    this.leaf.rotation.y += (drawn.x * LEAN + sway - this.leaf.rotation.y) * ease;
    this.leaf.rotation.x += (-drawn.y * LEAN - this.leaf.rotation.x) * ease;
    this.beyond.update(state, this.time);
    this.blade.update(state, delta, this.time);
    this.buds.update(state, delta, this.time);
    this.drops.update(previous, state, phase, this.time);
    this.guide.update(session.touch ? null : guide, this.time);
  }
}
