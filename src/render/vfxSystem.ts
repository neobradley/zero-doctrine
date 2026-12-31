import * as THREE from 'three';
import type { AttackVfxStyle, GeneralPowerDef } from '../data/types';

interface Tracer {
  mesh: THREE.Mesh;
  start: THREE.Vector3;
  end: THREE.Vector3;
  life: number;
  maxLife: number;
  arcHeight?: number;
  onExpire?: () => void;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  grow: number;
  gravity: number;
}

interface RingWave {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface EphemeralMesh {
  mesh: THREE.Object3D;
  life: number;
  maxLife: number;
  scaleFrom: number;
  scaleTo: number;
  spinY?: number;
  spinZ?: number;
  riseY?: number;
}

interface JetRun {
  jet: THREE.Group;
  corridor: THREE.Mesh;
  life: number;
  maxLife: number;
  shotAccum: number;
}

function disposeObjectMaterials(obj: THREE.Object3D): void {
  const materials = new Set<THREE.Material>();
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      const mat = child.material;
      if (Array.isArray(mat)) {
        for (const m of mat) materials.add(m);
      } else if (mat) {
        materials.add(mat);
      }
    }
  });
  for (const m of materials) m.dispose();
}

export class VfxSystem {
  group: THREE.Group;
  shakeAmount: number = 0;

  private tracers: Tracer[] = [];
  private particles: BurstParticle[] = [];
  private rings: RingWave[] = [];
  private ephemerals: EphemeralMesh[] = [];
  private jetRun: JetRun | null = null;

