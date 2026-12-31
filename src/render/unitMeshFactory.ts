import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ModelStyle } from '../data/types';
import { getArmorBumpTexture } from './proceduralTextures';

export interface UnitVisual {
  root: THREE.Group;
  body: THREE.Group;
  upperBody?: THREE.Group;
  headGroup?: THREE.Group;
  weaponGroup?: THREE.Group;
  rotors?: THREE.Object3D[];
  cloakParts?: THREE.Object3D[];
  flashMeshes: THREE.Mesh[];
  originalColors: number[];
  originalEmissiveIntensities: number[];
  originalOpacities: number[];
  originalTransparents: boolean[];
  dronePivot?: THREE.Group;
  isFlying: boolean;
  baseScale: number;
  weaponTipLocal: THREE.Vector3;
  baseRing: THREE.Mesh;
  spotlightMesh?: THREE.Mesh;
}

function makeFabricMat(color: number, roughness = 0.84, metalness = 0.08): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    bumpMap: getArmorBumpTexture(),
    bumpScale: 0.015,
    flatShading: false,
  });
}

function makeArmorMat(
  color: number,
  roughness = 0.36,
  metalness = 0.42,
  emissive = 0x000000,
  emissiveIntensity = 0,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
    bumpMap: getArmorBumpTexture(),
    bumpScale: 0.012,
    flatShading: false,
  });
}

function makeMetalMat(color: number, roughness = 0.28, metalness = 0.82): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: false,
  });
}

function makeVisorMat(
  color: number,
  emissiveIntensity = 2.0,
  opacity = 1.0,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity,
    roughness: 0.12,
    metalness: 0.35,
    transparent: opacity < 1.0,
    opacity,
    flatShading: false,
  });
}

function buildMiniDrone(accent: number, rotorsOut: THREE.Object3D[], register: (m: THREE.Mesh) => THREE.Mesh): THREE.Group {
  const g = new THREE.Group();
  const body = register(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.06, 6), makeArmorMat(0x1e293b, 0.32, 0.6)));
  g.add(body);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), makeVisorMat(accent, 2.2));
  eye.position.set(0, -0.02, 0.1);
  g.add(eye);
  const bladeMat = new THREE.MeshBasicMaterial({
    color: accent,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  for (const [ox, oz] of [
    [-0.14, -0.11],
    [0.14, -0.11],
    [-0.14, 0.11],
    [0.14, 0.11],
  ]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.018, 0.02), makeMetalMat(0x334155));
    arm.position.set(ox * 0.55, 0.02, oz * 0.55);
    arm.rotation.y = Math.atan2(oz, ox);
    g.add(arm);
    const rGrp = new THREE.Group();
    rGrp.position.set(ox, 0.042, oz);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.075, 10), bladeMat);
    disc.rotation.x = -Math.PI / 2;
    rGrp.add(disc);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.008, 0.014), makeMetalMat(0xcbd5e1, 0.3, 0.7));
    rGrp.add(bar);
    g.add(rGrp);
    rotorsOut.push(rGrp);
  }
  return g;
}

