import { tideFamily, type Point } from '@holobiont/rules';
import { balance, beamLanding, BOATS, shoals, type CoastView } from '@holobiont/simulation';
import * as THREE from 'three';
import { GuideView, type Guide } from '../scene/guide';
import { Stage, type Frame } from '../scene/screen';
import { BankView } from './bank';
import { Beam } from './beam';
import { BoatView } from './boat';
import { Folk } from './folk';
import { CHIMNEYS, Harbour, LENS } from './harbour';
import type { CoastSession } from './session';
import { COLOUR, glow, SCALE, setWetness, toWorld } from '../scene/kit';
import { Rain } from './rain';
import { buildShoals, buildWreck } from './rocks';
import { buildHeadlands, buildSky } from './sky';
import { Smoke } from './smoke';
import { lightUniforms, Water } from './water';

const law = tideFamily.coast;

const MOONLIGHT = 1.9;
const SKYLIGHT = 1.5;

/** Looks down over the lighthouse and out to sea. */
export class CoastStage extends Stage {
  protected readonly surface = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly water = new Water();
  private readonly harbour = new Harbour();
  private readonly bank = new BankView();
  private readonly beam = new Beam(LENS);
  private readonly rain = new Rain();
  private readonly folk = new Folk();
  private readonly steam = { at: [LENS.x, LENS.y + 0.9, LENS.z] as const, strength: 0 };
  private readonly hearths = CHIMNEYS.map(({ home, at }) => ({ home, at, strength: 1 }));
  private readonly smoke = new Smoke([...this.hearths, this.steam]);
  private readonly sky = buildSky();
  private readonly guide = new GuideView();
  private readonly boats = BOATS.map((name) => new BoatView(name));
  private readonly marker: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly scout = glow(COLOUR.amber, 3.4, 0);
  private rocks = new THREE.Group();
  private tide = '';
  private wet = 0;
  private brown = 0;
  private gloom = 0;
  private readonly moon = new THREE.DirectionalLight(0xa9c8d6, MOONLIGHT);
  private readonly skylight = new THREE.HemisphereLight(0x8fb0bd, 0x2a2420, SKYLIGHT);

