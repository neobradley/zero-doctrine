import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { MissionType, SceneMood } from '../data/types';
import {
  getBarrierTextures,
  getContainerTextures,
  getHelideckTextures,
  getPedestalTexture,
} from './proceduralTextures';

export interface HelideckEnv {
  group: THREE.Group;
  radarDish: THREE.Group;
  beaconLightMesh: THREE.Mesh;
  objectiveBeacon: THREE.Group;
  seaMesh: THREE.Mesh;
  spotLights: THREE.PointLight[];
  applyMood(mood: SceneMood, type: MissionType): void;
  update(time: number): void;
}

function stdMat(
  color: number,
  roughness = 0.72,
  metalness = 0.25,
  emissive = 0x000000,
  emissiveIntensity = 0,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
    flatShading: false,
  });
}

function buildJerseyBarrierGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.26, 0);
  shape.lineTo(0.26, 0);
  shape.lineTo(0.26, 0.14);
  shape.lineTo(0.14, 0.42);
  shape.lineTo(0.1, 0.72);
  shape.lineTo(-0.1, 0.72);
  shape.lineTo(-0.14, 0.42);
  shape.lineTo(-0.26, 0.14);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1.42,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  geo.center();
  geo.rotateY(Math.PI / 2);
  // Shift base to y = 0
  geo.computeBoundingBox();
  const minY = geo.boundingBox?.min.y ?? 0;
  geo.translate(0, -minY, 0);
  return geo;
}

