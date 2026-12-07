// High chase camera and first-person camera. Constants come from the tuning sheet.
import * as THREE from 'three';
import { Tuning } from '../game/tuning';

export class CameraRig {
  cam: THREE.PerspectiveCamera;
  private yawS = 0;
  private pos = new THREE.Vector3();
  private look = new THREE.Vector3();
  private first = true;
  private fov = 70;
  private roll = 0;
  shake = 0;

  constructor(aspect: number) {
    // near 0.2 m (was 0.05): depth precision far out scales with near / d², so distant scenery stops
    // shimmering; the first-person eye stays clear of steep walls and the hands have their own camera
    this.cam = new THREE.PerspectiveCamera(70, aspect, 0.2, 6000);
  }

  snap() {
    this.first = true;
  }

  update(target: THREE.Vector3, yaw: number, speed: number, turnDegS: number, dt: number, t: Tuning, mode: 'chase' | 'first') {
    const c = this.cam;
    if (this.first) this.yawS = yaw;
    // follow yaw with a short lag (shortest way round)
    let d = yaw - this.yawS;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const k = t.chaseLag > 0 ? 1 - Math.exp(-dt / t.chaseLag) : 1;
    this.yawS += mode === 'first' ? d : d * k;
    const fwd = new THREE.Vector3(Math.cos(this.yawS), 0, -Math.sin(this.yawS));
    const sp = Math.max(0, Math.min(1, (speed - t.fovSpeedLo) / Math.max(1, t.fovSpeedHi - t.fovSpeedLo)));
    const ease = sp * sp * (3 - 2 * sp);
    const targetFov = t.reducedMotion ? t.fovBase : t.fovBase + (t.fovMax - t.fovBase) * ease;
    this.fov += (targetFov - this.fov) * Math.min(1, dt * 3);
    if (Math.abs(c.fov - this.fov) > 0.01) {
      c.fov = this.fov;
      c.updateProjectionMatrix();
    }
    if (mode === 'chase') {
      const want = target.clone().addScaledVector(fwd, -t.chaseDist).add(new THREE.Vector3(0, t.chaseHeight, 0));
      const lookAt = target.clone().addScaledVector(fwd, t.chaseLook).add(new THREE.Vector3(0, -t.chaseLook * Math.tan((t.chasePitch * Math.PI) / 180), 0));
      if (this.first) {
        this.pos.copy(want);
        this.look.copy(lookAt);
      }
      const kp = 1 - Math.exp(-dt * 18);
      this.pos.lerp(want, kp);
      this.look.lerp(lookAt, 1 - Math.exp(-dt * 24));
      c.position.copy(this.pos);
      c.up.set(0, 1, 0);
      c.lookAt(this.look);
    } else {
      c.position.copy(target).add(new THREE.Vector3(0, 28 * 0.0254, 0));
      this.roll += ((t.reducedMotion ? 0 : (-turnDegS / 100) * t.fpRoll) - this.roll) * Math.min(1, dt * 6);
      c.rotation.order = 'YXZ';
      c.rotation.set((-t.fpPitch * Math.PI) / 180, this.yawS - Math.PI / 2, (this.roll * Math.PI) / 180);
    }
    if (this.shake > 0 && !t.reducedMotion) {
      c.position.x += (Math.random() - 0.5) * this.shake;
      c.position.y += (Math.random() - 0.5) * this.shake;
      this.shake = Math.max(0, this.shake - dt * 0.6);
    }
    this.first = false;
  }
}