  constructor() {
    super();
    this.scene.fog = new THREE.Fog(COLOUR.fog, 95, 190);

    const { moon } = this;
    moon.position.set(-26, 42, -24);
    moon.target.position.set(-2, 0, 0);
    moon.castShadow = true;
    moon.shadow.mapSize.set(1024, 1024);
    moon.shadow.bias = -0.002;
    Object.assign(moon.shadow.camera, { left: -34, right: 34, top: 26, bottom: -26, far: 120 });
    this.scene.add(this.skylight, moon, moon.target);

    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.93, 1, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: COLOUR.lamp, transparent: true, depthWrite: false }),
    );
    this.marker.renderOrder = 6;
    const wreck = buildWreck();
    this.scout.position.copy(wreck.position).add(new THREE.Vector3(-2.6, 1.4, 1.6));

    this.scene.add(
      this.sky,
      this.water.group,
      this.harbour.group,
      this.folk.group,
      this.smoke.points,
      this.bank.group,
      this.beam.group,
      this.rain.lines,
      this.rocks,
      this.guide.group,
    );
    this.scene.add(buildHeadlands(), wreck, this.scout, this.marker);
    for (const boat of this.boats) this.scene.add(boat.group, boat.trail);
  }

  protected toRules({ x, z }: THREE.Vector3): Point {
    return { x, y: -z };
  }

  /** Fits the outer buoys, both deep channels and the whole town into the space the controls leave free. */
  protected pose({ width, height, top, bottom }: Frame): void {
    const { camera } = this;
    const free = Math.max(120, height - top - bottom);
    const screenY = (place: THREE.Vector3) => (0.5 - place.project(camera).y / 2) * height;
    let townEdge = 0;
    /** Points the camera and returns how tall the sea and town are on screen. */
    const look = (tilt: number, widen = 0) => {
      const target = new THREE.Vector3(0, 0, -25);
      const angle = THREE.MathUtils.degToRad(37 + tilt * 15);
      const distance = 78;
      camera.position.set(0, Math.sin(angle) * distance, target.z + Math.cos(angle) * distance);
      camera.lookAt(target);
      const across = 2 * Math.atan(29.5 / distance / camera.aspect);
      camera.fov = Math.max(34, THREE.MathUtils.radToDeg(across)) + widen;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      townEdge = screenY(new THREE.Vector3(0, 0, 6));
      return townEdge - screenY(new THREE.Vector3(0, 6, -55));
    };
    // A tall screen looks down more steeply, so the sea fills it. A short one looks flatter, then wider.
    let tilt = 1;
    while (tilt > 0 && look(tilt) > free) tilt -= 0.05;
    if (tilt <= 0) for (let widen = 0; widen < 50 && look(0, widen) > free; widen++);
    // Rest the near edge of the town on the top of the controls.
    camera.setViewOffset(width, height, 0, townEdge - (height - bottom), width, height);
  }

  boatPlace(index: number): THREE.Vector3 {
    return (this.boats[index] as BoatView).group.position.clone();
  }

  /** Where the first lesson's ring is now, for its label. */
  get guideTarget(): THREE.Vector3 {
    return this.guide.target.clone();
  }

  draw(session: CoastSession, guide: Guide | null, milliseconds: number): void {
    const delta = this.tick(milliseconds);
    const { state, previous, mode, aim } = session;
    this.setTide(state);

    const shining = session.shining;
    const target = aim ?? state.lens.aim;
    const landing = beamLanding(target, mode, state.lens.salt);
    const radius = law.lens[mode].sight / SCALE;
    const heat = balance(state.ledger, 'heat', 'lens') / law.lens.heatLimit;
    const place = toWorld(landing);

    lightUniforms.time.value = this.time;
    this.beam.update(delta, place, radius, shining, heat);
    this.harbour.update(state, delta, this.time, place, shining);
    this.boats.forEach((boat, i) => {
      const at = state.boats[BOATS[i] as (typeof BOATS)[number]];
      const near = Math.hypot(at.x - landing.x, at.y - landing.y) <= law.lens[mode].sight;
      boat.update(previous, state, session.phase, this.time, delta, shining && near ? 1 : 0);
    });

    // The ring shows exactly how far a helmsman can see this light, and dims while the lens recovers.
    this.marker.visible = aim !== null;
    this.marker.position.copy(place).setY(0.45);
    this.marker.scale.setScalar(radius);
    this.marker.material.opacity = shining ? 0.5 : 0.22;

    this.folk.update(state, delta, this.time);
    for (const hearth of this.hearths) hearth.strength = this.harbour.warmth(hearth.home);
    // The lens steams once it is nearly too hot to use.
    this.steam.strength = THREE.MathUtils.smoothstep(heat, 0.7, 1) * 1.6;
    this.smoke.update(this.time);
    this.sky.position.copy(this.camera.position);
    this.water.reflect(
      (['quay', 'lofts', 'terraces'] as const).map((name) => this.harbour.warmth(name)),
      this.boats.map(({ group }) => group),
    );

    this.guide.update(guide, delta, this.time);
    // The river storm sits over the west and only drizzles on the town.
    const { storming, runningBrown } = state.bank;
    const west = state.raining.west + Number(storming) * 1.5;
    const east = state.raining.east + Number(storming) * 0.35;
    const raining = west + east > 0;
    this.rain.update({ west, east }, delta, this.time);
    this.bank.update(state, delta, this.time);
    this.brown += (Number(runningBrown) - this.brown) * (1 - Math.exp(-delta * (runningBrown ? 1.6 : 0.25)));
    this.water.setRiver(this.brown);
    // Storm cloud takes the moon away slowly, and gives it back slowly.
    this.gloom += (Number(storming) - this.gloom) * (1 - Math.exp(-delta * 0.9));
    this.moon.intensity = MOONLIGHT * (1 - this.gloom * 0.7);
    this.skylight.intensity = SKYLIGHT * (1 - this.gloom * 0.4);
    this.wet += ((raining ? 1 : 0) - this.wet) * (1 - Math.exp(-delta * (raining ? 1.2 : 0.12)));
    setWetness(this.wet);
    this.water.setRain(this.rain.amount);
    this.scout.material.opacity = state.scout.status === 'searching' ? 0.85 : 0;
  }

  private setTide(state: CoastView): void {
    const open = state.lesson === null;
    const tide = `${state.tideName} ${open}`;
    if (tide === this.tide) return;
    this.tide = tide;
    this.scene.remove(this.rocks);
    this.rocks.traverse((node) => node instanceof THREE.Mesh && node.geometry.dispose());
    this.rocks = buildShoals(shoals(state));
    this.scene.add(this.rocks);
    // The deep channels stay unmarked while the lessons are on. Nothing has been said about them yet.
    const silted = open ? tideFamily.tides[state.tideName].siltedBed : null;
    this.water.setTide(shoals(state), silted, open);
  }
}