export function createHelideckDiorama(): HelideckEnv {
  const group = new THREE.Group();

  // Smooth-shaded ocean surface with animated vertex waves (22x22 keeps mobile/WebGL fast)
  const seaGeo = new THREE.PlaneGeometry(76, 76, 22, 22);
  const posAttr = seaGeo.attributes.position as THREE.BufferAttribute;
  const baseSeaXY: [number, number][] = [];
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    baseSeaXY.push([x, y]);
    posAttr.setZ(i, Math.sin(x * 0.42) * 0.16 + Math.cos(y * 0.34) * 0.14);
  }
  seaGeo.computeVertexNormals();
  const seaMesh = new THREE.Mesh(
    seaGeo,
    new THREE.MeshStandardMaterial({
      color: 0x0e273b,
      roughness: 0.28,
      metalness: 0.55,
      flatShading: false,
    }),
  );
  seaMesh.rotation.x = -Math.PI / 2;
  seaMesh.position.y = -1.65;
  group.add(seaMesh);

  // Subtle translucent foam wake collar around ship waterline
  const wakeMesh = new THREE.Mesh(
    new RoundedBoxGeometry(15.6, 0.06, 13.1, 2, 0.02),
    new THREE.MeshBasicMaterial({
      color: 0xbce6ff,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    }),
  );
  wakeMesh.position.set(0.2, -1.52, 0);
  group.add(wakeMesh);

  // Main Cargo Ship Hull
  const hull = new THREE.Mesh(new RoundedBoxGeometry(14.6, 1.82, 12.2, 2, 0.08), stdMat(0x1c2836, 0.68, 0.38));
  hull.position.set(0, -0.92, 0);
  hull.castShadow = true;
  hull.receiveShadow = true;
  group.add(hull);

  // Red anti-fouling lower hull waterline strip
  const waterline = new THREE.Mesh(new THREE.BoxGeometry(14.8, 0.42, 12.42), stdMat(0x6e2924, 0.82, 0.12));
  waterline.position.set(0, -1.52, 0);
  group.add(waterline);

  // Angled bow extension deck plate
  const bowPlate = new THREE.Mesh(new RoundedBoxGeometry(3.3, 0.18, 10.6, 2, 0.04), stdMat(0x253242, 0.76, 0.3));
  bowPlate.position.set(7.85, -0.09, -0.15);
  bowPlate.receiveShadow = true;
  group.add(bowPlate);

  // Textured Helideck Top Surface (non-skid steel plates, hazard edges, painted "H" & "DECK-04")
  const deckTex = getHelideckTextures();
  const deckMat = new THREE.MeshStandardMaterial({
    map: deckTex.map,
    bumpMap: deckTex.bumpMap,
    bumpScale: 0.025,
    roughness: 0.82,
    metalness: 0.18,
    flatShading: false,
  });
  const deckSideMat = stdMat(0x263240, 0.78, 0.28);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(13.8, 0.12, 11.4), [
    deckSideMat,
    deckSideMat,
    deckMat,
    deckSideMat,
    deckSideMat,
    deckSideMat,
  ]);
  deck.position.y = -0.06;
  deck.receiveShadow = true;
  group.add(deck);

  // 8 subtle perimeter recessed helipad LED lights around landing circle
  const ledGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.04, 10);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const isCardinal = i % 2 === 0;
    const ledMat = stdMat(
      isCardinal ? 0xfbbf24 : 0x38bdf8,
      0.2,
      0.1,
      isCardinal ? 0xfbbf24 : 0x38bdf8,
      2.2,
    );
    const led = new THREE.Mesh(ledGeo, ledMat);
    led.position.set(Math.cos(a) * 3.12, 0.012, Math.sin(a) * 3.12);
    group.add(led);
  }

  // Sleek naval deck stanchion railings (open sea sightlines)
  const railMat = stdMat(0x475569, 0.45, 0.62);
  const lipMat = stdMat(0x2a3644, 0.72, 0.35);

  const addRailingRun = (x1: number, z1: number, x2: number, z2: number, posts: number) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const cx = (x1 + x2) / 2;
    const cz = (z1 + z2) / 2;
    const ang = -Math.atan2(z2 - z1, x2 - x1);

    // Low deck combing lip
    const lip = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14, 0.14), lipMat);
    lip.position.set(cx, 0.07, cz);
    lip.rotation.y = ang;
    lip.castShadow = true;
    lip.receiveShadow = true;
    group.add(lip);

    // Twin horizontal metallic handrails
    for (const ry of [0.36, 0.64]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, len, 6), railMat);
      bar.rotation.z = Math.PI / 2;
      bar.rotation.y = ang;
      bar.position.set(cx, ry, cz);
      bar.castShadow = true;
      group.add(bar);
    }

    // Stanchion posts
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      const px = x1 + (x2 - x1) * t;
      const pz = z1 + (z2 - z1) * t;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.68, 6), railMat);
      post.position.set(px, 0.34, pz);
      post.castShadow = true;
      group.add(post);
    }
  };
  addRailingRun(-6.9, -5.66, 6.9, -5.66, 10);
  addRailingRun(-6.9, 5.66, 6.9, 5.66, 10);
  addRailingRun(-6.9, -5.66, -6.9, 5.66, 8);

  // Corrugated maritime shipping containers with stencils & corner castings
  const cornerGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  const cornerMat = stdMat(0x141d26, 0.55, 0.55);
  const addContainer = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    code: string,
    rotY = 0,
  ) => {
    const tex = getContainerTextures(color, code);
    const mat = new THREE.MeshStandardMaterial({
      map: tex.map,
      bumpMap: tex.bumpMap,
      bumpScale: 0.04,
      roughness: 0.62,
      metalness: 0.35,
      flatShading: false,
    });
    const grp = new THREE.Group();
    grp.position.set(x, y + h / 2, z);
    grp.rotation.y = rotY;
    const c = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    c.castShadow = true;
    c.receiveShadow = true;
    grp.add(c);

    // Corner twist-lock castings
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const cast = new THREE.Mesh(cornerGeo, cornerMat);
          cast.position.set(sx * (w / 2 - 0.06), sy * (h / 2 - 0.06), sz * (d / 2 - 0.06));
          grp.add(cast);
        }
      }
    }
    group.add(grp);
  };

  addContainer(-6.1, 0, -3.7, 2.0, 1.5, 3.8, 0x465a42, 'ZD-04');
  addContainer(-6.1, 0, 4.2, 1.8, 1.4, 2.6, 0x9b4b2a, 'PAC-7');
  addContainer(-5.9, 1.5, -3.8, 1.9, 1.35, 3.2, 0x334e6a, 'C-19');
  addContainer(2.1, 0, 4.7, 3.8, 1.35, 1.6, 0x4e6045, 'S-02');
  addContainer(-1.2, 0, -4.8, 3.4, 1.45, 1.5, 0x3c4b59, 'M-88');

  // Sloped concrete Jersey barriers & RoundedBox military supply crates
  const barrierTex = getBarrierTextures();
  const barrierMat = new THREE.MeshStandardMaterial({
    map: barrierTex.map,
    bumpMap: barrierTex.bumpMap,
    bumpScale: 0.02,
    roughness: 0.9,
    metalness: 0.08,
    flatShading: false,
  });
  const barrierGeo = buildJerseyBarrierGeometry();
  const crateGeo = new RoundedBoxGeometry(1.14, 0.66, 0.72, 2, 0.045);
  const crateMat = stdMat(0x414f5d, 0.66, 0.28);
  const claspMat = stdMat(0x1f2937, 0.4, 0.65);

  const addBarrier = (x: number, z: number, rotY: number, isCrate = false) => {
    if (!isCrate) {
      const mesh = new THREE.Mesh(barrierGeo, barrierMat);
      mesh.position.set(x, 0, z);
      mesh.rotation.y = rotY;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      return;
    }
    const crateGrp = new THREE.Group();
    crateGrp.position.set(x, 0.33, z);
    crateGrp.rotation.y = rotY;
    const box = new THREE.Mesh(crateGeo, crateMat);
    box.castShadow = true;
    box.receiveShadow = true;
    crateGrp.add(box);
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.08, 0.74), claspMat);
    band.position.y = 0.22;
    crateGrp.add(band);
    for (const cx of [-0.36, 0.36]) {
      const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.76), claspMat);
      clasp.position.set(cx, 0.14, 0);
      crateGrp.add(clasp);
    }
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.04), stdMat(0x2dd4bf, 0.2, 0.1, 0x2dd4bf, 2.0));
    led.position.set(0.42, 0.04, 0.36);
    crateGrp.add(led);
    group.add(crateGrp);
  };

  // Exact v3.0 barrier coordinates so ALLY_SLOTS & ENEMY_SLOTS stay unobstructed
  addBarrier(-1.7, 1.0, -0.78);
  addBarrier(-2.8, -0.5, -0.72, true);
  addBarrier(-0.35, 2.4, -0.82, true);
  addBarrier(-3.4, 1.4, -0.75);

  addBarrier(1.4, -1.3, -0.78);
  addBarrier(-0.3, -2.9, -0.78, true);
  addBarrier(3.6, 0.3, -0.78);
  addBarrier(3.9, -2.7, -0.75, true);

  // Armored Bridge Base & Lattice Radar Mast
  const bridgeGrp = new THREE.Group();
  bridgeGrp.position.set(6.4, 0, -4.6);
  const bLower = new THREE.Mesh(new RoundedBoxGeometry(1.7, 1.05, 1.7, 2, 0.05), stdMat(0x32404e, 0.62, 0.42));
  bLower.position.y = 0.525;
  bLower.castShadow = true;
  bLower.receiveShadow = true;
  bridgeGrp.add(bLower);

  const bUpper = new THREE.Mesh(new RoundedBoxGeometry(1.36, 0.58, 1.32, 2, 0.04), stdMat(0x3e4d5c, 0.58, 0.46));
  bUpper.position.y = 1.32;
  bUpper.castShadow = true;
  bridgeGrp.add(bUpper);

  // Illuminated teal bridge slit windows
  const winMat = stdMat(0x2dd4bf, 0.15, 0.3, 0x2dd4bf, 1.8);
  const winF = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.14, 0.05), winMat);
  winF.position.set(0, 1.34, 0.66);
  bridgeGrp.add(winF);
  const winS = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.92), winMat);
  winS.position.set(-0.68, 1.34, 0);
  bridgeGrp.add(winS);

  // Tapered lattice mast struts
  const strutMat = stdMat(0x526478, 0.45, 0.6);
  for (const [sx, sz] of [
    [-0.38, -0.38],
    [0.38, -0.38],
    [-0.38, 0.38],
    [0.38, 0.38],
  ]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.075, 2.9, 6), strutMat);
    strut.position.set(sx * 0.68, 2.95, sz * 0.68);
    strut.rotation.z = sx > 0 ? 0.1 : -0.1;
    strut.rotation.x = sz > 0 ? -0.1 : 0.1;
    strut.castShadow = true;
    bridgeGrp.add(strut);
  }
  const mastCore = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 3.0, 8), stdMat(0x475569, 0.5, 0.55));
  mastCore.position.y = 3.0;
  mastCore.castShadow = true;
  bridgeGrp.add(mastCore);

  // Radome & rotating curved radar array
  const radome = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), stdMat(0xcbd5e1, 0.42, 0.22));
  radome.position.y = 4.9;
  bridgeGrp.add(radome);

  const radarDish = new THREE.Group();
  radarDish.position.set(0, 4.42, 0);
  const dishBar = new THREE.Mesh(new RoundedBoxGeometry(2.3, 0.24, 0.3, 2, 0.04), stdMat(0x94a3b8, 0.38, 0.62));
  dishBar.castShadow = true;
  radarDish.add(dishBar);
  const dishAccent = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.05, 0.33), stdMat(0x38bdf8, 0.2, 0.4, 0x38bdf8, 0.8));
  radarDish.add(dishAccent);
  bridgeGrp.add(radarDish);

  const beaconLightMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xef4444 }),
  );
  beaconLightMesh.position.set(0, 5.34, 0);
  bridgeGrp.add(beaconLightMesh);
  group.add(bridgeGrp);

  // Deck corner floodlight towers w/ angled twin-lamp housings & subtle volumetric cones
  const spotLights: THREE.PointLight[] = [];
  const lightCones: THREE.Mesh[] = [];
  const lightPositions: [number, number, number][] = [
    [5.8, -1.2, -0.75],
    [-4.8, 3.9, 2.35],
  ];
  for (const [lx, lz, yaw] of lightPositions) {
    const tGrp = new THREE.Group();
    tGrp.position.set(lx, 0, lz);
    tGrp.rotation.y = yaw;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.095, 2.45, 8), stdMat(0x334155, 0.48, 0.62));
    post.position.y = 1.225;
    post.castShadow = true;
    tGrp.add(post);

    const headBar = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.14, 0.18, 2, 0.02), stdMat(0x1f2937, 0.42, 0.6));
    headBar.position.set(0, 2.48, 0.08);
    headBar.rotation.x = 0.42;
    tGrp.add(headBar);

    for (const bx of [-0.17, 0.17]) {
      const bulb = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.1, 0.08),
        new THREE.MeshBasicMaterial({ color: 0xfef3c7 }),
      );
      bulb.position.set(bx, 2.45, 0.16);
      bulb.rotation.x = 0.42;
      tGrp.add(bulb);
    }

    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(1.45, 2.8, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfde68a,
        transparent: true,
        opacity: 0.055,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    cone.position.set(0, 1.38, 0.55);
    cone.rotation.x = -0.35;
    tGrp.add(cone);
    lightCones.push(cone);

    const pt = new THREE.PointLight(0xfcd34d, 16, 15, 1.5);
    pt.position.set(0, 2.35, 0.25);
    tGrp.add(pt);
    spotLights.push(pt);
    group.add(tGrp);
  }

  // Objective Beacon (for Extraction / Uplink / Recovery)
  const objectiveBeacon = new THREE.Group();
  objectiveBeacon.position.set(-0.2, 0.025, 0.1);
  const bRing = new THREE.Mesh(
    new THREE.RingGeometry(0.7, 0.9, 28),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
  );
  bRing.rotation.x = -Math.PI / 2;
  objectiveBeacon.add(bRing);

  const bBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.72, 6.2, 20, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  bBeam.position.y = 3.1;
  objectiveBeacon.add(bBeam);
  objectiveBeacon.visible = false;
  group.add(objectiveBeacon);

  const applyMood = (mood: SceneMood, type: MissionType) => {
    objectiveBeacon.visible = type === 'extraction' || type === 'uplink' || type === 'recovery';
    const beaconColor = type === 'uplink' ? 0x2dd4bf : type === 'recovery' ? 0xf59e0b : 0x38bdf8;
    (bRing.material as THREE.MeshBasicMaterial).color.setHex(beaconColor);
    (bBeam.material as THREE.MeshBasicMaterial).color.setHex(beaconColor);

    if (mood === 'storm') {
      (seaMesh.material as THREE.MeshStandardMaterial).color.setHex(0x11152c);
      for (const l of spotLights) {
        l.color.setHex(0xc4b5fd);
        l.intensity = 22;
      }
      for (const c of lightCones) (c.material as THREE.MeshBasicMaterial).color.setHex(0xc4b5fd);
    } else if (mood === 'fog') {
      (seaMesh.material as THREE.MeshStandardMaterial).color.setHex(0x152f3b);
      for (const l of spotLights) {
        l.color.setHex(0xfcd34d);
        l.intensity = 18;
      }
      for (const c of lightCones) (c.material as THREE.MeshBasicMaterial).color.setHex(0xfde68a);
    } else if (mood === 'night') {
      (seaMesh.material as THREE.MeshStandardMaterial).color.setHex(0x071420);
      for (const l of spotLights) {
        l.color.setHex(0xfcd34d);
        l.intensity = 24;
      }
      for (const c of lightCones) (c.material as THREE.MeshBasicMaterial).color.setHex(0xfde68a);
    } else {
      (seaMesh.material as THREE.MeshStandardMaterial).color.setHex(0x0e273b);
      for (const l of spotLights) {
        l.color.setHex(0xfcd34d);
        l.intensity = 16;
      }
      for (const c of lightCones) (c.material as THREE.MeshBasicMaterial).color.setHex(0xfde68a);
    }
  };

  let lastWaveUpdate = -1;
  const update = (time: number) => {
    radarDish.rotation.y = time * 1.15;
    beaconLightMesh.visible = Math.sin(time * 5.0) > 0.2;
    seaMesh.position.y = -1.65 + Math.sin(time * 0.9) * 0.06;
    // Animate ocean ripples gently (~6Hz throttle for smooth mobile & WebGL performance)
    if (Math.abs(time - lastWaveUpdate) > 0.16) {
      lastWaveUpdate = time;
      for (let i = 0; i < posAttr.count; i++) {
        const [bx, by] = baseSeaXY[i];
        const z =
          Math.sin(bx * 0.42 + time * 1.1) * 0.16 +
          Math.cos(by * 0.34 + time * 0.85) * 0.14;
        posAttr.setZ(i, z);
      }
      posAttr.needsUpdate = true;
      seaGeo.computeVertexNormals();
    }
    if (objectiveBeacon.visible) {
      const s = 1 + Math.sin(time * 3.0) * 0.08;
      objectiveBeacon.scale.set(s, 1, s);
    }
  };

  return { group, radarDish, beaconLightMesh, objectiveBeacon, seaMesh, spotLights, applyMood, update };
}

