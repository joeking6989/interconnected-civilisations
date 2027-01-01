import { tideFamily, type Point } from '@holobiont/rules';
import { skyInPlay } from '@holobiont/simulation';
import * as THREE from 'three';
import type { Guide } from '../scene/guide';
import { upright } from '../scene/kit';
import { Stage, type Frame } from '../scene/screen';
import { FarSky, WarmAir, Wisps } from './air';
import { Gardens, Thunder } from './gardens';
import { Beacon, RaftView } from './raft';
import type { SkySession } from './session';

const VIEW = { width: 46, bottom: -3, top: tideFamily.sky.ceiling / 20 + 3 };
const DISTANCE = 96;

/** Looks across the sky from the side, with the whole climb from cloud to stars in view. */
export class SkyStage extends Stage {
  protected readonly surface = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private readonly far = new FarSky();
  private readonly wisps = new Wisps();
  private readonly warm = new WarmAir();
  private readonly gardens = new Gardens();
  private readonly thunder = new Thunder();
  private readonly raft = new RaftView();
  private readonly beacon = new Beacon();

  constructor() {
    super();
    const dusk = new THREE.DirectionalLight(0xffb48a, 2.2);
    dusk.position.set(-30, 6, 40);
    const moon = new THREE.DirectionalLight(0x9fb4ff, 1.1);
    moon.position.set(22, 60, 30);
    this.scene.add(new THREE.HemisphereLight(0x8a86c8, 0x7a3a34, 1.5), dusk, moon);
    this.scene.add(
      this.far.group,
      this.wisps.mesh,
      this.warm.points,
      this.gardens.group,
      this.thunder.group,
      this.raft.group,
      this.beacon.sprite,
    );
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

  draw(session: SkySession, guide: Guide | null, milliseconds: number): void {
    const delta = this.tick(milliseconds);
    const { state, previous, phase } = session;
    this.thunder.update(state, skyInPlay(state, 'thunder'), delta, this.time);
    this.far.update(state, this.thunder.flash, delta, this.time);
    this.wisps.update(state, delta);
    this.warm.update(state, delta, this.time);
    this.gardens.update(state, delta, this.time);
    this.raft.update(previous, state, phase, session.touch !== null && session.able, delta, this.time);
    this.beacon.update(guide && upright(guide.target), this.time);
  }
}
