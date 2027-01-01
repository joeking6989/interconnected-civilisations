import type { Point } from '@holobiont/rules';
import * as THREE from 'three';
import { SCALE } from './kit';

/** A slow, steady world for anyone who has asked their device for less motion. */
export const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** What the header and the controls leave free, in CSS pixels. */
export interface Frame {
  readonly width: number;
  readonly height: number;
  readonly top: number;
  readonly bottom: number;
}

/** One world's scene and the camera that looks at it. */
export abstract class Stage {
  protected readonly scene = new THREE.Scene();
  protected readonly camera = new THREE.PerspectiveCamera(45, 1, 1, 260);
  protected time = 0;
  private size: Frame = { width: 1, height: 1, top: 0, bottom: 0 };

  /** The flat surface a finger lands on. */
  protected abstract readonly surface: THREE.Plane;
  protected abstract toRules(hit: THREE.Vector3): Point;
  protected abstract pose(frame: Frame): void;

  fit(frame: Frame): void {
    this.size = frame;
    this.camera.aspect = frame.width / Math.max(1, frame.height);
    this.camera.clearViewOffset();
    this.pose(frame);
  }

  /** Advances the scene's own clock, slowly for anyone who wants less motion. Returns seconds since the last frame. */
  protected tick(milliseconds: number): number {
    const delta = Math.min(milliseconds, 100) / 1000;
    this.time += calm.matches ? delta * 0.35 : delta;
    return delta;
  }

  /** The place in the world under a point on the screen, in rule units. */
  pick(x: number, y: number): Point | null {
    const { width, height } = this.size;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / width) * 2 - 1, 1 - (y / height) * 2), this.camera);
    const hit = ray.ray.intersectPlane(this.surface, new THREE.Vector3());
    if (!hit) return null;
    const { x: across, y: along } = this.toRules(hit);
    const clamp = (n: number) => Math.round(THREE.MathUtils.clamp(n * SCALE, -2000, 2000));
    return { x: clamp(across), y: clamp(along) };
  }

  /** Where a place in the world appears on screen, in CSS pixels. */
  project(place: THREE.Vector3): { x: number; y: number } {
    const at = place.clone().project(this.camera);
    return { x: (at.x * 0.5 + 0.5) * this.size.width, y: (0.5 - at.y * 0.5) * this.size.height };
  }

  render(renderer: THREE.WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
  }
}

/** The one canvas both worlds share. */
export class Screen {
  private readonly renderer: THREE.WebGLRenderer;
  private stage: Stage | null = null;
  private slowFrames = 0;
  private covered = { top: 0, bottom: 0 };
  private pixelRatio = Math.min(devicePixelRatio, 2);

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    this.renderer.shadowMap.enabled = true;
    // Buildings never move, so their shadows are drawn once for each world.
    this.renderer.shadowMap.autoUpdate = false;
  }

  show(stage: Stage): void {
    this.stage = stage;
    this.renderer.shadowMap.needsUpdate = true;
    this.resize();
  }

  /** Tells the screen how much of it the header and the controls cover, in CSS pixels. */
  frame(top: number, bottom: number): void {
    if (top === this.covered.top && bottom === this.covered.bottom) return;
    this.covered = { top, bottom };
    this.resize();
  }

  resize(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    this.stage?.fit({ width, height, ...this.covered });
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(width, height, false);
  }

  render(milliseconds: number): void {
    // Resizing clears the canvas, so it has to happen before the frame is drawn.
    this.adapt(milliseconds);
    this.stage?.render(this.renderer);
  }

  /** What the last frame cost to draw, for the performance check. */
  get cost(): { calls: number; triangles: number; pixelRatio: number } {
    const { calls, triangles } = this.renderer.info.render;
    return { calls, triangles, pixelRatio: this.pixelRatio };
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