export function createRosterPedestal(): THREE.Group {
  const g = new THREE.Group();

  // Textured circular tactical armory showcase floor
  const floorTex = getPedestalTexture();
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(4.4, 56),
    new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.42,
      metalness: 0.55,
      flatShading: false,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.02;
  floor.receiveShadow = true;
  g.add(floor);

  // Beveled outer metallic plinth rim
  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(4.45, 4.78, 0.36, 56),
    stdMat(0x162230, 0.4, 0.65),
  );
  plinth.position.y = -0.205;
  plinth.receiveShadow = true;
  g.add(plinth);

  const outerRing = new THREE.Mesh(
    new THREE.RingGeometry(3.48, 3.68, 56),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.82 }),
  );
  outerRing.rotation.x = -Math.PI / 2;
  outerRing.position.y = 0.01;
  g.add(outerRing);

  const innerRing = new THREE.Mesh(
    new THREE.RingGeometry(2.6, 2.68, 56),
    new THREE.MeshBasicMaterial({ color: 0x2dd4bf, side: THREE.DoubleSide, transparent: true, opacity: 0.55 }),
  );
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.014;
  g.add(innerRing);

  const rimGlow = new THREE.Mesh(
    new THREE.CylinderGeometry(3.55, 3.66, 0.28, 56, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  rimGlow.position.y = 0.12;
  g.add(rimGlow);

  // 4 subtle perimeter uplight emitters
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const ex = Math.cos(a) * 3.95;
    const ez = Math.sin(a) * 3.95;
    const emitter = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.1, 0.22, 2, 0.02), stdMat(0x273545, 0.35, 0.7));
    emitter.position.set(ex, 0.03, ez);
    emitter.rotation.y = -a + Math.PI / 2;
    g.add(emitter);
    const lens = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.03, 0.08),
      stdMat(0x38bdf8, 0.15, 0.1, 0x38bdf8, 2.4),
    );
    lens.position.set(ex, 0.082, ez);
    lens.rotation.y = -a + Math.PI / 2;
    g.add(lens);
  }

  return g;
}
