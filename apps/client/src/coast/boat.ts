import type { BoatName } from '@holobiont/rules';
import { balance, type CoastView } from '@holobiont/simulation';
import * as THREE from 'three';
import { COLOUR, glow, mesh, solid, toWorld } from '../scene/kit';

const WAKE = 22;
const PAINT: Record<BoatName, number> = { skiff: 0x2f6f73, ferry: COLOUR.enamelRed };
const SIZE: Record<BoatName, number> = { skiff: 1.12, ferry: 1.42 };

function hull(length: number, beam: number): THREE.BufferGeometry {
  const deck = new THREE.Shape();
  deck.moveTo(0, length * 0.58);
  deck.bezierCurveTo(beam * 0.55, length * 0.3, beam * 0.55, -length * 0.2, beam * 0.36, -length * 0.42);
  deck.lineTo(-beam * 0.36, -length * 0.42);
  deck.bezierCurveTo(-beam * 0.55, -length * 0.2, -beam * 0.55, length * 0.3, 0, length * 0.58);
  const geometry = new THREE.ExtrudeGeometry(deck, { depth: 0.75, bevelEnabled: false, curveSegments: 6 });
  geometry.rotateX(-Math.PI / 2);
  // Narrow the bottom so it sits in the water like a boat and not a plank.
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    if (positions.getY(i) < 0.1) positions.setXYZ(i, positions.getX(i) * 0.55, 0, positions.getZ(i) * 0.8);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** A sail with belly in it. */
function sail(width: number, height: number): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(width, height, 5, 6);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const across = positions.getX(i) / width + 0.5;
    const up = positions.getY(i) / height + 0.5;
    positions.setXYZ(
      i,
      positions.getX(i) * (1 - up * 0.62) - up * width * 0.12,
      positions.getY(i),
      Math.sin(across * Math.PI) * (1 - up * 0.5) * 0.65,
    );
  }
  geometry.computeVertexNormals();
  return geometry;
}

export class BoatView {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly crates: THREE.Mesh[] = [];
  private readonly lantern = glow(COLOUR.amber, 3.2, 0.9);
  private readonly canvas = solid(COLOUR.canvas, {
    side: THREE.DoubleSide,
    emissive: COLOUR.lamp,
    emissiveIntensity: 0,
  });
  private readonly wake: THREE.InstancedMesh;
  private readonly foam: { x: number; z: number; age: number }[] = [];
  private sinceFoam = 0;
  private tilt = 0;