  private tracerGeo = new THREE.BoxGeometry(0.06, 0.06, 0.9);
  private shellGeo = new THREE.SphereGeometry(0.14, 8, 8);
  private sparkGeo = new THREE.DodecahedronGeometry(0.14, 0);
  private ringGeo = new THREE.RingGeometry(0.45, 0.65, 28);
  private beamGeo = new THREE.CylinderGeometry(0.06, 0.06, 1, 8, 1, true);
  private segGeo = new THREE.BoxGeometry(0.065, 0.065, 1);
  private domeGeo = new THREE.SphereGeometry(1, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  private flashGeo = new THREE.SphereGeometry(0.22, 8, 8);
  private pillarGeo = new THREE.CylinderGeometry(0.55, 0.72, 4.2, 16, 1, true);
  private slashGeo = new THREE.TorusGeometry(0.75, 0.09, 6, 14, Math.PI * 0.9);
  private ghostBeamGeo = new THREE.CylinderGeometry(0.18, 0.65, 9, 10, 1, true);
  private corridorGeo = new THREE.PlaneGeometry(7.2, 2.2);
  private a10HullGeo = new THREE.BoxGeometry(0.65, 0.48, 3.3);
  private a10WingGeo = new THREE.BoxGeometry(4.4, 0.1, 0.85);
  private a10TailGeo = new THREE.BoxGeometry(1.7, 0.09, 0.55);
  private a10FinGeo = new THREE.BoxGeometry(0.08, 0.72, 0.55);
  private a10EngGeo = new THREE.CylinderGeometry(0.24, 0.24, 1.15, 8);
  private a10CanopyGeo = new THREE.BoxGeometry(0.36, 0.22, 0.7);
  private a10MuzzleGeo = new THREE.SphereGeometry(0.22, 6, 6);
  private tempVec = new THREE.Vector3();

  constructor() {
    this.group = new THREE.Group();
    this.beamGeo.rotateX(Math.PI / 2);
    this.a10EngGeo.rotateX(Math.PI / 2);
  }

  clear(): void {
    for (const t of this.tracers) {
      this.group.remove(t.mesh);
      disposeObjectMaterials(t.mesh);
    }
    for (const p of this.particles) {
      this.group.remove(p.mesh);
      disposeObjectMaterials(p.mesh);
    }
    for (const r of this.rings) {
      this.group.remove(r.mesh);
      disposeObjectMaterials(r.mesh);
    }
    for (const e of this.ephemerals) {
      this.group.remove(e.mesh);
      disposeObjectMaterials(e.mesh);
    }
    if (this.jetRun) {
      this.group.remove(this.jetRun.jet);
      this.group.remove(this.jetRun.corridor);
      disposeObjectMaterials(this.jetRun.jet);
      disposeObjectMaterials(this.jetRun.corridor);
      this.jetRun = null;
    }
    this.tracers = [];
    this.particles = [];
    this.rings = [];
    this.ephemerals = [];
    this.shakeAmount = 0;
  }

  spawnTracer(
    from: THREE.Vector3,
    to: THREE.Vector3,
    colorHex: number = 0xfbbf24,
    maxLife: number = 0.14,
    arcHeight: number = 0,
    onExpire?: () => void,
  ): void {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    const mesh = new THREE.Mesh(arcHeight > 0 ? this.shellGeo : this.tracerGeo, mat);
    mesh.position.copy(from);
    mesh.lookAt(to);
    this.group.add(mesh);
    this.tracers.push({
      mesh,
      start: from.clone(),
      end: to.clone(),
      life: 0,
      maxLife,
      arcHeight,
      onExpire,
    });
  }

  spawnMuzzleFlash(pos: THREE.Vector3, colorHex: number = 0xfde047, scale: number = 1): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.flashGeo, mat);
    mesh.position.copy(pos);
    this.group.add(mesh);
    this.ephemerals.push({
      mesh,
      life: 0,
      maxLife: 0.12,
      scaleFrom: 0.8 * scale,
      scaleTo: 2.0 * scale,
    });
  }

  spawnBeam(
    from: THREE.Vector3,
    to: THREE.Vector3,
    colorHex: number,
    radiusScale: number = 1,
    maxLife: number = 0.24,
  ): void {
    const dist = Math.max(0.1, from.distanceTo(to));
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.beamGeo, mat);
    mesh.position.lerpVectors(from, to, 0.5);
    mesh.lookAt(to);
    mesh.scale.set(radiusScale, radiusScale, dist);
    this.group.add(mesh);
    this.ephemerals.push({
      mesh,
      life: 0,
      maxLife,
      scaleFrom: 1,
      scaleTo: 1,
    });
  }

  spawnLightningBolt(from: THREE.Vector3, to: THREE.Vector3, colorHex: number = 0xc084fc, maxLife: number = 0.26): void {
    const grp = new THREE.Group();
    const segs = 7;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const p = new THREE.Vector3().lerpVectors(from, to, t);
      if (i > 0 && i < segs) {
        p.x += (Math.random() - 0.5) * 0.55;
        p.y += (Math.random() - 0.5) * 0.45;
        p.z += (Math.random() - 0.5) * 0.55;
      }
      pts.push(p);
    }

    for (let i = 0; i < segs; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const len = Math.max(0.05, a.distanceTo(b));
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? colorHex : 0xf5f3ff,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const seg = new THREE.Mesh(this.segGeo, mat);
      seg.position.lerpVectors(a, b, 0.5);
      seg.lookAt(b);
      seg.scale.set(1.1, 1.1, len * 1.05);
      grp.add(seg);
    }

    this.group.add(grp);
    this.ephemerals.push({
      mesh: grp,
      life: 0,
      maxLife,
      scaleFrom: 1,
      scaleTo: 1,
    });
  }

  spawnDome(center: THREE.Vector3, colorHex: number, maxScale: number = 3.6, maxLife: number = 0.7): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.domeGeo, mat);
    mesh.position.set(center.x, 0.04, center.z);
    this.group.add(mesh);
    this.ephemerals.push({
      mesh,
      life: 0,
      maxLife,
      scaleFrom: 0.45,
      scaleTo: maxScale,
    });
  }

  spawnExplosion(pos: THREE.Vector3, colorHex: number = 0xf97316, count: number = 8, scale: number = 1): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? colorHex : 0xfde68a,
        transparent: true,
        opacity: 0.9,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(pos);
      mesh.scale.setScalar(0.6 * scale);
      const angle = Math.random() * Math.PI * 2;
      const spd = (1.6 + Math.random() * 2.8) * scale;
      const vel = new THREE.Vector3(Math.cos(angle) * spd, 2.0 + Math.random() * 3.0, Math.sin(angle) * spd);
      this.group.add(mesh);
      this.particles.push({
        mesh,
        vel,
        life: 0,
        maxLife: 0.42 + Math.random() * 0.25,
        grow: 1.5 * scale,
        gravity: 6.5,
      });
    }
    this.shakeAmount = Math.min(0.65, this.shakeAmount + 0.14 * scale);
  }

  spawnRing(pos: THREE.Vector3, colorHex: number, maxScale: number = 6, maxLife: number = 0.7): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, Math.max(0.08, pos.y), pos.z);
    mesh.scale.setScalar(0.2);
    this.group.add(mesh);
    this.rings.push({ mesh, life: 0, maxLife, maxScale });
  }

  spawnShieldBreak(pos: THREE.Vector3): void {
    this.spawnRing(new THREE.Vector3(pos.x, 0.9, pos.z), 0xbae6fd, 3.6, 0.42);
    this.spawnExplosion(new THREE.Vector3(pos.x, 1.0, pos.z), 0x38bdf8, 10, 0.95);
  }

  spawnBurnTick(pos: THREE.Vector3): void {
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xf97316 : 0xfacc15,
        transparent: true,
        opacity: 0.9,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.set(pos.x + (Math.random() - 0.5) * 0.4, 0.65, pos.z + (Math.random() - 0.5) * 0.4);
      this.group.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.8, 2.2 + Math.random() * 1.4, (Math.random() - 0.5) * 0.8),
        life: 0,
        maxLife: 0.5,
        grow: 0.55,
        gravity: -1.5,
      });
    }
  }

  spawnLevelUpPillar(pos: THREE.Vector3): void {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const pillar = new THREE.Mesh(this.pillarGeo, mat);
    pillar.position.set(pos.x, 2.1, pos.z);
    this.group.add(pillar);
    this.ephemerals.push({
      mesh: pillar,
      life: 0,
      maxLife: 0.85,
      scaleFrom: 0.65,
      scaleTo: 1.5,
      riseY: 0.6,
    });
    this.spawnRing(new THREE.Vector3(pos.x, 0.08, pos.z), 0x38bdf8, 4.2, 0.72);
    this.spawnRing(new THREE.Vector3(pos.x, 0.25, pos.z), 0xfde047, 3.0, 0.6);
  }

  spawnAttackEffect(
    style: AttackVfxStyle,
    from: THREE.Vector3,
    to: THREE.Vector3,
    _isAlly: boolean,
    isSpecial: boolean,
    secondaryTo?: THREE.Vector3,
  ): void {
    switch (style) {
      case 'burst_carbine': {
        this.spawnMuzzleFlash(from, 0x38bdf8, 0.9);
        for (let i = 0; i < 3; i++) {
          const jitter = new THREE.Vector3(
            (Math.random() - 0.5) * 0.24,
            (Math.random() - 0.5) * 0.16,
            (Math.random() - 0.5) * 0.24,
          );
          this.spawnTracer(from.clone(), to.clone().add(jitter), i === 1 ? 0x38bdf8 : 0xfde047, 0.12 + i * 0.04);
        }
        return;
      }
      case 'flashbang': {
        this.spawnMuzzleFlash(from, 0xf8fafc, 1.0);
        this.spawnTracer(from, to, 0xe0f2fe, 0.26, 2.1, () => {
          this.spawnDome(to, 0xf0f9ff, 2.8, 0.45);
          this.spawnRing(new THREE.Vector3(to.x, 0.18, to.z), 0x38bdf8, 4.6, 0.5);
          this.shakeAmount = Math.min(0.65, this.shakeAmount + 0.18);
        });
        return;
      }
      case 'radar_pulse': {
        this.spawnDome(from, 0x2dd4bf, isSpecial ? 4.4 : 2.2, 0.55);
        this.spawnBeam(from, to, 0x2dd4bf, 0.55, 0.24);
        this.spawnRing(new THREE.Vector3(to.x, 0.14, to.z), 0x2dd4bf, 2.8, 0.48);
        return;
      }
      case 'shield_slam': {
        this.spawnTracer(from, to, 0x60a5fa, 0.14);
        this.spawnRing(new THREE.Vector3(to.x, 0.55, to.z), 0x60a5fa, 3.6, 0.42);
        this.spawnExplosion(to, 0x93c5fd, 6, 0.75);
        return;
      }
      case 'phalanx_dome': {
        this.spawnDome(from, 0x38bdf8, 4.2, 0.85);
        this.spawnRing(new THREE.Vector3(from.x, 0.1, from.z), 0x60a5fa, 5.2, 0.75);
        return;
      }
      case 'rail_sniper': {
        this.spawnMuzzleFlash(from, 0xfbbf24, isSpecial ? 1.55 : 1.1);
        this.spawnBeam(from, to, 0xef4444, 0.3, 0.12);
        this.spawnBeam(from, to, 0xf59e0b, isSpecial ? 2.4 : 1.35, isSpecial ? 0.32 : 0.2);
        this.spawnBeam(from, to, 0xfef9c3, isSpecial ? 0.95 : 0.55, 0.22);
        for (let k = 1; k <= 3; k++) {
          const mid = new THREE.Vector3().lerpVectors(from, to, k * 0.25);
          this.spawnRing(mid, 0xfbbf24, isSpecial ? 2.0 : 1.3, 0.32);
        }
        this.shakeAmount = Math.min(0.65, this.shakeAmount + (isSpecial ? 0.34 : 0.16));
        return;
      }
      case 'cyber_slash': {
        const mat = new THREE.MeshBasicMaterial({
          color: 0x34d399,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const slash = new THREE.Mesh(this.slashGeo, mat);
        slash.position.copy(to);
        slash.rotation.set(Math.random() * 0.7, Math.random() * Math.PI, Math.PI * 0.3);
        this.group.add(slash);
        this.ephemerals.push({
          mesh: slash,
          life: 0,
          maxLife: 0.28,
          scaleFrom: 0.65,
          scaleTo: 1.55,
          spinZ: 6.0,
        });
        this.spawnExplosion(to, 0x10b981, isSpecial ? 9 : 5, 0.8);
        return;
      }
      case 'repair_beam': {
        this.spawnBeam(from, to, 0x4ade80, isSpecial ? 1.5 : 0.9, 0.38);
        this.spawnRing(new THREE.Vector3(to.x, 0.12, to.z), 0x22c55e, 2.5, 0.55);
        for (let i = 0; i < 4; i++) {
          const mat = new THREE.MeshBasicMaterial({ color: 0x86efac, transparent: true, opacity: 0.9 });
          const mesh = new THREE.Mesh(this.sparkGeo, mat);
          mesh.position.set(to.x + (Math.random() - 0.5) * 0.5, 0.4, to.z + (Math.random() - 0.5) * 0.5);
          this.group.add(mesh);
          this.particles.push({
            mesh,
            vel: new THREE.Vector3(0, 2.4 + Math.random() * 1.2, 0),
            life: 0,
            maxLife: 0.55,
            grow: 0.4,
            gravity: -1.8,
          });
        }
        return;
      }
      case 'arc_lightning': {
        this.spawnMuzzleFlash(from, 0xd8b4fe, 1.15);
        this.spawnLightningBolt(from, to, isSpecial ? 0xa855f7 : 0xc084fc, isSpecial ? 0.32 : 0.24);
        this.spawnRing(new THREE.Vector3(to.x, 0.22, to.z), 0xc084fc, 2.2, 0.36);
        if (secondaryTo) {
          this.spawnLightningBolt(to, secondaryTo, 0xe9d5ff, 0.32);
          this.spawnExplosion(secondaryTo, 0xa855f7, 6, 0.75);
        }
        this.shakeAmount = Math.min(0.65, this.shakeAmount + (isSpecial ? 0.22 : 0.1));
        return;
      }
      case 'thermite_mortar': {
        this.spawnMuzzleFlash(from, 0xf97316, 1.2);
        this.spawnTracer(from, to, 0xfb923c, 0.28, 2.5, () => {
          this.spawnExplosion(to, 0xf97316, isSpecial ? 11 : 7, isSpecial ? 1.25 : 0.9);
          this.spawnRing(new THREE.Vector3(to.x, 0.14, to.z), 0xef4444, isSpecial ? 4.8 : 3.2, 0.58);
        });
        return;
      }
      case 'enemy_laser': {
        this.spawnBeam(from, to, 0xf43f5e, 0.55, 0.16);
        this.spawnMuzzleFlash(from, 0xfb7185, 0.7);
        return;
      }
      case 'enemy_heavy': {
        this.spawnMuzzleFlash(from, 0xf97316, 0.85);
        this.spawnTracer(from, to, 0xfb7185, 0.13);
        const off = new THREE.Vector3(0.08, 0.08, 0.08);
        this.spawnTracer(from.clone().add(off), to.clone().add(off), 0xf97316, 0.17);
        return;
      }
    }
  }

  triggerGeneralPower(type: GeneralPowerDef['vfxType'], isAlly: boolean): void {
    const enemyCenter = new THREE.Vector3(2.8, 0.2, -2.0);
    const allyCenter = new THREE.Vector3(-2.6, 0.2, 1.8);
    const casterCenter = isAlly ? allyCenter : enemyCenter;
    const targetCenter = isAlly ? enemyCenter : allyCenter;

    if (type === 'a10') {
      this.startA10Strafe(targetCenter);
      return;
    }

    if (type === 'recon') {
      this.spawnRing(targetCenter, 0x38bdf8, 8.5, 0.9);
      this.spawnRing(new THREE.Vector3(targetCenter.x, 0.3, targetCenter.z), 0x7dd3fc, 6.0, 0.65);
    } else if (type === 'blackout' || type === 'false_intel') {
      this.spawnRing(targetCenter, 0x2dd4bf, 9.2, 0.85);
      this.spawnExplosion(new THREE.Vector3(targetCenter.x, 1.0, targetCenter.z), 0x2dd4bf, 10, 1.1);
      this.shakeAmount = Math.max(this.shakeAmount, 0.32);
    } else if (type === 'ghost_drop') {
      const beam = new THREE.Mesh(
        this.ghostBeamGeo,
        new THREE.MeshBasicMaterial({
          color: 0x2dd4bf,
          transparent: true,
          opacity: 0.65,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      beam.position.set(targetCenter.x, 4.5, targetCenter.z);
      this.group.add(beam);
      this.particles.push({
        mesh: beam,
        vel: new THREE.Vector3(0, 0.2, 0),
        life: 0,
        maxLife: 0.65,
        grow: 0.2,
        gravity: 0,
      });
      this.spawnRing(targetCenter, 0x2dd4bf, 5.2, 0.65);
      this.spawnExplosion(new THREE.Vector3(targetCenter.x, 0.8, targetCenter.z), 0x38bdf8, 12, 1.3);
    } else if (type === 'carpet' || type === 'rocket_barrage') {
      const offsets: [number, number][] = [
        [-1.3, -1.0],
        [0, 0],
        [1.4, -0.7],
        [0.4, 1.2],
        [-0.8, 0.9],
      ];
      const color = isAlly ? 0xf59e0b : 0xef4444;
      for (const [ox, oz] of offsets) {
        this.spawnExplosion(new THREE.Vector3(targetCenter.x + ox, 0.6, targetCenter.z + oz), color, 9, 1.35);
      }
      this.spawnRing(targetCenter, color, 8.2, 0.85);
      this.shakeAmount = Math.max(this.shakeAmount, 0.58);
    } else if (type === 'supply_drop') {
      this.spawnRing(casterCenter, 0x22c55e, 5.5, 0.7);
      this.spawnDome(casterCenter, 0x22c55e, 3.8, 0.75);
    } else if (type === 'concussion') {
      this.spawnRing(targetCenter, 0xf97316, 6.2, 0.7);
      this.spawnExplosion(targetCenter, 0xf97316, 8, 1.0);
    } else if (type === 'overclock') {
      this.spawnRing(casterCenter, 0xa855f7, 6.8, 0.75);
      this.spawnRing(new THREE.Vector3(casterCenter.x, 0.35, casterCenter.z), 0x38bdf8, 5.2, 0.55);
      this.spawnDome(casterCenter, 0xa855f7, 4.0, 0.7);
    } else if (type === 'emp_pulse') {
      this.spawnRing(targetCenter, 0xa855f7, 9.6, 0.9);
      this.spawnRing(new THREE.Vector3(targetCenter.x, 0.3, targetCenter.z), 0x38bdf8, 7.2, 0.7);
      this.spawnDome(targetCenter, 0xa855f7, 4.8, 0.65);
      this.spawnExplosion(new THREE.Vector3(targetCenter.x, 1.0, targetCenter.z), 0xc084fc, 12, 1.2);
      this.shakeAmount = Math.max(this.shakeAmount, 0.42);
    } else if (type === 'drone_swarm') {
      const offsets: [number, number][] = [
        [-1.4, -0.9],
        [0.2, 0.1],
        [1.5, -0.6],
        [-0.5, 1.2],
        [1.0, 0.9],
      ];
      for (const [ox, oz] of offsets) {
        this.spawnExplosion(new THREE.Vector3(targetCenter.x + ox, 0.7, targetCenter.z + oz), 0xa855f7, 8, 1.25);
        this.spawnExplosion(new THREE.Vector3(targetCenter.x + ox, 0.9, targetCenter.z + oz), 0xef4444, 5, 0.9);
      }
      this.spawnRing(targetCenter, 0xa855f7, 8.6, 0.85);
      this.shakeAmount = Math.max(this.shakeAmount, 0.6);
    }
  }

  private startA10Strafe(target: THREE.Vector3): void {
    if (this.jetRun) {
      this.group.remove(this.jetRun.jet);
      this.group.remove(this.jetRun.corridor);
      disposeObjectMaterials(this.jetRun.jet);
      disposeObjectMaterials(this.jetRun.corridor);
    }

    const corridor = new THREE.Mesh(
      this.corridorGeo,
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    corridor.rotation.x = -Math.PI / 2;
    corridor.rotation.z = 0.62;
    corridor.position.set(target.x, 0.04, target.z);
    this.group.add(corridor);

    const jet = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x6b7b8c, flatShading: true, roughness: 0.5, metalness: 0.35 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, flatShading: true });
    const noseGlow = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });

    jet.add(new THREE.Mesh(this.a10HullGeo, hullMat));
    const wings = new THREE.Mesh(this.a10WingGeo, hullMat);
    wings.position.set(0, -0.05, 0.1);
    jet.add(wings);
    const tail = new THREE.Mesh(this.a10TailGeo, hullMat);
    tail.position.set(0, 0.15, -1.4);
    jet.add(tail);
    const finL = new THREE.Mesh(this.a10FinGeo, hullMat);
    finL.position.set(-0.82, 0.42, -1.4);
    jet.add(finL);
    const finR = new THREE.Mesh(this.a10FinGeo, hullMat);
    finR.position.set(0.82, 0.42, -1.4);
    jet.add(finR);

    const engL = new THREE.Mesh(this.a10EngGeo, darkMat);
    engL.position.set(-0.55, 0.32, -0.82);
    jet.add(engL);
    const engR = new THREE.Mesh(this.a10EngGeo, darkMat);
    engR.position.set(0.55, 0.32, -0.82);
    jet.add(engR);

    const canopy = new THREE.Mesh(this.a10CanopyGeo, new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    canopy.position.set(0, 0.28, 0.72);
    jet.add(canopy);
    const muzzle = new THREE.Mesh(this.a10MuzzleGeo, noseGlow);
    muzzle.position.set(0, -0.1, 1.8);
    jet.add(muzzle);

    jet.scale.setScalar(1.05);
    this.group.add(jet);

    this.jetRun = { jet, corridor, life: 0, maxLife: 1.55, shotAccum: 0 };
    this.shakeAmount = Math.max(this.shakeAmount, 0.48);
  }

  update(dt: number): void {
    this.shakeAmount = Math.max(0, this.shakeAmount - dt * 1.45);

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life += dt;
      const u = tr.life / tr.maxLife;
      if (u >= 1) {
        this.group.remove(tr.mesh);
        disposeObjectMaterials(tr.mesh);
        this.tracers.splice(i, 1);
        tr.onExpire?.();
      } else {
        tr.mesh.position.lerpVectors(tr.start, tr.end, u);
        if (tr.arcHeight) {
          tr.mesh.position.y += Math.sin(u * Math.PI) * tr.arcHeight;
        }
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      const u = p.life / p.maxLife;
      if (u >= 1) {
        this.group.remove(p.mesh);
        disposeObjectMaterials(p.mesh);
        this.particles.splice(i, 1);
      } else {
        p.mesh.position.addScaledVector(p.vel, dt);
        p.vel.y -= p.gravity * dt;
        const s = 0.6 + u * p.grow;
        p.mesh.scale.setScalar(s);
        const mat = p.mesh.material;
        if (mat instanceof THREE.MeshBasicMaterial) {
          mat.opacity = Math.max(0, 1 - u);
        }
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life += dt;
      const u = r.life / r.maxLife;
      if (u >= 1) {
        this.group.remove(r.mesh);
        disposeObjectMaterials(r.mesh);
        this.rings.splice(i, 1);
      } else {
        const s = 0.25 + u * r.maxScale;
        r.mesh.scale.setScalar(s);
        const mat = r.mesh.material;
        if (mat instanceof THREE.MeshBasicMaterial) {
          mat.opacity = Math.max(0, (1 - u) * 0.9);
        }
      }
    }

    for (let i = this.ephemerals.length - 1; i >= 0; i--) {
      const e = this.ephemerals[i];
      e.life += dt;
      const u = e.life / e.maxLife;
      if (u >= 1) {
        this.group.remove(e.mesh);
        disposeObjectMaterials(e.mesh);
        this.ephemerals.splice(i, 1);
      } else {
        if (e.scaleFrom !== 1 || e.scaleTo !== 1) {
          const s = e.scaleFrom + (e.scaleTo - e.scaleFrom) * u;
          e.mesh.scale.setScalar(s);
        }
        if (e.spinY) e.mesh.rotation.y += e.spinY * dt;
        if (e.spinZ) e.mesh.rotation.z += e.spinZ * dt;
        if (e.riseY) e.mesh.position.y += e.riseY * dt;
        e.mesh.traverse((child) => {
          if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshBasicMaterial) {
            child.material.opacity = Math.max(0, (1 - u) * 0.85);
          }
        });
      }
    }

    if (this.jetRun) {
      const jr = this.jetRun;
      jr.life += dt;
      const u = jr.life / jr.maxLife;
      if (u >= 1) {
        this.group.remove(jr.jet);
        this.group.remove(jr.corridor);
        disposeObjectMaterials(jr.jet);
        disposeObjectMaterials(jr.corridor);
        this.jetRun = null;
      } else {
        const x = -11 + u * 26;
        const z = 5 - u * 13;
        const y = 5.4 - Math.sin(u * Math.PI) * 1.45;
        jr.jet.position.set(x, y, z);
        jr.jet.lookAt(x + 2.6, y - 0.1, z - 1.3);
        jr.jet.rotation.z = -0.25;

        const cMat = jr.corridor.material as THREE.MeshBasicMaterial;
        cMat.opacity = Math.sin(u * Math.PI) * 0.42;

        if (u > 0.16 && u < 0.78) {
          jr.shotAccum += dt;
          if (jr.shotAccum >= 0.045) {
            jr.shotAccum = 0;
            this.tempVec.set(
              1.1 + (u - 0.2) * 5.2 + (Math.random() - 0.5) * 1.6,
              0.3,
              -0.7 - (u - 0.2) * 3.0 + (Math.random() - 0.5) * 1.4,
            );
            this.spawnTracer(jr.jet.position, this.tempVec, 0xfbbf24);
            this.spawnExplosion(this.tempVec, 0xf97316, 3, 0.85);
          }
        }
      }
    }
  }

  dispose(): void {
    this.clear();
    this.tracerGeo.dispose();
    this.shellGeo.dispose();
    this.sparkGeo.dispose();
    this.ringGeo.dispose();
    this.beamGeo.dispose();
    this.segGeo.dispose();
    this.domeGeo.dispose();
    this.flashGeo.dispose();
    this.pillarGeo.dispose();
    this.slashGeo.dispose();
    this.ghostBeamGeo.dispose();
    this.corridorGeo.dispose();
    this.a10HullGeo.dispose();
    this.a10WingGeo.dispose();
    this.a10TailGeo.dispose();
    this.a10FinGeo.dispose();
    this.a10EngGeo.dispose();
    this.a10CanopyGeo.dispose();
    this.a10MuzzleGeo.dispose();
  }
}
