import { stream } from '@holobiont/simulation';
import type { Point } from '@holobiont/rules';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Rule units per world unit. */
export const SCALE = 20;

/** The coast lies flat: its second axis runs out to sea. */
export const toWorld = ({ x, y }: Point, height = 0) => new THREE.Vector3(x / SCALE, height, -y / SCALE);

/** The reef stands up: its second axis is height above the sea floor. */
export const upright = ({ x, y }: Point, depth = 0) => new THREE.Vector3(x / SCALE, y / SCALE, depth);

export const COLOUR = {
  night: 0x0d1a22,
  fog: 0x1d323b,
  slate: 0x34434a,
  slateDark: 0x222d33,
  salt: 0xc9cdc0,
  enamel: 0xd9d4c3,
  enamelRed: 0x9c3b2c,
  brass: 0xb98a3e,
  timber: 0x6b4c33,
  canvas: 0xd8c6a0,
  leaf: 0x5f8a4a,
  leafDry: 0x8a6d3a,
  amber: 0xffb04a,
  lamp: 0xffe2a6,
  deep: 0x0b1433,
  indigo: 0x1a2a5c,
  shoal: 0x2f7f93,
  kelp: 0x7fae4a,
  silt: 0x6d5236,
  coral: 0xe0705c,
  coralPale: 0xf0a878,
  air: 0xb9f3ea,
  ember: 0xff9a5a,
} as const;

export function matte(colour: number, options: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color: colour, roughness: 0.85, flatShading: true, ...options });
}

/** Stone and wood that darken in the rain. */
const weathered: { material: THREE.MeshStandardMaterial; dry: THREE.Color }[] = [];

export function solid(colour: number, options: THREE.MeshStandardMaterialParameters = {}) {
  const material = matte(colour, options);
  weathered.push({ material, dry: material.color.clone() });
  return material;
}

export function setWetness(wet: number): void {
  for (const { material, dry } of weathered) {
    material.color.copy(dry).multiplyScalar(1 - 0.38 * wet);
    material.roughness = 0.85 - 0.2 * wet;
  }
}

export function mesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  position: readonly [number, number, number] = [0, 0, 0],
): THREE.Mesh {
  const result = new THREE.Mesh(geometry, material);
  result.position.set(...position);
  result.castShadow = true;
  result.receiveShadow = true;
  return result;
}

/**
 * Joins everything in a group that shares a material into one mesh, so a phone draws it in one go. Only for things that
 * never move against each other. Anything in `loose` is left alone.
 */
export function fuse<Group extends THREE.Object3D>(group: Group, ...loose: readonly THREE.Object3D[]): Group {
  group.updateMatrixWorld(true);
  const back = group.matrixWorld.clone().invert();
  const parts = new Map<THREE.Material, THREE.Mesh[]>();
  const gather = (node: THREE.Object3D): void => {
    if (loose.includes(node) || !node.visible) return;
    const still = node instanceof THREE.Mesh && !(node instanceof THREE.InstancedMesh);
    if (still && !(node.material instanceof THREE.ShaderMaterial)) {
      parts.set(node.material, [...(parts.get(node.material) ?? []), node]);
    }
    node.children.forEach(gather);
  };
  gather(group);
  for (const [material, meshes] of parts) {
    if (meshes.length < 2) continue;
    const pieces = meshes.map((part) => {
      const piece = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
      for (const name of Object.keys(piece.attributes)) {
        if (name !== 'position' && name !== 'normal') piece.deleteAttribute(name);
      }
      return piece.applyMatrix4(part.matrixWorld).applyMatrix4(back);
    });
    const whole = mesh(mergeGeometries(pieces), material);
    whole.castShadow = whole.receiveShadow = meshes.some(({ castShadow }) => castShadow);
    for (const part of meshes) {
      part.geometry.dispose();
      part.removeFromParent();
    }
    group.add(whole);
  }
  return group;
}

/** Pushes vertices about so cut stone never looks machined. Shared corners move together. */
export function roughen(geometry: THREE.BufferGeometry, amount: number, seed: string): THREE.BufferGeometry {
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const corner = [positions.getX(i), positions.getY(i), positions.getZ(i)] as const;
    const draw = stream(seed, corner.map((n) => n.toFixed(2)).join());
    const nudge = () => (draw(-100, 100) / 100) * amount;
    positions.setXYZ(i, corner[0] + nudge(), corner[1] + nudge(), corner[2] + nudge());
  }
  geometry.computeVertexNormals();
  return geometry;
}

let dot: THREE.CanvasTexture | undefined;

/** A round spot that fades to nothing at its edge. */
export function softDot(): THREE.CanvasTexture {
  if (dot) return dot;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.25, 'rgba(255,255,255,0.42)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  return (dot = new THREE.CanvasTexture(canvas));
}

/** A soft halo. Cheaper than bloom, and it cannot wash out the boats. */
export function glow(colour: number, size: number, opacity = 0.8): THREE.Sprite {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: softDot(),
      color: colour,
      opacity,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  sprite.scale.setScalar(size);
  return sprite;
}

export const NOISE = /* glsl */ `
  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    return noise(p) * 0.55 + noise(p * 2.1 + 7.3) * 0.3 + noise(p * 4.3 + 1.7) * 0.15;
  }`;
