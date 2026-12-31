import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { PlayableGeneralId } from '../data/types';
import { getPedestalTexture } from './proceduralTextures';

export interface GeneralBackdropVisual {
  generalId: PlayableGeneralId;
  root: THREE.Group;
  accentHex: string;
  fogHex: number;
  rimHex: number;
  keyHex: number;
  update(time: number, dt: number): void;
  dispose(): void;
}

function buildCommandPlinth(accentColor: number): THREE.Group {
  const g = new THREE.Group();

  const floorTex = getPedestalTexture();
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(4.2, 48),
    new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.44,
      metalness: 0.58,
      flatShading: false,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.02;
  floor.receiveShadow = true;
  g.add(floor);

  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(4.25, 4.6, 0.36, 48),
    new THREE.MeshStandardMaterial({ color: 0x111a26, roughness: 0.45, metalness: 0.65 }),
  );
  plinth.position.y = -0.205;
  plinth.receiveShadow = true;
  g.add(plinth);

  const outerRing = new THREE.Mesh(
    new THREE.RingGeometry(3.38, 3.55, 48),
    new THREE.MeshBasicMaterial({
      color: accentColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
    }),
  );
  outerRing.rotation.x = -Math.PI / 2;
  outerRing.position.y = 0.01;
  g.add(outerRing);

  const rimGlow = new THREE.Mesh(
    new THREE.CylinderGeometry(3.45, 3.55, 0.25, 48, 1, true),
    new THREE.MeshBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0.12,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  rimGlow.position.y = 0.12;
  g.add(rimGlow);

  return g;
}

