import { tideFamily, type BedName } from '@holobiont/rules';
import { balance, BEDS, TRAP_HOLDS, type ReefView } from '@holobiont/simulation';
import * as THREE from 'three';
import { reefStone } from './stone';
import { COLOUR, fuse, glow, matte, mesh, NOISE, roughen, SCALE, upright } from '../scene/kit';

const law = tideFamily.reef;
const brass = matte(COLOUR.brass, { roughness: 0.4, metalness: 0.55 });
const iron = matte(0x4a5470, { roughness: 0.6, metalness: 0.3 });
const mud = matte(COLOUR.silt);
const rock = reefStone(0x4f6194);

/** The spring's intake: a grille that visibly chokes as the clog builds. */
export class Intake {
  readonly group = new THREE.Group();
  private readonly lumps: THREE.Mesh[] = [];
  private readonly warmth = glow(COLOUR.ember, 9, 0.4);

  constructor() {
    const radius = law.intake.r / SCALE / 1.7;
    this.group.position.copy(upright(law.intake, -3));
    const pipe = this.group.position.y - 4;
    this.group.add(
      mesh(new THREE.CylinderGeometry(0.85, 1.15, pipe, 12), iron, [0, -radius - pipe / 2, 0]),
      mesh(new THREE.TorusGeometry(radius, 0.42, 8, 26), brass),
      this.warmth,
    );
    for (let i = -2; i <= 2; i++) {
      const height = 2 * Math.sqrt(radius * radius - (i * 0.95) ** 2);
      this.group.add(mesh(new THREE.BoxGeometry(0.2, height, 0.2), brass, [i * 0.95, 0, 0]));
    }
    fuse(this.group);
    for (let i = 0; i < law.spring.clogMax * 4; i++) {
      const lump = mesh(roughen(new THREE.IcosahedronGeometry(0.8, 0), 0.25, `clog-${i}`), mud, [
        Math.sin(i * 2.4) * radius * 0.62,
        Math.cos(i * 1.7) * radius * 0.6,
        0.5,
      ]);
      this.lumps.push(lump);
      this.group.add(lump);
    }
  }

  update({ clog }: ReefView, time: number): void {
    this.lumps.forEach((lump, i) => (lump.visible = i < clog * 4));
    this.warmth.material.opacity = (0.5 - clog * 0.13) * (0.85 + 0.15 * Math.sin(time * 1.7));
  }
}

export class Diver {
  readonly group = new THREE.Group();
  private readonly home = upright(law.homes.workshop, 1).add(new THREE.Vector3(0.4, -1.3, 0));
  private readonly post = upright(law.intake, 0.4).add(new THREE.Vector3(1.4, 0.6, 0));

  constructor() {
    const suit = matte(0xd8a24a);
    const visor = new THREE.MeshBasicMaterial({ color: COLOUR.air });
    this.group.add(
      mesh(new THREE.CapsuleGeometry(0.55, 1, 4, 10), suit),
      mesh(new THREE.SphereGeometry(0.72, 12, 10), brass, [0, 1.15, 0]),
      mesh(new THREE.CircleGeometry(0.42, 14), visor, [0, 1.15, 0.73]),
      mesh(new THREE.BoxGeometry(0.8, 0.95, 0.5), iron, [0, 0.15, -0.6]),
    );
    const lamp = glow(COLOUR.lamp, 4.5, 0.55);
    lamp.position.set(0, 1.2, 1);
    this.group.add(lamp);
    this.group.position.copy(this.home);
  }

  update({ diver }: ReefView, delta: number, time: number): void {
    const working = diver.status === 'working';
    const goal = working ? this.post : this.home;
    this.group.position.lerp(goal, 1 - Math.exp(-delta * (diver.status === 'swept-away' ? 1.4 : 2.6)));
    const swim = this.group.position.distanceTo(goal) > 1;
    this.group.rotation.z = swim ? Math.sin(time * 9) * 0.3 : working ? Math.sin(time * 6) * 0.16 : 0;
  }
}

/** A net on a brass hoop, hung above a bed. It sags as it fills. */
export class Trap {
  readonly group = new THREE.Group();
  private readonly load = mesh(roughen(new THREE.SphereGeometry(1, 10, 6), 0.1, 'trap-load'), mud);