  constructor(private readonly name: BoatName) {
    const wood = solid(COLOUR.timber);
    const painted = solid(PAINT[name], { roughness: 0.45 });
    const trim = mesh(hull(4.5, 2.05), solid(COLOUR.enamel), [0, 0.52, 0]);
    trim.scale.y = 0.35;
    const deck = mesh(hull(4.2, 1.7), wood, [0, 0.62, 0]);
    deck.scale.y = 0.25;
    this.body.add(mesh(hull(4.4, 2), painted), trim, deck);
    this.body.add(mesh(new THREE.CylinderGeometry(0.07, 0.1, 5, 6), wood, [0, 3, -0.4]));
    const main = mesh(sail(2.9, 3.7), this.canvas, [0.2, 3.35, 0.3]);
    main.rotation.y = 0.75;
    this.body.add(main);
    if (name === 'ferry') {
      this.body.add(mesh(new THREE.BoxGeometry(1.05, 0.8, 1.1), solid(COLOUR.enamel), [0, 1.2, 1.2]));
    }
    for (const z of [-1.15, 0.45]) {
      const crate = mesh(new THREE.BoxGeometry(0.68, 0.62, 0.68), solid(0xa87b45), [0, 1.1, z]);
      crate.rotation.y = z;
      this.crates.push(crate);
      this.body.add(crate);
    }
    // The helmsman: a coat, a head and a yellow sou'wester.
    this.body.add(
      mesh(new THREE.ConeGeometry(0.28, 0.95, 6), solid(0xc99a2e), [0.35, 1.25, 1.55]),
      mesh(new THREE.SphereGeometry(0.17, 6, 5), solid(0xb98464), [0.35, 1.78, 1.55]),
      mesh(new THREE.ConeGeometry(0.29, 0.22, 7), solid(0xc99a2e), [0.35, 1.95, 1.55]),
    );
    this.lantern.position.set(0, 1.9, -1.9);
    this.body.add(this.lantern);
    this.body.scale.setScalar(SIZE[name]);
    this.group.add(this.body);

    this.wake = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.5, 8).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x9fb8b4, transparent: true, opacity: 0.3, depthWrite: false }),
      WAKE,
    );
    this.wake.frustumCulled = false;
  }

  /** Added to the scene root, because foam stays where it was made. */
  get trail(): THREE.Object3D {
    return this.wake;
  }

  update(before: CoastView, now: CoastView, phase: number, time: number, delta: number, lit: number): void {
    const from = before.boats[this.name];
    const boat = now.boats[this.name];
    const jumped = before.tide !== now.tide;
    // A holed ferry waits at her buoy, low in the water, where everyone can see why she isn't coming.
    const holed = this.name === 'ferry' && now.holed;
    const waiting = boat.status === 'waiting' && !holed;
    this.group.visible = !waiting && !(boat.status === 'moored' && jumped);
    const place = toWorld(jumped ? boat : from).lerp(toWorld(boat), phase);

    if (boat.status === 'moored') {
      // Tie up inside the wall, out of the way of the next arrival.
      const berth =
        this.name === 'skiff' ? new THREE.Vector3(-2.6, 0, -4.4) : new THREE.Vector3(2.4, 0, -4.8);
      place.copy(this.group.position).lerp(berth, 1 - Math.exp(-delta * 1.4));
    }
    this.group.position.copy(place);

    const course = Math.atan2(-boat.heading.x, boat.heading.y) + (boat.status === 'moored' ? 0.5 : 0);
    const turn = Math.atan2(
      Math.sin(course - this.group.rotation.y),
      Math.cos(course - this.group.rotation.y),
    );
    this.group.rotation.y += turn * (1 - Math.exp(-delta * 2.6));

    const aground = boat.status === 'grounded';
    this.tilt += ((aground ? 0.42 : holed ? 0.2 : 0) - this.tilt) * (1 - Math.exp(-delta * 5));
    const freeing = aground ? (boat.freed / 6) * Math.sin(time * 16) * 0.05 : 0;
    this.body.rotation.z = this.tilt + freeing + Math.sin(time * 1.3 + this.name.length) * 0.05 - turn * 0.18;
    this.body.rotation.x = Math.sin(time * 1.7) * 0.045;
    this.body.position.y = (holed ? -0.5 : -0.18) + Math.sin(time * 1.5 + this.name.length) * 0.09;

    this.crates.forEach((crate, i) => (crate.visible = i < balance(now.ledger, 'cargo', this.name)));
    this.canvas.emissiveIntensity = lit * 0.55;
    this.lantern.material.opacity = 0.75 + Math.sin(time * 5) * 0.06;
    this.updateWake(boat.status === 'underway' && boat.course !== null, delta);
  }

  private updateWake(moving: boolean, delta: number): void {
    this.sinceFoam += delta;
    if (moving && this.sinceFoam > 0.16) {
      this.sinceFoam = 0;
      const stern = new THREE.Vector3(0, 0, 2).applyEuler(this.group.rotation).add(this.group.position);
      this.foam.unshift({ x: stern.x, z: stern.z, age: 0 });
      this.foam.length = Math.min(this.foam.length, WAKE);
    }
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < WAKE; i++) {
      const puff = this.foam[i];
      if (puff) puff.age += delta;
      const size = puff ? Math.max(0, 1 - puff.age / 3.4) * (0.6 + puff.age * 1.1) : 0;
      matrix.makeScale(size, 1, size).setPosition(puff?.x ?? 0, 0.32, puff?.z ?? 0);
      this.wake.setMatrixAt(i, matrix);
    }
    this.wake.instanceMatrix.needsUpdate = true;
  }
}