export function createUnitVisual(style: ModelStyle, accentHex: string): UnitVisual {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const flashMeshes: THREE.Mesh[] = [];
  const originalColors: number[] = [];
  const originalEmissiveIntensities: number[] = [];
  const originalOpacities: number[] = [];
  const originalTransparents: boolean[] = [];
  const rotors: THREE.Object3D[] = [];
  const cloakParts: THREE.Object3D[] = [];

  const register = (mesh: THREE.Mesh): THREE.Mesh => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const mat = mesh.material;
    if (mat instanceof THREE.MeshStandardMaterial) {
      flashMeshes.push(mesh);
      originalColors.push(mat.emissive.getHex());
      originalEmissiveIntensities.push(mat.emissiveIntensity);
      originalOpacities.push(mat.opacity);
      originalTransparents.push(mat.transparent);
    }
    return mesh;
  };

  // Softer contact shadow paired with real PCF soft directional shadows
  const shadowGeo = new THREE.CircleGeometry(
    style === 'enemy_boss' ? 0.94 : style === 'shield' ? 0.64 : 0.5,
    24,
  );
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x04070c,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.018;
  root.add(shadow);

  const accent = new THREE.Color(accentHex).getHex();
  const isEnemy =
    style === 'enemy_trooper' ||
    style === 'enemy_boss' ||
    style === 'enemy_hvt' ||
    style === 'enemy_drone';

  const outerR = style === 'enemy_boss' ? 0.84 : style === 'shield' ? 0.61 : 0.52;
  const innerR = style === 'enemy_boss' ? 0.75 : style === 'shield' ? 0.54 : 0.46;
  const ringMat = new THREE.MeshBasicMaterial({
    color: isEnemy ? 0xef4444 : accent,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: style === 'enemy_boss' ? 0.86 : style === 'enemy_hvt' ? 0.76 : 0.5,
  });
  const baseRing = new THREE.Mesh(new THREE.RingGeometry(innerR, outerR, 32), ringMat);
  baseRing.rotation.x = -Math.PI / 2;
  baseRing.position.y = 0.025;
  root.add(baseRing);

  const innerAccent = new THREE.Mesh(
    new THREE.RingGeometry(innerR - 0.08, innerR - 0.055, 32),
    new THREE.MeshBasicMaterial({
      color: isEnemy ? 0xfca5a5 : accent,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.25,
    }),
  );
  innerAccent.rotation.x = -Math.PI / 2;
  innerAccent.position.y = 0.022;
  root.add(innerAccent);

  // Flying stealth military quadcopter
  if (style === 'enemy_drone') {
    const hullMat = makeArmorMat(0x232d3b, 0.34, 0.62);
    const carbonMat = makeMetalMat(0x18202c, 0.4, 0.75);

    const chassis = register(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.16, 6), hullMat));
    chassis.position.y = 1.46;
    body.add(chassis);

    const canopy = register(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.27, 0.1, 6), makeArmorMat(0x334155, 0.26, 0.68)));
    canopy.position.y = 1.57;
    body.add(canopy);

    // Status LED strip wrapping nose
    const ledStrip = register(new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.03, 0.1, 2, 0.01), makeVisorMat(0xf43f5e, 2.2)));
    ledStrip.position.set(0, 1.49, 0.28);
    body.add(ledStrip);

    // Underslung camera/laser gimbal pod
    const gimbalMount = register(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.1, 10), carbonMat));
    gimbalMount.position.set(0, 1.34, 0.12);
    body.add(gimbalMount);
    const pod = register(new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), hullMat));
    pod.position.set(0, 1.29, 0.16);
    body.add(pod);
    const lens = register(new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), makeVisorMat(0xf43f5e, 2.6)));
    lens.position.set(0, 1.29, 0.25);
    body.add(lens);

    // Twin micro-missile pods
    for (const mx of [-0.26, 0.26]) {
      const tube = register(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.34, 8), carbonMat));
      tube.rotation.x = Math.PI / 2;
      tube.position.set(mx, 1.36, 0.04);
      body.add(tube);
      const warhead = register(new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.07, 8), makeVisorMat(0xfb7185, 1.4)));
      warhead.rotation.x = Math.PI / 2;
      warhead.position.set(mx, 1.36, 0.24);
      body.add(warhead);
    }

    // 4 angled carbon-fiber arms + motor bells + actively spinning rotor assemblies
    const blurMat = new THREE.MeshBasicMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const armOffsets: [number, number][] = [
      [-0.46, -0.36],
      [0.46, -0.36],
      [-0.46, 0.36],
      [0.46, 0.36],
    ];
    for (const [ox, oz] of armOffsets) {
      const armLen = Math.hypot(ox, oz) * 0.92;
      const arm = register(new THREE.Mesh(new RoundedBoxGeometry(armLen, 0.048, 0.055, 2, 0.015), carbonMat));
      arm.position.set(ox * 0.5, 1.48, oz * 0.5);
      arm.rotation.y = -Math.atan2(oz, ox);
      body.add(arm);

      const bell = register(new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, 0.08, 10), makeArmorMat(0x475569, 0.35, 0.72)));
      bell.position.set(ox, 1.52, oz);
      body.add(bell);

      const rotorGrp = new THREE.Group();
      rotorGrp.position.set(ox, 1.585, oz);
      const blur = new THREE.Mesh(new THREE.CircleGeometry(0.26, 18), blurMat);
      blur.rotation.x = -Math.PI / 2;
      rotorGrp.add(blur);
      const rim = new THREE.Mesh(
        new THREE.RingGeometry(0.23, 0.26, 18),
        new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }),
      );
      rim.rotation.x = -Math.PI / 2;
      rotorGrp.add(rim);
      const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.01, 0.036), makeMetalMat(0xe2e8f0, 0.3, 0.65));
      const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.01, 0.48), makeMetalMat(0xe2e8f0, 0.3, 0.65));
      rotorGrp.add(blade1, blade2);
      body.add(rotorGrp);
      rotors.push(rotorGrp);
    }

    return {
      root,
      body,
      rotors,
      flashMeshes,
      originalColors,
      originalEmissiveIntensities,
      originalOpacities,
      originalTransparents,
      isFlying: true,
      baseScale: 1,
      weaponTipLocal: new THREE.Vector3(0, 1.32, 0.4),
      baseRing,
    };
  }

  // Humanoid proportions & tactical palettes
  const isBoss = style === 'enemy_boss';
  const isHvt = style === 'enemy_hvt';

  const baseScale = isBoss ? 1.36 : isHvt ? 1.08 : 1.0;
  if (style === 'shield') {
    body.scale.set(1.14, 1.05, 1.14);
  } else {
    body.scale.setScalar(baseScale);
  }

  const palette = (() => {
    switch (style) {
      case 'nvg': return { fabric: 0x1a2b42, armor: 0x24456c, vest: 0x122236, helmet: 0x1c3252, mask: 0x111827, skin: 0xcfa582, trim: accent, boot: 0x0f1722 };
      case 'intel': return { fabric: 0x143340, armor: 0x175a6f, vest: 0x0e2a36, helmet: 0x114050, mask: 0x0c1922, skin: 0xc89e7c, trim: accent, boot: 0x0f1820 };
      case 'shield': return { fabric: 0x1b2c3d, armor: 0x294b69, vest: 0x132230, helmet: 0x1d344a, mask: 0x121922, skin: 0xc49a79, trim: accent, boot: 0x0e141d };
      case 'sniper': return { fabric: 0x2f3528, armor: 0x3e4634, vest: 0x21261c, helmet: 0x323a2b, mask: 0x1b2117, skin: 0xc59d7c, trim: accent, boot: 0x161914 };
      case 'stealth': return { fabric: 0x0d2621, armor: 0x113d34, vest: 0x0a1c18, helmet: 0x0c2c25, mask: 0x071412, skin: 0xb9967c, trim: accent, boot: 0x091110 };
      case 'drone': return { fabric: 0x262930, armor: 0x85661b, vest: 0x262116, helmet: 0x6b5318, mask: 0x171a20, skin: 0xcba180, trim: accent, boot: 0x14171d };
      case 'arc': return { fabric: 0x1e162e, armor: 0x352158, vest: 0x160e26, helmet: 0x3b2462, mask: 0x110c1c, skin: 0xbc9881, trim: accent, boot: 0x110e19 };
      case 'pyro': return { fabric: 0x2c1b1b, armor: 0x562520, vest: 0x241413, helmet: 0x3b1c19, mask: 0x171314, skin: 0xb48c72, trim: accent, boot: 0x151112 };
      case 'enemy_boss': return { fabric: 0x221a1c, armor: 0x452a2b, vest: 0x1e1416, helmet: 0x331f21, mask: 0x130e10, skin: 0xa68571, trim: accent, boot: 0x120f12 };
      case 'enemy_hvt': return { fabric: 0x26201c, armor: 0x4a3828, vest: 0x201915, helmet: 0x36281d, mask: 0x171311, skin: 0xb38c73, trim: 0xf97316, boot: 0x141315 };
      default: return { fabric: 0x21272e, armor: 0x363f49, vest: 0x1a2026, helmet: 0x282f37, mask: 0x13161b, skin: 0xc8a07e, trim: 0xe11d48, boot: 0x12151a };
    }
  })();

  const fabMat = makeFabricMat(palette.fabric);
  const armMat = makeArmorMat(palette.armor);
  const vestMat = makeFabricMat(palette.vest, 0.78, 0.16);
  const helmMat = makeArmorMat(palette.helmet, 0.34, 0.45);
  const maskMat = makeFabricMat(palette.mask, 0.88, 0.06);
  const bootMat = makeArmorMat(palette.boot, 0.52, 0.25);
  const metalMat = makeMetalMat(0x1e293b);
  const darkGunMat = makeMetalMat(0x0f172a, 0.26, 0.84);
  const skinMat = new THREE.MeshStandardMaterial({ color: palette.skin, roughness: 0.72, metalness: 0.04, flatShading: false });
  const trimMat = makeVisorMat(palette.trim, 1.5);

  // === Grounded Athletic Combat-Stance Legs ===
  const buildLeg = (side: -1 | 1) => {
    const legGrp = new THREE.Group();
    const zStance = side < 0 ? 0.06 : -0.05;
    legGrp.position.set(side * 0.145, 0, zStance);
    legGrp.rotation.y = side * 0.08;

    // Multi-part combat boot grounded cleanly at y = 0
    const sole = register(new THREE.Mesh(new RoundedBoxGeometry(0.155, 0.055, 0.26, 2, 0.015), makeMetalMat(0x0b0f14, 0.65, 0.2)));
    sole.position.set(0, 0.0275, 0.04);
    legGrp.add(sole);

    const toe = register(new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.09, 0.22, 2, 0.03), bootMat));
    toe.position.set(0, 0.085, 0.035);
    legGrp.add(toe);

    const cuff = register(new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.084, 0.12, 10), bootMat));
    cuff.position.set(0, 0.17, -0.01);
    legGrp.add(cuff);

    // Shin & angled armored greave
    const shin = register(new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.22, 5, 10), fabMat));
    shin.position.set(0, 0.31, -0.015);
    shin.rotation.x = side < 0 ? -0.06 : 0.05;
    legGrp.add(shin);

    const greave = register(new THREE.Mesh(new RoundedBoxGeometry(0.115, 0.22, 0.06, 2, 0.02), armMat));
    greave.position.set(0, 0.3, 0.055);
    greave.rotation.x = side < 0 ? -0.06 : 0.05;
    legGrp.add(greave);

    // Beveled knee pad
    const knee = register(new THREE.Mesh(new RoundedBoxGeometry(0.125, 0.11, 0.075, 2, 0.028), makeArmorMat(0x1f2937, 0.32, 0.52)));
    knee.position.set(0, 0.44, 0.07);
    legGrp.add(knee);

    // Sculpted thigh
    const thigh = register(new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.22, 5, 10), fabMat));
    thigh.position.set(0, 0.58, -0.005);
    thigh.rotation.x = side < 0 ? 0.08 : -0.06;
    legGrp.add(thigh);

    // Right thigh drop-leg holster / left thigh utility pouch
    const rig = register(new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.16, 0.12, 2, 0.018), vestMat));
    rig.position.set(side * 0.095, 0.57, 0.01);
    legGrp.add(rig);

    return legGrp;
  };
  body.add(buildLeg(-1));
  body.add(buildLeg(1));

  // === Pelvis & Tactical Utility Belt ===
  const pelvis = register(new THREE.Mesh(new RoundedBoxGeometry(0.39, 0.16, 0.25, 2, 0.05), fabMat));
  pelvis.position.set(0, 0.72, 0);
  body.add(pelvis);

  const belt = register(new THREE.Mesh(new RoundedBoxGeometry(0.43, 0.065, 0.285, 2, 0.015), vestMat));
  belt.position.set(0, 0.77, 0);
  body.add(belt);

  const buckle = register(new THREE.Mesh(new RoundedBoxGeometry(0.09, 0.065, 0.035, 2, 0.008), makeMetalMat(0x64748b, 0.3, 0.85)));
  buckle.position.set(0, 0.77, 0.15);
  body.add(buckle);

  for (const [px, pz, rotY] of [
    [-0.18, 0.11, -0.3],
    [0.18, 0.11, 0.3],
    [0, -0.155, 0],
  ] as [number, number, number][]) {
    const pouch = register(new THREE.Mesh(new RoundedBoxGeometry(0.095, 0.11, 0.065, 2, 0.015), armMat));
    pouch.position.set(px, 0.75, pz);
    pouch.rotation.y = rotY;
    body.add(pouch);
  }

  // === Articulated Upper Body (pivoted at waist y = 0.76 for breathing/recoil) ===
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.76, 0);
  body.add(upperBody);

  // Tapered athletic torso
  const abdomen = register(new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.22, 0.24, 2, 0.055), fabMat));
  abdomen.position.set(0, 0.14, 0);
  upperBody.add(abdomen);

  const chest = register(new THREE.Mesh(new RoundedBoxGeometry(0.48, 0.34, 0.285, 2, 0.065), fabMat));
  chest.position.set(0, 0.37, 0);
  upperBody.add(chest);

  // Layered beveled ballistic plate carrier (front & rear)
  const frontPlate = register(new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.32, 0.09, 2, 0.025), armMat));
  frontPlate.position.set(0, 0.35, 0.13);
  frontPlate.rotation.x = -0.05;
  upperBody.add(frontPlate);

  const rearPlate = register(new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.34, 0.085, 2, 0.025), armMat));
  rearPlate.position.set(0, 0.36, -0.13);
  upperBody.add(rearPlate);

  // Shoulder straps
  for (const sx of [-0.14, 0.14]) {
    const strap = register(new THREE.Mesh(new RoundedBoxGeometry(0.075, 0.11, 0.3, 2, 0.018), vestMat));
    strap.position.set(sx, 0.51, 0);
    upperBody.add(strap);
  }

  // 3 front magazine pouches
  for (const mx of [-0.11, 0, 0.11]) {
    const magPouch = register(new THREE.Mesh(new RoundedBoxGeometry(0.085, 0.135, 0.065, 2, 0.014), vestMat));
    magPouch.position.set(mx, 0.23, 0.185);
    upperBody.add(magPouch);
  }

  // Glowing tactical chest chevron/strip
  const strip = register(new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.042, 0.035, 2, 0.01), trimMat));
  strip.position.set(0, 0.41, 0.175);
  upperBody.add(strip);

  // Compact hydration / comms pack on rear (bespoke roles layer over it)
  const basePack = register(new THREE.Mesh(new RoundedBoxGeometry(0.27, 0.28, 0.11, 2, 0.03), vestMat));
  basePack.position.set(0, 0.37, -0.2);
  upperBody.add(basePack);

  // Neck & balaclava collar
  const collar = register(new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.145, 0.13, 12), maskMat));
  collar.position.set(0, 0.55, 0);
  upperBody.add(collar);

  // === Sculpted Head Group (pivoted at y = 0.64 local → y = 1.40 world) ===
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.64, 0.01);
  upperBody.add(headGroup);

  const cranium = register(new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 12), skinMat));
  cranium.scale.set(0.96, 1.06, 1.0);
  cranium.position.set(0, 0.07, 0);
  headGroup.add(cranium);

  // Tactical half-mask / balaclava lower jaw wrap
  const jawMask = register(new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.118, 0.11, 14), maskMat));
  jawMask.position.set(0, 0.02, 0.012);
  jawMask.scale.set(1.0, 1.0, 1.06);
  headGroup.add(jawMask);

  // Curved FAST ballistic helmet dome + brim rim + ARC rails + NVG shroud
  const helmetDome = register(
    new THREE.Mesh(new THREE.SphereGeometry(0.154, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), helmMat),
  );
  helmetDome.scale.set(1.0, 1.02, 1.08);
  helmetDome.position.set(0, 0.088, -0.01);
  helmetDome.rotation.x = -0.14;
  headGroup.add(helmetDome);

  const helmetRim = register(new THREE.Mesh(new THREE.TorusGeometry(0.148, 0.018, 6, 18), vestMat));
  helmetRim.rotation.x = Math.PI / 2 - 0.14;
  helmetRim.position.set(0, 0.085, -0.008);
  headGroup.add(helmetRim);

  // Side ARC rails & Comtac tactical headset
  for (const hx of [-0.148, 0.148]) {
    const earCup = register(new THREE.Mesh(new RoundedBoxGeometry(0.055, 0.095, 0.085, 2, 0.02), makeArmorMat(0x1f2937, 0.4, 0.5)));
    earCup.position.set(hx, 0.055, -0.01);
    headGroup.add(earCup);
    const arcRail = register(new THREE.Mesh(new RoundedBoxGeometry(0.025, 0.032, 0.15, 2, 0.008), metalMat));
    arcRail.position.set(hx * 0.98, 0.115, 0.0);
    headGroup.add(arcRail);
  }
  const micBoom = register(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.13, 6), metalMat));
  micBoom.rotation.z = Math.PI / 2 - 0.25;
  micBoom.rotation.y = 0.55;
  micBoom.position.set(-0.085, 0.015, 0.12);
  headGroup.add(micBoom);

  const nvgShroud = register(new THREE.Mesh(new RoundedBoxGeometry(0.075, 0.06, 0.04, 2, 0.01), metalMat));
  nvgShroud.position.set(0, 0.155, 0.14);
  headGroup.add(nvgShroud);

  // === Articulated Arms ===
  const dualWield = style === 'stealth';
  const shieldArm = style === 'shield';

  // Right arm (weapon grip stance)
  const shR = register(new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 10), armMat));
  shR.position.set(0.28, 0.45, 0);
  upperBody.add(shR);
  const upArmR = register(new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.19, 4, 8), fabMat));
  upArmR.position.set(0.31, 0.34, 0.055);
  upArmR.rotation.set(-0.52, 0, -0.14);
  upperBody.add(upArmR);
  const elbowR = register(new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8), vestMat));
  elbowR.position.set(0.32, 0.24, 0.12);
  upperBody.add(elbowR);
  const loArmR = register(new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.18, 4, 8), fabMat));
  loArmR.position.set(0.27, 0.255, 0.25);
  loArmR.rotation.set(Math.PI / 2 - 0.18, -0.25, 0);
  upperBody.add(loArmR);
  const gloveR = register(new THREE.Mesh(new RoundedBoxGeometry(0.085, 0.08, 0.095, 2, 0.02), bootMat));
  gloveR.position.set(0.24, 0.26, 0.36);
  upperBody.add(gloveR);

  // Left arm (supports handguard, shield, or offhand blade)
  const shL = register(new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 10), armMat));
  shL.position.set(-0.28, 0.45, 0);
  upperBody.add(shL);
  if (dualWield) {
    const upArmL = register(new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.19, 4, 8), fabMat));
    upArmL.position.set(-0.31, 0.34, 0.055);
    upArmL.rotation.set(-0.52, 0, 0.14);
    upperBody.add(upArmL);
    const loArmL = register(new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.18, 4, 8), fabMat));
    loArmL.position.set(-0.28, 0.255, 0.25);
    loArmL.rotation.set(Math.PI / 2 - 0.18, 0.2, 0);
    upperBody.add(loArmL);
    const gloveL = register(new THREE.Mesh(new RoundedBoxGeometry(0.085, 0.08, 0.095, 2, 0.02), bootMat));
    gloveL.position.set(-0.26, 0.26, 0.36);
    upperBody.add(gloveL);
  } else if (shieldArm) {
    const upArmL = register(new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.2, 4, 8), armMat));
    upArmL.position.set(-0.33, 0.34, 0.09);
    upArmL.rotation.set(-0.65, 0, 0.12);
    upperBody.add(upArmL);
    const loArmL = register(new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.18, 4, 8), fabMat));
    loArmL.position.set(-0.31, 0.26, 0.25);
    loArmL.rotation.set(Math.PI / 2 - 0.1, 0.12, 0);
    upperBody.add(loArmL);
    const gloveL = register(new THREE.Mesh(new RoundedBoxGeometry(0.095, 0.09, 0.1, 2, 0.02), bootMat));
    gloveL.position.set(-0.29, 0.24, 0.35);
    upperBody.add(gloveL);
  } else {
    const upArmL = register(new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.2, 4, 8), fabMat));
    upArmL.position.set(-0.24, 0.33, 0.11);
    upArmL.rotation.set(-0.72, 0.35, 0.28);
    upperBody.add(upArmL);
    const loArmL = register(new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.22, 4, 8), fabMat));
    loArmL.position.set(-0.04, 0.25, 0.33);
    loArmL.rotation.set(Math.PI / 2 - 0.08, 0.92, 0);
    upperBody.add(loArmL);
    const gloveL = register(new THREE.Mesh(new RoundedBoxGeometry(0.082, 0.075, 0.09, 2, 0.02), bootMat));
    gloveL.position.set(0.14, 0.24, 0.44);
    upperBody.add(gloveL);
  }

  // === Dedicated Weapon Group (kicks cleanly on recoil) ===
  const weaponGroup = new THREE.Group();
  weaponGroup.position.set(0, 0.26, 0);
  upperBody.add(weaponGroup);

  let dronePivot: THREE.Group | undefined;
  let weaponTipLocal = new THREE.Vector3(0.22, 1.02, 0.96);

  if (style === 'nvg') {
    // Cyan sloped shoulder pauldrons + rear NVG battery pack
    const pauldronGeo = new RoundedBoxGeometry(0.21, 0.13, 0.23, 2, 0.035);
    for (const sx of [-0.31, 0.31]) {
      const p = register(new THREE.Mesh(pauldronGeo, makeArmorMat(0x38bdf8, 0.3, 0.5, 0x38bdf8, 0.38)));
      p.position.set(sx, 0.48, 0);
      p.rotation.z = sx < 0 ? 0.28 : -0.28;
      upperBody.add(p);
    }
    const batt = register(new THREE.Mesh(new RoundedBoxGeometry(0.13, 0.06, 0.07, 2, 0.015), vestMat));
    batt.position.set(0, 0.12, -0.16);
    headGroup.add(batt);

    // Quad-tube panoramic GPNVG-18
    const bridge = register(new THREE.Mesh(new RoundedBoxGeometry(0.25, 0.048, 0.08, 2, 0.012), metalMat));
    bridge.position.set(0, 0.11, 0.165);
    headGroup.add(bridge);
    const gpnvgAngles = [-0.28, -0.09, 0.09, 0.28];
    [-0.095, -0.032, 0.032, 0.095].forEach((gx, i) => {
      const housing = register(new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.085, 8), darkGunMat));
      housing.rotation.x = Math.PI / 2;
      housing.rotation.z = gpnvgAngles[i];
      housing.position.set(gx, 0.092, 0.205);
      headGroup.add(housing);
      const lens = register(new THREE.Mesh(new THREE.CircleGeometry(0.02, 8), makeVisorMat(0x38bdf8, 2.6)));
      lens.position.set(gx, 0.092, 0.25);
      headGroup.add(lens);
    });

    // Multi-part MK18 tactical carbine w/ suppressor, holo sight & flash launcher
    const wx = 0.22;
    const stock = register(new THREE.Mesh(new RoundedBoxGeometry(0.065, 0.11, 0.2, 2, 0.015), darkGunMat));
    stock.position.set(wx, 0.01, 0.23);
    const receiver = register(new THREE.Mesh(new RoundedBoxGeometry(0.078, 0.105, 0.34, 2, 0.015), makeMetalMat(0x1e293b, 0.32, 0.78)));
    receiver.position.set(wx, 0.02, 0.44);
    const mag = register(new THREE.Mesh(new RoundedBoxGeometry(0.048, 0.15, 0.07, 2, 0.01), darkGunMat));
    mag.position.set(wx, -0.08, 0.46);
    mag.rotation.x = 0.22;
    const rail = register(new THREE.Mesh(new RoundedBoxGeometry(0.07, 0.072, 0.28, 2, 0.01), makeMetalMat(0x334155, 0.36, 0.72)));
    rail.position.set(wx, 0.025, 0.68);
    const sup = register(new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.22, 10), darkGunMat));
    sup.rotation.x = Math.PI / 2;
    sup.position.set(wx, 0.025, 0.89);
    const holo = register(new THREE.Mesh(new RoundedBoxGeometry(0.056, 0.052, 0.09, 2, 0.008), makeVisorMat(0x38bdf8, 1.9)));
    holo.position.set(wx, 0.09, 0.42);
    const flashLaunch = register(new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.22, 8), makeMetalMat(0x475569)));
    flashLaunch.rotation.x = Math.PI / 2;
    flashLaunch.position.set(wx, -0.04, 0.66);
    weaponGroup.add(stock, receiver, mag, rail, sup, holo, flashLaunch);
    weaponTipLocal = new THREE.Vector3(wx, 1.04, 1.02);
  } else if (style === 'intel') {
    // Twin angled parabolic radar dishes on armored EW pack
    const pack = register(new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.42, 0.16, 2, 0.035), makeArmorMat(0x0f303e, 0.35, 0.5)));
    pack.position.set(0, 0.36, -0.22);
    upperBody.add(pack);
    for (const dx of [-0.24, 0.24]) {
      const stalk = register(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.26, 6), metalMat));
      stalk.position.set(dx * 0.72, 0.62, -0.24);
      stalk.rotation.z = dx < 0 ? 0.3 : -0.3;
      upperBody.add(stalk);
      const dish = register(new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), makeArmorMat(0x2dd4bf, 0.28, 0.55, 0x2dd4bf, 0.42)));
      dish.rotation.x = Math.PI / 2 + 0.55;
      dish.rotation.z = dx < 0 ? -0.35 : 0.35;
      dish.position.set(dx, 0.75, -0.28);
      upperBody.add(dish);
      const feed = register(new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), makeVisorMat(0x99f6e4, 2.2)));
      feed.position.set(dx, 0.76, -0.21);
      upperBody.add(feed);
    }

    // Curved wrap-around AR visor + antenna
    const visor = register(new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.142, 0.072, 16, 1, true, -0.85, 1.7), makeVisorMat(0x2dd4bf, 2.2, 0.92)));
    visor.position.set(0, 0.085, 0.015);
    headGroup.add(visor);
    const ant = register(new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.014, 0.28, 6), metalMat));
    ant.position.set(0.13, 0.24, -0.06);
    headGroup.add(ant);

    // Detailed orbiting mini recon quadcopter
    dronePivot = new THREE.Group();
    dronePivot.position.set(0, 2.08, 0);
    const mini = buildMiniDrone(0x2dd4bf, rotors, register);
    mini.position.set(0.56, 0, 0.12);
    dronePivot.add(mini);
    const scanRing = new THREE.Mesh(
      new THREE.RingGeometry(0.22, 0.26, 20),
      new THREE.MeshBasicMaterial({ color: 0x2dd4bf, side: THREE.DoubleSide, transparent: true, opacity: 0.6 }),
    );
    scanRing.rotation.x = -Math.PI / 2;
    scanRing.position.set(0.56, -0.1, 0.12);
    dronePivot.add(scanRing);
    body.add(dronePivot);

    // Suppressed tactical PDW
    const wx = 0.22;
    const bodyG = register(new THREE.Mesh(new RoundedBoxGeometry(0.072, 0.1, 0.42, 2, 0.015), darkGunMat));
    bodyG.position.set(wx, 0.01, 0.46);
    const extMag = register(new THREE.Mesh(new RoundedBoxGeometry(0.04, 0.15, 0.055, 2, 0.008), metalMat));
    extMag.position.set(wx, -0.08, 0.42);
    const sup = register(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.24, 10), makeArmorMat(0x2dd4bf, 0.3, 0.6, 0x2dd4bf, 0.55)));
    sup.rotation.x = Math.PI / 2;
    sup.position.set(wx, 0.015, 0.77);
    const peq = register(new THREE.Mesh(new RoundedBoxGeometry(0.048, 0.036, 0.09, 2, 0.006), makeVisorMat(0x5eead4, 1.5)));
    peq.position.set(wx + 0.03, 0.075, 0.54);
    weaponGroup.add(bodyG, extMag, sup, peq);
    weaponTipLocal = new THREE.Vector3(wx, 1.03, 0.94);
  } else if (style === 'shield') {
    // Heavy juggernaut pauldrons + bicep plates + reinforced visor
    for (const sx of [-0.34, 0.34]) {
      const p = register(new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.19, 0.28, 2, 0.045), makeArmorMat(0x2e5377, 0.32, 0.52)));
      p.position.set(sx, 0.47, 0);
      p.rotation.z = sx < 0 ? 0.22 : -0.22;
      upperBody.add(p);
      const bi = register(new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.14, 0.16, 2, 0.03), armMat));
      bi.position.set(sx * 0.98, 0.32, 0.02);
      upperBody.add(bi);
    }
    const visor = register(new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.068, 0.06, 2, 0.015), makeVisorMat(0x60a5fa, 2.0)));
    visor.position.set(0, 0.082, 0.15);
    headGroup.add(visor);
    const brow = register(new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.045, 0.14, 2, 0.012), helmMat));
    brow.position.set(0, 0.135, 0.115);
    headGroup.add(brow);

    // Multi-part curved ballistic shield with side wings, glowing viewport & strobe bar
    const shieldGrp = new THREE.Group();
    shieldGrp.position.set(-0.32, 0.14, 0.42);
    shieldGrp.rotation.y = 0.24;
    const sMain = register(new THREE.Mesh(new RoundedBoxGeometry(0.56, 1.18, 0.095, 2, 0.03), makeArmorMat(0x16283a, 0.28, 0.68)));
    shieldGrp.add(sMain);
    for (const wx of [-0.31, 0.31]) {
      const wing = register(new THREE.Mesh(new RoundedBoxGeometry(0.14, 1.1, 0.085, 2, 0.025), makeArmorMat(0x1e3a52, 0.32, 0.6)));
      wing.position.set(wx, 0, -0.04);
      wing.rotation.y = wx < 0 ? -0.45 : 0.45;
      shieldGrp.add(wing);
    }
    const eRim = register(new THREE.Mesh(new RoundedBoxGeometry(0.62, 1.22, 0.035, 2, 0.015), makeVisorMat(0x60a5fa, 1.35, 0.85)));
    eRim.position.set(0, 0, -0.04);
    shieldGrp.add(eRim);
    const port = register(new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.14, 0.115, 2, 0.02), makeVisorMat(0x93c5fd, 2.0, 0.82)));
    port.position.set(0, 0.34, 0.01);
    shieldGrp.add(port);
    const strobe = register(new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.045, 0.04, 2, 0.01), makeVisorMat(0xe0f2fe, 2.6)));
    strobe.position.set(0, 0.47, 0.055);
    shieldGrp.add(strobe);
    upperBody.add(shieldGrp);

    // Heavy breacher shotgun w/ drum & pump forend
    const wx = 0.26;
    const gunBody = register(new THREE.Mesh(new RoundedBoxGeometry(0.095, 0.125, 0.56, 2, 0.02), darkGunMat));
    gunBody.position.set(wx, 0.01, 0.52);
    const barrel = register(new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.36, 10), metalMat));
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(wx, 0.03, 0.8);
    const drum = register(new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.09, 12), makeMetalMat(0x334155)));
    drum.rotation.x = Math.PI / 2;
    drum.position.set(wx, -0.06, 0.48);
    weaponGroup.add(gunBody, barrel, drum);
    weaponTipLocal = new THREE.Vector3(wx, 1.02, 1.0);
  } else if (style === 'sniper') {
    // Sculpted layered ghillie hood & draped shoulder mantle (NO pointy cone!)
    const hoodDome = register(
      new THREE.Mesh(new THREE.SphereGeometry(0.195, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.65), makeFabricMat(0x2f3b31, 0.92, 0.04)),
    );
    hoodDome.scale.set(1.06, 1.02, 1.18);
    hoodDome.position.set(0, 0.1, -0.03);
    hoodDome.rotation.x = -0.18;
    headGroup.add(hoodDome);
    const hoodBrim = register(new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.038, 6, 14, Math.PI * 1.2), makeFabricMat(0x3b483a, 0.94, 0.04)));
    hoodBrim.position.set(0, 0.1, 0.065);
    hoodBrim.rotation.set(0.35, 0, Math.PI * -0.1);
    headGroup.add(hoodBrim);

    // Layered shoulder/back cloak pieces registered in cloakParts for wind sway
    const mantle = register(new THREE.Mesh(new RoundedBoxGeometry(0.64, 0.18, 0.34, 2, 0.065), makeFabricMat(0x2c372d, 0.92, 0.04)));
    mantle.position.set(0, 0.48, -0.07);
    upperBody.add(mantle);
    const cloakMain = register(new THREE.Mesh(new RoundedBoxGeometry(0.58, 0.78, 0.07, 2, 0.025), makeFabricMat(0x263128, 0.94, 0.04)));
    cloakMain.position.set(0, 0.14, -0.22);
    cloakMain.rotation.x = 0.16;
    upperBody.add(cloakMain);
    const cloakTrim = register(new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.56, 0.055, 2, 0.02), makeFabricMat(0x3d4834, 0.92, 0.04)));
    cloakTrim.position.set(-0.08, 0.22, -0.255);
    cloakTrim.rotation.set(0.2, 0.06, -0.06);
    upperBody.add(cloakTrim);
    cloakParts.push(cloakMain, cloakTrim);

    // Amber rangefinder monocle
    const rfRim = register(new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.048, 0.06, 10), darkGunMat));
    rfRim.rotation.x = Math.PI / 2;
    rfRim.position.set(0.065, 0.085, 0.15);
    headGroup.add(rfRim);
    const rfLens = register(new THREE.Mesh(new THREE.CircleGeometry(0.036, 10), makeVisorMat(0xf59e0b, 2.6)));
    rfLens.position.set(0.065, 0.085, 0.183);
    headGroup.add(rfLens);

    // Ultra-detailed magnetic rail sniper rifle
    const wx = 0.23;
    const stock = register(new THREE.Mesh(new RoundedBoxGeometry(0.058, 0.11, 0.28, 2, 0.014), makeMetalMat(0x293026, 0.55, 0.45)));
    stock.position.set(wx, 0.0, 0.18);
    const receiver = register(new THREE.Mesh(new RoundedBoxGeometry(0.078, 0.11, 0.44, 2, 0.015), darkGunMat));
    receiver.position.set(wx, 0.02, 0.5);
    const railUpper = register(new THREE.Mesh(new RoundedBoxGeometry(0.068, 0.032, 0.86, 2, 0.008), metalMat));
    railUpper.position.set(wx, 0.052, 1.08);
    const railLower = register(new THREE.Mesh(new RoundedBoxGeometry(0.068, 0.032, 0.86, 2, 0.008), metalMat));
    railLower.position.set(wx, -0.008, 1.08);
    const plasmaCore = register(new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.032, 0.82), makeVisorMat(0xf59e0b, 2.4)));
    plasmaCore.position.set(wx, 0.022, 1.06);
    const brake = register(new THREE.Mesh(new RoundedBoxGeometry(0.095, 0.09, 0.12, 2, 0.012), darkGunMat));
    brake.position.set(wx, 0.022, 1.54);
    const scope = register(new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.034, 0.36, 12), darkGunMat));
    scope.rotation.x = Math.PI / 2;
    scope.position.set(wx, 0.11, 0.54);
    const scopeLens = register(new THREE.Mesh(new THREE.CircleGeometry(0.032, 10), makeVisorMat(0xfbbf24, 2.2)));
    scopeLens.position.set(wx, 0.11, 0.722);
    // Folded bipod legs
    for (const bx of [-0.045, 0.045]) {
      const bip = register(new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.24, 6), metalMat));
      bip.rotation.x = Math.PI / 2 - 0.16;
      bip.position.set(wx + bx, -0.05, 0.96);
      weaponGroup.add(bip);
    }
    weaponGroup.add(stock, receiver, railUpper, railLower, plasmaCore, brake, scope, scopeLens);
    weaponTipLocal = new THREE.Vector3(wx, 1.04, 1.6);
  } else if (style === 'stealth') {
    // Wrapped tactical neck scarf + trailing scarf tail
    const scarf = register(new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.15, 0.34, 2, 0.05), makeFabricMat(0x064e3b, 0.88, 0.06)));
    scarf.position.set(0, 0.53, 0.01);
    scarf.rotation.z = -0.1;
    upperBody.add(scarf);
    const scarfTail1 = register(new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.56, 0.045, 2, 0.016), makeArmorMat(0x10b981, 0.55, 0.2, 0x10b981, 0.45)));
    scarfTail1.position.set(-0.19, 0.29, -0.22);
    scarfTail1.rotation.set(0.28, 0.08, 0.18);
    upperBody.add(scarfTail1);
    const scarfTail2 = register(new THREE.Mesh(new RoundedBoxGeometry(0.09, 0.42, 0.04, 2, 0.014), makeFabricMat(0x065f46, 0.85, 0.1)));
    scarfTail2.position.set(-0.1, 0.34, -0.25);
    scarfTail2.rotation.set(0.36, -0.12, 0.06);
    upperBody.add(scarfTail2);
    cloakParts.push(scarfTail1, scarfTail2);

    // Twin slanted emerald optics
    for (const side of [-1, 1]) {
      const optic = register(new THREE.Mesh(new RoundedBoxGeometry(0.085, 0.038, 0.045, 2, 0.01), makeVisorMat(0x34d399, 2.5)));
      optic.position.set(side * 0.056, 0.086, 0.145);
      optic.rotation.z = side * 0.24;
      headGroup.add(optic);
    }

    // Dual tapered cyber-blades w/ detailed hilts & energy edges
    for (const bx of [-0.27, 0.25]) {
      const hilt = register(new THREE.Mesh(new RoundedBoxGeometry(0.048, 0.055, 0.18, 2, 0.01), darkGunMat));
      hilt.position.set(bx, 0, 0.36);
      const guard = register(new THREE.Mesh(new RoundedBoxGeometry(0.078, 0.11, 0.032, 2, 0.008), metalMat));
      guard.position.set(bx, 0.005, 0.45);
      const bladeSpine = register(new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.04, 0.62), darkGunMat));
      bladeSpine.position.set(bx, 0.03, 0.76);
      bladeSpine.rotation.x = 0.08;
      const bladeEdge = register(new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.075, 0.68), makeVisorMat(0x34d399, 2.5, 0.92)));
      bladeEdge.position.set(bx, -0.005, 0.8);
      bladeEdge.rotation.x = 0.08;
      weaponGroup.add(hilt, guard, bladeSpine, bladeEdge);
    }
    weaponTipLocal = new THREE.Vector3(0, 1.02, 1.05);
  } else if (style === 'drone') {
    // High-vis yellow/slate engineer pauldrons + dual power-cell backpack + hoses
    for (const sx of [-0.31, 0.31]) {
      const p = register(new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.13, 0.22, 2, 0.03), makeArmorMat(0xeab308, 0.34, 0.45, 0xeab308, 0.38)));
      p.position.set(sx, 0.47, 0);
      p.rotation.z = sx < 0 ? 0.26 : -0.26;
      upperBody.add(p);
    }
    const engPack = register(new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.44, 0.2, 2, 0.04), makeArmorMat(0x92400e, 0.42, 0.38)));
    engPack.position.set(0, 0.36, -0.22);
    upperBody.add(engPack);
    for (const rx of [-0.12, 0.12]) {
      const cell = register(new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.48, 10), makeVisorMat(0xfef08a, 1.9)));
      cell.position.set(rx, 0.46, -0.31);
      upperBody.add(cell);
      const cap = register(new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.07, 10), metalMat));
      cap.position.set(rx, 0.68, -0.31);
      upperBody.add(cap);
    }

    // Flip-down yellow HUD visor
    const visor = register(new THREE.Mesh(new THREE.CylinderGeometry(0.146, 0.144, 0.074, 14, 1, true, -0.8, 1.6), makeVisorMat(0xfde047, 2.0, 0.9)));
    visor.position.set(0, 0.085, 0.015);
    headGroup.add(visor);

    // TWO orbiting mini repair quadcopters
    dronePivot = new THREE.Group();
    dronePivot.position.set(0, 2.04, 0);
    for (const side of [-1, 1]) {
      const d = buildMiniDrone(0xeab308, rotors, register);
      d.position.set(side * 0.54, side > 0 ? 0.08 : -0.06, 0.1);
      dronePivot.add(d);
    }
    body.add(dronePivot);

    // Compact bullpup carbine
    const wx = 0.22;
    const gun = register(new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.11, 0.52, 2, 0.018), makeMetalMat(0x1f2937, 0.34, 0.72)));
    gun.position.set(wx, 0.01, 0.48);
    const cellMag = register(new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.1, 0.1, 2, 0.01), makeVisorMat(0xfde047, 1.6)));
    cellMag.position.set(wx, -0.06, 0.38);
    const barrel = register(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.2, 8), darkGunMat));
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(wx, 0.02, 0.8);
    weaponGroup.add(gun, cellMag, barrel);
    weaponTipLocal = new THREE.Vector3(wx, 1.02, 0.9);
  } else if (style === 'arc') {
    // Obsidian-violet insulated collar + twin angled Tesla pylons
    const insCollar = register(new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.055, 8, 16), makeArmorMat(0x4c1d95, 0.36, 0.55)));
    insCollar.rotation.x = Math.PI / 2;
    insCollar.position.set(0, 0.54, 0);
    upperBody.add(insCollar);
    for (const sx of [-0.31, 0.31]) {
      const pylon = new THREE.Group();
      pylon.position.set(sx, 0.52, -0.18);
      pylon.rotation.z = sx < 0 ? 0.18 : -0.18;
      pylon.rotation.x = -0.16;
      const pole = register(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.062, 0.58, 10), makeArmorMat(0x4c1d95, 0.32, 0.65)));
      pole.position.y = 0.26;
      pylon.add(pole);
      for (const ry of [0.24, 0.42]) {
        const ring = register(new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.022, 8, 16), makeVisorMat(0xc084fc, 2.2)));
        ring.rotation.x = Math.PI / 2;
        ring.position.y = ry;
        pylon.add(ring);
      }
      const orb = register(new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 12), makeVisorMat(0xe9d5ff, 2.8)));
      orb.position.y = 0.6;
      pylon.add(orb);
      upperBody.add(pylon);
    }

    const visor = register(new THREE.Mesh(new THREE.CylinderGeometry(0.146, 0.144, 0.072, 14, 1, true, -0.82, 1.64), makeVisorMat(0xc084fc, 2.4)));
    visor.position.set(0, 0.085, 0.015);
    headGroup.add(visor);

    // Heavy arc rail cannon w/ capacitor tube & twin-prong emitter
    const wx = 0.23;
    const gun = register(new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.135, 0.68, 2, 0.02), makeArmorMat(0x1e1b4b, 0.3, 0.72)));
    gun.position.set(wx, 0.01, 0.56);
    const tube = register(new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.54, 10), makeVisorMat(0xd8b4fe, 2.6)));
    tube.rotation.x = Math.PI / 2;
    tube.position.set(wx, 0.08, 0.64);
    for (const px of [-0.042, 0.042]) {
      const prong = register(new THREE.Mesh(new RoundedBoxGeometry(0.024, 0.048, 0.28, 2, 0.008), metalMat));
      prong.position.set(wx + px, 0.01, 0.98);
      weaponGroup.add(prong);
    }
    weaponGroup.add(gun, tube);
    weaponTipLocal = new THREE.Vector3(wx, 1.03, 1.12);
  } else if (style === 'pyro') {
    // Fire-resistant heavy pauldrons + twin pressurized thermite tanks + valves
    for (const sx of [-0.32, 0.32]) {
      const p = register(new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.16, 0.24, 2, 0.038), makeArmorMat(0x7c2d12, 0.4, 0.42)));
      p.position.set(sx, 0.48, 0);
      p.rotation.z = sx < 0 ? 0.24 : -0.24;
      upperBody.add(p);
    }
    for (const tx of [-0.14, 0.14]) {
      const tank = register(new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.42, 6, 12), makeArmorMat(0x9a3412, 0.34, 0.5)));
      tank.position.set(tx, 0.4, -0.26);
      upperBody.add(tank);
      const band = register(new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.108, 0.1, 12), makeVisorMat(0xfb923c, 2.4)));
      band.position.set(tx, 0.5, -0.26);
      upperBody.add(band);
      const valve = register(new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.08, 8), metalMat));
      valve.position.set(tx, 0.72, -0.26);
      upperBody.add(valve);
    }

    // Gas-mask respirator w/ twin cheek filter canisters + amber goggles
    const maskBody = register(new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.13, 0.12, 2, 0.03), darkGunMat));
    maskBody.position.set(0, 0.015, 0.145);
    headGroup.add(maskBody);
    for (const fx of [-0.11, 0.11]) {
      const canister = register(new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.075, 10), makeArmorMat(0x374151, 0.45, 0.5)));
      canister.rotation.z = Math.PI / 2 - (fx < 0 ? 0.3 : -0.3);
      canister.rotation.y = fx < 0 ? 0.4 : -0.4;
      canister.position.set(fx, 0.008, 0.165);
      headGroup.add(canister);
    }
    for (const lx of [-0.06, 0.06]) {
      const gogRim = register(new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.04, 10), metalMat));
      gogRim.rotation.x = Math.PI / 2;
      gogRim.position.set(lx, 0.088, 0.148);
      headGroup.add(gogRim);
      const lens = register(new THREE.Mesh(new THREE.CircleGeometry(0.034, 10), makeVisorMat(0xfbbf24, 2.5)));
      lens.position.set(lx, 0.088, 0.171);
      headGroup.add(lens);
    }

    // 6-chamber rotary thermite grenade launcher
    const wx = 0.24;
    const stock = register(new THREE.Mesh(new RoundedBoxGeometry(0.065, 0.1, 0.2, 2, 0.015), darkGunMat));
    stock.position.set(wx, 0.01, 0.26);
    const drum = register(new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.24, 12), makeArmorMat(0x7c2d12, 0.36, 0.55)));
    drum.rotation.x = Math.PI / 2;
    drum.position.set(wx, 0.0, 0.46);
    const barrel = register(new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.46, 12), darkGunMat));
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(wx, 0.01, 0.76);
    const muzzle = register(new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.02, 8, 16), makeVisorMat(0xfb923c, 2.8)));
    muzzle.position.set(wx, 0.01, 0.99);
    weaponGroup.add(stock, drum, barrel, muzzle);
    weaponTipLocal = new THREE.Vector3(wx, 1.03, 1.03);
  } else if (isBoss) {
    // Broad double-layered sloped pauldrons w/ glowing trim bars
    for (const sx of [-0.36, 0.36]) {
      const pMain = register(new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.22, 0.34, 2, 0.05), makeArmorMat(0x4a2020, 0.3, 0.58)));
      pMain.position.set(sx, 0.48, 0);
      pMain.rotation.z = sx < 0 ? 0.24 : -0.24;
      upperBody.add(pMain);
      const pTrim = register(new THREE.Mesh(new RoundedBoxGeometry(0.29, 0.038, 0.2, 2, 0.01), trimMat));
      pTrim.position.set(sx * 1.02, 0.54, 0.04);
      pTrim.rotation.z = sx < 0 ? 0.24 : -0.24;
      upperBody.add(pTrim);
    }

    // Glowing armored chest reactor core
    const core = register(new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.05, 12), makeVisorMat(palette.trim, 2.6)));
    core.rotation.x = Math.PI / 2;
    core.position.set(0, 0.35, 0.175);
    upperBody.add(core);

    // Twin-antenna command reactor backpack
    const rPack = register(new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.44, 0.22, 2, 0.04), makeArmorMat(0x2d1a1c, 0.36, 0.55)));
    rPack.position.set(0, 0.38, -0.23);
    upperBody.add(rPack);
    for (const ax of [-0.16, 0.16]) {
      const ant = register(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.56, 6), metalMat));
      ant.position.set(ax, 0.72, -0.24);
      upperBody.add(ant);
      const beacon = register(new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), makeVisorMat(palette.trim, 2.7)));
      beacon.position.set(ax, 1.02, -0.24);
      upperBody.add(beacon);
    }

    // Heavy helmet twin brow optics & respirator grille
    const visor = register(new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.068, 0.06, 2, 0.014), makeVisorMat(palette.trim, 2.4)));
    visor.position.set(0, 0.088, 0.148);
    headGroup.add(visor);
    const grille = register(new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.075, 0.06, 2, 0.012), metalMat));
    grille.position.set(0, 0.005, 0.155);
    headGroup.add(grille);

    // Oversized 3-barrel rotary autocannon w/ barrel clamp & armored shroud
    const wx = 0.27;
    const shroud = register(new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.18, 0.44, 2, 0.025), darkGunMat));
    shroud.position.set(wx, 0.02, 0.48);
    const drum = register(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.16, 12), makeArmorMat(0x4a2020, 0.4, 0.5)));
    drum.rotation.z = Math.PI / 2;
    drum.position.set(wx + 0.06, -0.09, 0.46);
    const bOffsets: [number, number][] = [
      [0, 0.042],
      [-0.036, -0.024],
      [0.036, -0.024],
    ];
    for (const [bx, by] of bOffsets) {
      const b = register(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.66, 8), makeMetalMat(0x64748b, 0.26, 0.85)));
      b.rotation.x = Math.PI / 2;
      b.position.set(wx + bx, 0.02 + by, 0.92);
      weaponGroup.add(b);
    }
    const clampRing = register(new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.065, 12), darkGunMat));
    clampRing.rotation.x = Math.PI / 2;
    clampRing.position.set(wx, 0.02, 1.16);
    weaponGroup.add(shroud, drum, clampRing);
    weaponTipLocal = new THREE.Vector3(wx, 1.04, 1.28);
  } else if (isHvt) {
    // Armored command officer w/ trench collar, amber monocle & tall comms mast
    const trenchCollar = register(new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.14, 0.34, 2, 0.035), makeArmorMat(0x4a3828, 0.42, 0.38)));
    trenchCollar.position.set(0, 0.5, -0.03);
    upperBody.add(trenchCollar);
    for (const sx of [-0.31, 0.31]) {
      const p = register(new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.14, 0.24, 2, 0.032), makeArmorMat(0x4a3828, 0.38, 0.42)));
      p.position.set(sx, 0.47, 0);
      upperBody.add(p);
    }
    const ant = register(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.62, 6), metalMat));
    ant.position.set(-0.18, 0.72, -0.2);
    upperBody.add(ant);
    const beacon = register(new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), makeVisorMat(0xf97316, 2.5)));
    beacon.position.set(-0.18, 1.05, -0.2);
    upperBody.add(beacon);

    const visor = register(new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.064, 0.055, 2, 0.014), makeVisorMat(0xf97316, 2.3)));
    visor.position.set(0.03, 0.088, 0.145);
    headGroup.add(visor);

    const wx = 0.22;
    const smg = register(new THREE.Mesh(new RoundedBoxGeometry(0.075, 0.105, 0.48, 2, 0.015), darkGunMat));
    smg.position.set(wx, 0.01, 0.48);
    const mag = register(new THREE.Mesh(new RoundedBoxGeometry(0.04, 0.14, 0.055, 2, 0.008), metalMat));
    mag.position.set(wx, -0.07, 0.44);
    const barrel = register(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.22, 8), metalMat));
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(wx, 0.02, 0.8);
    weaponGroup.add(smg, mag, barrel);
    weaponTipLocal = new THREE.Vector3(wx, 1.02, 0.92);
  } else {
    // PMC Enemy Trooper w/ glowing crimson wrap visor & detailed rifle
    const visor = register(new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.142, 0.068, 14, 1, true, -0.78, 1.56), makeVisorMat(0xf43f5e, 1.9)));
    visor.position.set(0, 0.085, 0.015);
    headGroup.add(visor);

    const wx = 0.22;
    const stock = register(new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.1, 0.18, 2, 0.014), darkGunMat));
    stock.position.set(wx, 0.01, 0.24);
    const rec = register(new THREE.Mesh(new RoundedBoxGeometry(0.072, 0.1, 0.38, 2, 0.014), makeMetalMat(0x1f2937, 0.35, 0.72)));
    rec.position.set(wx, 0.02, 0.48);
    const mag = register(new THREE.Mesh(new RoundedBoxGeometry(0.042, 0.14, 0.06, 2, 0.008), darkGunMat));
    mag.position.set(wx, -0.075, 0.48);
    mag.rotation.x = 0.24;
    const barrel = register(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.28, 8), darkGunMat));
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(wx, 0.025, 0.8);
    const optic = register(new THREE.Mesh(new RoundedBoxGeometry(0.048, 0.045, 0.09, 2, 0.008), makeVisorMat(0xf43f5e, 1.6)));
    optic.position.set(wx, 0.085, 0.44);
    weaponGroup.add(stock, rec, mag, barrel, optic);
    weaponTipLocal = new THREE.Vector3(wx, 1.03, 0.96);
  }

  return {
    root,
    body,
    upperBody,
    headGroup,
    weaponGroup,
    rotors,
    cloakParts,
    flashMeshes,
    originalColors,
    originalEmissiveIntensities,
    originalOpacities,
    originalTransparents,
    dronePivot,
    isFlying: false,
    baseScale,
    weaponTipLocal,
    baseRing,
  };
}

export function disposeUnitVisual(vis: UnitVisual): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  vis.root.traverse((child) => {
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
  // Do NOT dispose mat.map or mat.bumpMap — they are shared cached textures in proceduralTextures.ts
  for (const mat of materials) mat.dispose();

  vis.flashMeshes.length = 0;
  vis.originalColors.length = 0;
  vis.originalEmissiveIntensities.length = 0;
  vis.originalOpacities.length = 0;
  vis.originalTransparents.length = 0;
  vis.rotors = undefined;
  vis.cloakParts = undefined;
}