  constructor() {
    const reach = (law.beds.west.r / SCALE) * 0.8;
    const net = new THREE.SphereGeometry(reach, 14, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    const twine = new THREE.MeshBasicMaterial({
      color: 0xc9b48a,
      wireframe: true,
      transparent: true,
      opacity: 0.45,
    });
    this.group.add(
      mesh(new THREE.TorusGeometry(reach, 0.2, 6, 26).rotateX(Math.PI / 2), brass),
      new THREE.Mesh(net.scale(1, 0.55, 1), twine),
      this.load,
    );
    this.load.position.y = -reach * 0.4;
  }

  update({ trap, ledger }: ReefView, time: number): void {
    this.group.visible = trap !== null;
    if (!trap) return;
    const { x, y, r } = law.beds[trap];
    this.group.position.copy(upright({ x, y: y + r + 70 })).x += Math.sin(time * 0.6) * 0.3;
    const full = balance(ledger, 'soil', 'trap') / TRAP_HOLDS;
    this.load.visible = full > 0;
    this.load.scale.set(2.6 * Math.sqrt(full), 1.1 * full, 2.2 * Math.sqrt(full));
  }
}

/** Two tall vents near the surface. Water pushed into one leaves the reef altogether. */
class Vent {
  readonly group = new THREE.Group();
  private readonly uniforms = { time: { value: 0 }, flow: { value: 0 } };
  private readonly mouth = glow(COLOUR.ember, 6, 0.2);

  constructor(readonly name: BedName) {
    const { x, y, r } = law.chimneys[name];
    const radius = r / SCALE;
    this.group.position.copy(upright({ x, y }, -4));
    const height = this.group.position.y;
    const stack = roughen(new THREE.CylinderGeometry(radius * 0.62, radius * 1.3, height, 9, 7), 0.8, name);
    this.group.add(
      mesh(stack, rock, [0, -height / 2 - 1, -2]),
      mesh(new THREE.TorusGeometry(radius * 0.72, 0.4, 7, 22).rotateX(Math.PI / 2.3), brass, [0, -0.6, 0]),
      this.mouth,
    );
    const plume = new THREE.Mesh(
      new THREE.PlaneGeometry(radius * 2, 16).translate(0, 8, 1),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          varying vec2 at;
          void main() {
            at = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float time, flow;
          varying vec2 at;
          ${NOISE}
          void main() {
            float across = abs(at.x - 0.5) * 2.0;
            float body = smoothstep(0.45 + at.y * 0.5, 0.0, across);
            float roil = fbm(vec2(at.x * 4.0, at.y * 5.0 - time * 3.2));
            gl_FragColor = vec4(1.0, 0.62, 0.4, flow * body * smoothstep(0.25, 0.75, roil) * (1.0 - at.y) * 0.9);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    plume.renderOrder = 4;
    this.group.add(plume);
  }

  update(blowing: boolean, open: boolean, delta: number, time: number): void {
    const { flow } = this.uniforms;
    this.uniforms.time.value = time;
    flow.value += (Number(blowing) - flow.value) * (1 - Math.exp(-delta * 9));
    this.mouth.material.opacity = open ? 0.16 + flow.value * 0.6 : 0;
  }
}

export class Vents {
  readonly group = new THREE.Group();
  private readonly vents = BEDS.map((name) => new Vent(name));

  constructor() {
    this.group.add(...this.vents.map(({ group }) => group));
  }

  update({ current, lesson, clog }: ReefView, delta: number, time: number): void {
    for (const vent of this.vents) {
      const { x, y, r } = law.chimneys[vent.name];
      const blowing = current !== null && Math.hypot(current.to.x - x, current.to.y - y) <= r;
      const open = lesson === null && clog < law.spring.clogMax;
      vent.update(blowing && open, open, delta, time);
    }
  }
}

/** The sea floor, with boulders that keep clear of the kelp. */
export function buildFloor(): THREE.Group {
  const group = new THREE.Group();
  const ground = new THREE.PlaneGeometry(190, 130, 60, 40).rotateX(-Math.PI / 2);
  const places = ground.getAttribute('position');
  for (let i = 0; i < places.count; i++) {
    const [x, z] = [places.getX(i), places.getZ(i)];
    places.setY(
      i,
      6.6 + Math.sin(x * 0.21) * 0.9 + Math.sin(z * 0.33 + x * 0.11) * 0.8 - Math.max(0, z) * 0.16,
    );
  }
  ground.computeVertexNormals();
  const floor = mesh(ground, reefStone(0x46527f, 0.5), [0, 0, 22]);
  group.add(floor);
  for (let i = 0; i < 16; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = i < 6 ? side * (1 + i * 1.3) : side * (22 + ((i * 3.7) % 30));
    const size = 1.2 + ((i * 1.37) % 2.1);
    const boulder = roughen(new THREE.IcosahedronGeometry(size, 1), size * 0.22, `boulder-${i}`);
    group.add(mesh(boulder, rock, [x, 6.4, -3 - ((i * 2.3) % 9)]));
  }
  return fuse(group);
}
