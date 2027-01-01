import { tideFamily, type Point } from '@holobiont/rules';
import { balance, BEDS, flowsOver } from '@holobiont/simulation';
import * as THREE from 'three';
import type { Guide } from '../scene/guide';
import { COLOUR } from '../scene/kit';
import { Stage, type Frame } from '../scene/screen';
import { Bubbles, buildCorals } from './bubbles';
import { CurrentView } from './current';
import { follow, Snow, still } from './drift';
import { DragGuide } from './guide';
import { Homes } from './homes';
import { KelpBed } from './kelp';
import { School } from './school';
import type { ReefSession } from './session';
import { REEF_FOG, ReefWater } from './water';
import { buildFloor, Diver, Intake, Trap, Vents } from './works';

/** The part of the reef that must always be on screen, in world units. */
const VIEW = { width: 50, bottom: 5, top: 60 };
const DISTANCE = 96;

/** Looks straight into the reef from the side, as if through the wall of a tank. */
export class ReefStage extends Stage {
  protected readonly surface = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private readonly water = new ReefWater();
  private readonly homes = new Homes();
  private readonly beds = BEDS.map((bed) => new KelpBed(bed));
  private readonly bubbles = new Bubbles();
  private readonly current = new CurrentView();
  private readonly intake = new Intake();
  private readonly diver = new Diver();
  private readonly vents = new Vents();
  private readonly trap = new Trap();
  private readonly snow = new Snow();
  private readonly school = new School();
  private readonly push = still();
  private readonly embers = new THREE.PointLight(COLOUR.ember, 0, 34);
  private readonly guide = new DragGuide();
  private corals = new THREE.Group();
  private tide = '';

  constructor() {
    super();
    this.scene.background = new THREE.Color(COLOUR.deep);
    this.scene.fog = REEF_FOG;
    const day = new THREE.DirectionalLight(0xa8e2ea, 2.1);
    day.position.set(-18, 80, 34);
    this.embers.position.set(0, 11, 2);
    this.scene.add(new THREE.HemisphereLight(0x7fb4d8, 0x1a1c40, 1.7), day, this.embers);
    this.scene.add(
      this.water.group,
      buildFloor(),
      this.vents.group,
      this.trap.group,
      this.intake.group,
      this.homes.group,
      ...this.beds.map(({ group }) => group),
      this.corals,
      this.bubbles.group,
      this.diver.group,
      this.snow.points,
      this.school.mesh,
      this.current.group,
      this.guide.group,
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
    camera.position.set(0, middle + 5, DISTANCE);
    camera.lookAt(0, middle, 0);
    camera.updateMatrixWorld();
    // Centre the reef in the space between the header and the controls.
    camera.setViewOffset(width, height, 0, height / 2 - top - free / 2, width, height);
  }

  draw(session: ReefSession, guide: Guide | null, milliseconds: number): void {
    const delta = this.tick(milliseconds);
    const { state, previous, phase, drawn } = session;
    if (state.tideName !== this.tide) {
      this.tide = state.tideName;
      this.scene.remove(this.corals);
      this.corals.traverse((node) => node instanceof THREE.Mesh && node.geometry.dispose());
      this.corals = buildCorals(state);
      this.scene.add(this.corals);
    }
    this.water.update(state, delta, this.time);
    follow(this.push, state.current, delta);
    this.snow.update(this.push, this.water.brown, this.time);
    this.school.update(state, this.push, delta, this.time);
    // The rock around the spring glows with the warmth that is really left in it.
    const warmth = balance(state.ledger, 'heat', 'spring') / tideFamily.reef.spring.capacity;
    this.embers.intensity += (170 * warmth - this.embers.intensity) * (1 - Math.exp(-delta * 3));
    this.homes.update(state, delta, this.time);
    for (const bed of this.beds) bed.update(state, this.push, delta, this.time);
    this.bubbles.update(previous, state, phase, delta, this.time);
    this.current.update(drawn ?? state.current, drawn ? session.able : true, delta, this.time);
    this.intake.update(state, this.time);
    this.diver.update(state, delta, this.time);
    this.vents.update(state, delta, this.time);
    this.trap.update(state, this.time);
    // The drag to make steps aside while the hand is already moving that bubble.
    const [first] = state.bubbles;
    const following = drawn && first && flowsOver(drawn, first, tideFamily.reef.current.halfWidth);
    this.guide.update(following ? null : guide, this.time);
  }
}
