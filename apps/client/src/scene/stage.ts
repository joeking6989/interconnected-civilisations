import { tideFamily, type Point } from '@holobiont/rules';
import { balance, beamLanding, BOATS, shoals, type CoastState } from '@holobiont/simulation';
import * as THREE from 'three';
import type { Guide } from '../coach';
import type { Session } from '../session';
import { Beam } from './beam';
import { BoatView } from './boat';
import { GuideView } from './guide';
import { Harbour, LENS } from './harbour';
import { COLOUR, glow, SCALE, setWetness, toWorld } from './kit';
import { Rain } from './rain';
import { buildLandmark, buildShoals, buildWreck } from './rocks';
import { lightUniforms, Water } from './water';

const law = tideFamily.coast;
const SEA = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class Stage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(45, 1, 1, 260);
  private readonly water = new Water();
  private readonly harbour = new Harbour();
  private readonly beam = new Beam(LENS);
  private readonly rain = new Rain();
  private readonly guide = new GuideView();
  private readonly boats = BOATS.map((name) => new BoatView(name));
  private readonly marker: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly scout = glow(COLOUR.amber, 3.4, 0);
  private rocks = new THREE.Group();
  private tide = -1;
  private time = 0;
  private wet = 0;
  private slowFrames = 0;
  private covered = { top: 0, bottom: 0 };
  private pixelRatio = Math.min(devicePixelRatio, 2);

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    this.renderer.shadowMap.enabled = true;
    // The town never moves, so its shadows are drawn once.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.scene.background = new THREE.Color(COLOUR.night);
    this.scene.fog = new THREE.Fog(COLOUR.fog, 95, 190);

    const moon = new THREE.DirectionalLight(0xa9c8d6, 1.9);
    moon.position.set(-26, 42, -24);
    moon.target.position.set(-2, 0, 0);
    moon.castShadow = true;
    moon.shadow.mapSize.set(1024, 1024);
    moon.shadow.bias = -0.002;
    Object.assign(moon.shadow.camera, { left: -34, right: 34, top: 26, bottom: -26, far: 120 });
    this.scene.add(new THREE.HemisphereLight(0x8fb0bd, 0x2a2420, 1.5), moon, moon.target);

    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.93, 1, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: COLOUR.lamp, transparent: true, depthWrite: false }),
    );
    this.marker.renderOrder = 6;
    const wreck = buildWreck();
    this.scout.position.copy(wreck.position).add(new THREE.Vector3(-2.6, 1.4, 1.6));

    this.scene.add(
      this.water.group,
      this.harbour.group,
      this.beam.group,
      this.rain.lines,
      this.rocks,
      this.guide.group,
    );
    this.scene.add(buildLandmark(), wreck, this.scout, this.marker);
    for (const boat of this.boats) this.scene.add(boat.group, boat.trail);
    this.resize();
  }

  /** Tells the stage how much of the screen the header and the controls cover, in CSS pixels. */
  frame(top: number, bottom: number): void {
    if (top === this.covered.top && bottom === this.covered.bottom) return;
    this.covered = { top, bottom };
    this.resize();
  }

  /** Fits the outer buoys, both deep channels and the whole town into the space the controls leave free. */
  resize(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const { camera } = this;
    const aspect = width / Math.max(1, height);
    const free = Math.max(120, height - this.covered.top - this.covered.bottom);
    camera.aspect = aspect;
    camera.clearViewOffset();

    const screenY = (place: THREE.Vector3) => (0.5 - place.project(camera).y / 2) * height;
    let townEdge = 0;
    /** Points the camera and returns how tall the sea and town are on screen. */
    const pose = (tilt: number, widen = 0) => {
      const target = new THREE.Vector3(0, 0, -25);
      const angle = THREE.MathUtils.degToRad(37 + tilt * 15);
      const distance = 78;
      camera.position.set(0, Math.sin(angle) * distance, target.z + Math.cos(angle) * distance);
      camera.lookAt(target);
      const across = 2 * Math.atan(29.5 / distance / aspect);
      camera.fov = Math.max(34, THREE.MathUtils.radToDeg(across)) + widen;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      townEdge = screenY(new THREE.Vector3(0, 0, 6));
      return townEdge - screenY(new THREE.Vector3(0, 6, -55));
    };
    // A tall screen looks down more steeply, so the sea fills it. A short one looks flatter, then wider.
    let tilt = 1;
    while (tilt > 0 && pose(tilt) > free) tilt -= 0.05;
    if (tilt <= 0) for (let widen = 0; widen < 50 && pose(0, widen) > free; widen++);
    // Rest the near edge of the town on the top of the controls.
    camera.setViewOffset(width, height, 0, townEdge - (height - this.covered.bottom), width, height);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(width, height, false);
  }

  /** The point on the water under a screen position, in rule units. */
  pick(clientX: number, clientY: number): Point | null {
    const box = this.canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2(
      ((clientX - box.left) / box.width) * 2 - 1,
      1 - ((clientY - box.top) / box.height) * 2,
    );
    ray.setFromCamera(ndc, this.camera);
    const hit = ray.ray.intersectPlane(SEA, new THREE.Vector3());
    if (!hit) return null;
    const clamp = (n: number) => Math.round(THREE.MathUtils.clamp(n * SCALE, -2000, 2000));
    return { x: clamp(hit.x), y: clamp(-hit.z) };
  }

  /** Where a place in the world appears on screen, in CSS pixels. */
  project(place: THREE.Vector3): { x: number; y: number } {
    const at = place.clone().project(this.camera);
    return {
      x: (at.x * 0.5 + 0.5) * this.canvas.clientWidth,
      y: (0.5 - at.y * 0.5) * this.canvas.clientHeight,
    };
  }

  boatPlace(index: number): THREE.Vector3 {
    return (this.boats[index] as BoatView).group.position.clone();
  }

  /** Where the first lesson's ring is now, for its label. */
  get guideTarget(): THREE.Vector3 {
    return this.guide.target.clone();
  }

  draw(session: Session, guide: Guide | null, milliseconds: number): void {
    const delta = Math.min(milliseconds, 100) / 1000;
    this.time += calm.matches ? delta * 0.35 : delta;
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

    this.guide.update(guide, delta, this.time);
    this.rain.update(state.raining, delta, this.time);
    this.wet +=
      ((state.raining > 0 ? 1 : 0) - this.wet) * (1 - Math.exp(-delta * (state.raining > 0 ? 1.2 : 0.12)));
    setWetness(this.wet);
    this.water.setRain(this.rain.amount);
    this.scout.material.opacity = state.scout.status === 'searching' ? 0.85 : 0;

    // Resizing clears the canvas, so it has to happen before the frame is drawn.
    this.adapt(milliseconds);
    this.renderer.render(this.scene, this.camera);
  }

  private setTide(state: CoastState): void {
    if (state.tide === this.tide) return;
    this.tide = state.tide;
    this.scene.remove(this.rocks);
    this.rocks.traverse((node) => node instanceof THREE.Mesh && node.geometry.dispose());
    this.rocks = buildShoals(shoals(state));
    this.scene.add(this.rocks);
    this.water.setTide(shoals(state), tideFamily.tides[state.tideName].siltedBed);
  }

  /** Gives up sharpness before anything that affects play. Timing and physics are never touched. */
  private adapt(milliseconds: number): void {
    this.slowFrames = milliseconds > 26 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 1);
    if (this.slowFrames < 40 || this.pixelRatio <= 0.75) return;
    this.slowFrames = 0;
    this.pixelRatio = Math.max(0.75, this.pixelRatio * 0.8);
    this.resize();
  }
}