export function createGeneralBackdrop(generalId: PlayableGeneralId): GeneralBackdropVisual {
  const root = new THREE.Group();

  let accentHex = '#38bdf8';
  let fogHex = 0x071320;
  let rimHex = 0x38bdf8;
  let keyHex = 0xe0f2fe;
  let updater: (time: number, dt: number) => void = () => {};

  if (generalId === 'skyeye') {
    accentHex = '#38bdf8';
    fogHex = 0x071524;
    rimHex = 0x38bdf8;
    keyHex = 0xe0f2fe;

    root.add(buildCommandPlinth(0x38bdf8));

    // Holo airspace table
    const tableBase = new THREE.Mesh(
      new THREE.CylinderGeometry(1.55, 1.75, 0.34, 32),
      new THREE.MeshStandardMaterial({ color: 0x162436, roughness: 0.38, metalness: 0.7 }),
    );
    tableBase.position.y = 0.17;
    tableBase.castShadow = true;
    tableBase.receiveShadow = true;
    root.add(tableBase);

    // Holographic wireframe globe
    const globe = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.1, 1),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        wireframe: true,
        transparent: true,
        opacity: 0.55,
      }),
    );
    globe.position.y = 1.65;
    root.add(globe);

    const innerCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 16, 12),
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    innerCore.position.y = 1.65;
    root.add(innerCore);

    // Rotating radar sweep sector on deck
    const sweepRing = new THREE.Mesh(
      new THREE.RingGeometry(1.65, 3.3, 32, 1, 0, Math.PI * 0.28),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    sweepRing.rotation.x = -Math.PI / 2;
    sweepRing.position.y = 0.03;
    root.add(sweepRing);

    // Dual angled satellite dishes on rim
    for (const side of [-1, 1]) {
      const dishGrp = new THREE.Group();
      dishGrp.position.set(side * 2.55, 0.35, -1.65);
      dishGrp.lookAt(0, 2.2, 0);
      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.12, 0.7, 8),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.35 }),
      );
      mast.position.y = -0.15;
      const dish = new THREE.Mesh(
        new THREE.CylinderGeometry(0.48, 0.14, 0.22, 16),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.5, roughness: 0.35 }),
      );
      dish.rotation.x = Math.PI / 2;
      dishGrp.add(mast, dish);
      root.add(dishGrp);
    }

    // Orbiting Stealth UAV / A-10 hologram
    const uavPivot = new THREE.Group();
    uavPivot.position.y = 2.25;
    const uav = new THREE.Group();
    uav.position.set(2.25, 0, 0);
    const uavMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x0284c7,
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.7,
    });
    const fuselage = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.16, 1.15, 2, 0.03), uavMat);
    const wings = new THREE.Mesh(new RoundedBoxGeometry(1.55, 0.05, 0.32, 2, 0.015), uavMat);
    wings.position.z = -0.05;
    const tail = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.04, 0.2, 2, 0.01), uavMat);
    tail.position.z = -0.48;
    const thruster = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );
    thruster.position.z = -0.6;
    uav.add(fuselage, wings, tail, thruster);
    uav.rotation.z = -0.32;
    uavPivot.add(uav);
    root.add(uavPivot);

    updater = (time, dt) => {
      globe.rotation.y += dt * 0.35;
      globe.rotation.x = Math.sin(time * 0.4) * 0.12;
      sweepRing.rotation.z = -time * 1.1;
      uavPivot.rotation.y = time * 0.75;
      uav.position.y = Math.sin(time * 1.8) * 0.14;
      const pulse = 1 + Math.sin(time * 2.4) * 0.08;
      innerCore.scale.setScalar(pulse);
    };
  } else if (generalId === 'shadownet') {
    accentHex = '#2dd4bf';
    fogHex = 0x051416;
    rimHex = 0x2dd4bf;
    keyHex = 0xccfbf1;

    root.add(buildCommandPlinth(0x2dd4bf));

    // Encrypted octahedron core
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.82, 0),
      new THREE.MeshStandardMaterial({
        color: 0x134e4a,
        emissive: 0x2dd4bf,
        emissiveIntensity: 0.9,
        roughness: 0.18,
        metalness: 0.8,
      }),
    );
    core.position.y = 1.75;
    core.castShadow = true;
    root.add(core);

    const coreWire = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.02, 0),
      new THREE.MeshBasicMaterial({
        color: 0x5eead4,
        wireframe: true,
        transparent: true,
        opacity: 0.45,
      }),
    );
    coreWire.position.y = 1.75;
    root.add(coreWire);

    // 3 counter-rotating decryption rings
    const rings: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(
        new THREE.TorusGeometry(1.35 + i * 0.28, 0.024, 8, 40),
        new THREE.MeshBasicMaterial({
          color: i === 1 ? 0x38bdf8 : 0x2dd4bf,
          transparent: true,
          opacity: 0.72,
        }),
      );
      r.position.y = 1.75;
      r.rotation.set(0.45 + i * 0.5, i * 0.7, 0.2);
      root.add(r);
      rings.push(r);
    }

    // 6 perimeter encrypted data pillars
    const pillars: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const p = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.2, 1.35, 6),
        new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          emissive: 0x14b8a6,
          emissiveIntensity: 0.55,
          roughness: 0.3,
          metalness: 0.75,
        }),
      );
      p.position.set(Math.cos(ang) * 2.55, 0.68, Math.sin(ang) * 2.55);
      p.castShadow = true;
      root.add(p);
      pillars.push(p);
    }

    // Vertical uplink beam
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.58, 3.8, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x2dd4bf,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    beam.position.y = 1.9;
    root.add(beam);

    updater = (time, dt) => {
      core.rotation.y += dt * 0.65;
      core.position.y = 1.75 + Math.sin(time * 1.6) * 0.1;
      coreWire.rotation.y -= dt * 0.45;
      coreWire.position.y = core.position.y;
      rings[0].rotation.x += dt * 0.7;
      rings[0].rotation.y += dt * 0.35;
      rings[1].rotation.y -= dt * 0.65;
      rings[1].rotation.z += dt * 0.4;
      rings[2].rotation.z -= dt * 0.55;
      rings[2].rotation.x += dt * 0.3;
      for (let i = 0; i < pillars.length; i++) {
        pillars[i].position.y = 0.68 + Math.sin(time * 2.1 + i * 1.05) * 0.14;
      }
    };
  } else if (generalId === 'ironclad') {
    accentHex = '#ef4444';
    fogHex = 0x180a0b;
    rimHex = 0xf59e0b;
    keyHex = 0xfef3c7;

    root.add(buildCommandPlinth(0xef4444));

    // Heavy octagonal armored base
    const armorBase = new THREE.Mesh(
      new THREE.CylinderGeometry(1.65, 1.95, 0.62, 8),
      new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.45, metalness: 0.72 }),
    );
    armorBase.position.y = 0.31;
    armorBase.castShadow = true;
    armorBase.receiveShadow = true;
    root.add(armorBase);

    // 4 slanted reactive armor shields
    const shieldMat = new THREE.MeshStandardMaterial({ color: 0x44403c, roughness: 0.4, metalness: 0.65 });
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const plate = new THREE.Mesh(new RoundedBoxGeometry(1.05, 0.72, 0.16, 2, 0.03), shieldMat);
      plate.position.set(Math.cos(ang) * 2.45, 0.4, Math.sin(ang) * 2.45);
      plate.lookAt(0, 0.4, 0);
      plate.rotateX(-0.22);
      plate.castShadow = true;
      root.add(plate);
    }

    // Rotating twin-barrel artillery & MLRS command turret
    const turret = new THREE.Group();
    turret.position.y = 0.85;
    const hull = new THREE.Mesh(
      new RoundedBoxGeometry(1.65, 0.76, 1.85, 3, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.38, metalness: 0.7 }),
    );
    hull.castShadow = true;
    turret.add(hull);

    const stripe = new THREE.Mesh(
      new RoundedBoxGeometry(1.7, 0.14, 1.2, 2, 0.02),
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0x991b1b,
        emissiveIntensity: 0.7,
        roughness: 0.3,
      }),
    );
    stripe.position.y = 0.22;
    turret.add(stripe);

    const barrelMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.28, metalness: 0.85 });
    for (const bx of [-0.34, 0.34]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 2.0, 12), barrelMat);
      barrel.rotation.x = Math.PI / 2 - 0.14;
      barrel.position.set(bx, 0.15, 1.25);
      barrel.castShadow = true;
      turret.add(barrel);
    }

    const mlrsPod = new THREE.Mesh(
      new RoundedBoxGeometry(0.95, 0.56, 0.85, 2, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.7 }),
    );
    mlrsPod.position.set(0, 0.65, -0.32);
    mlrsPod.rotation.x = -0.22;
    turret.add(mlrsPod);

    const optic = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.14, 0.14),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
    );
    optic.position.set(0, 0.45, 0.88);
    turret.add(optic);

    root.add(turret);

    // Rotating amber warning ring
    const warnRing = new THREE.Mesh(
      new THREE.RingGeometry(2.02, 2.15, 8),
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.7,
      }),
    );
    warnRing.rotation.x = -Math.PI / 2;
    warnRing.position.y = 0.03;
    root.add(warnRing);

    updater = (time, dt) => {
      turret.rotation.y = Math.sin(time * 0.45) * 0.55;
      warnRing.rotation.z += dt * 0.35;
    };
  } else {
    // redvolt
    accentHex = '#a855f7';
    fogHex = 0x110820;
    rimHex = 0xc084fc;
    keyHex = 0xf3e8ff;

    root.add(buildCommandPlinth(0xa855f7));

    // Central pulsing plasma orb
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.58, 20, 16),
      new THREE.MeshBasicMaterial({
        color: 0xc084fc,
        transparent: true,
        opacity: 0.88,
      }),
    );
    orb.position.y = 1.65;
    root.add(orb);

    const orbHalo = new THREE.Mesh(
      new THREE.SphereGeometry(0.86, 18, 14),
      new THREE.MeshBasicMaterial({
        color: 0xa855f7,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    orbHalo.position.y = 1.65;
    root.add(orbHalo);

    // Twin Tesla coil pylons
    const pylonMat = new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.35, metalness: 0.75 });
    const coilMat = new THREE.MeshStandardMaterial({
      color: 0xc084fc,
      emissive: 0x7e22ce,
      emissiveIntensity: 1.1,
      roughness: 0.2,
    });
    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 2.3, 10), pylonMat);
      col.position.set(side * 1.45, 1.15, -0.35);
      col.castShadow = true;
      root.add(col);
      for (let k = 0; k < 3; k++) {
        const torus = new THREE.Mesh(new THREE.TorusGeometry(0.28 - k * 0.03, 0.045, 8, 20), coilMat);
        torus.rotation.x = Math.PI / 2;
        torus.position.set(side * 1.45, 1.55 + k * 0.28, -0.35);
        root.add(torus);
      }
    }

    // 6 orbiting micro-swarm drones
    const swarmPivot = new THREE.Group();
    const drones: THREE.Group[] = [];
    const droneMat = new THREE.MeshStandardMaterial({ color: 0x312e81, roughness: 0.3, metalness: 0.75 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xe879f9 });
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const d = new THREE.Group();
      const body = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.1, 0.32, 2, 0.02), droneMat);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), eyeMat);
      eye.position.set(0, 0, 0.14);
      d.add(body, eye);
      d.position.set(Math.cos(ang) * 2.2, 1.55 + (i % 2) * 0.45, Math.sin(ang) * 2.2);
      d.lookAt(0, d.position.y, 0);
      swarmPivot.add(d);
      drones.push(d);
    }
    root.add(swarmPivot);

    // Rising electromagnetic shock ring
    const shockRing = new THREE.Mesh(
      new THREE.RingGeometry(1.7, 1.88, 36),
      new THREE.MeshBasicMaterial({
        color: 0xc084fc,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.6,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    shockRing.rotation.x = -Math.PI / 2;
    shockRing.position.y = 0.05;
    root.add(shockRing);

    updater = (time, dt) => {
      const p = 1 + Math.sin(time * 3.8) * 0.1;
      orb.scale.setScalar(p);
      orbHalo.scale.setScalar(1 + Math.cos(time * 3.8) * 0.14);
      swarmPivot.rotation.y += dt * 0.95;
      for (let i = 0; i < drones.length; i++) {
        drones[i].position.y = 1.55 + (i % 2) * 0.45 + Math.sin(time * 2.8 + i) * 0.16;
      }
      const u = (time * 0.55) % 1;
      shockRing.position.y = 0.06 + u * 2.5;
      shockRing.scale.setScalar(0.75 + u * 0.65);
      (shockRing.material as THREE.MeshBasicMaterial).opacity = (1 - u) * 0.65;
    };
  }

  const dispose = () => {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    root.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        if (child.geometry) geometries.add(child.geometry);
        const mat = child.material;
        if (Array.isArray(mat)) {
          for (const m of mat) materials.add(m);
        } else if (mat) {
          materials.add(mat);
        }
      }
    });
    for (const geo of geometries) geo.dispose();
    // Do NOT dispose mat.map — shared cached pedestal texture in proceduralTextures.ts
    for (const mat of materials) mat.dispose();
  };

  return {
    generalId,
    root,
    accentHex,
    fogHex,
    rimHex,
    keyHex,
    update: updater,
    dispose,
  };
}
