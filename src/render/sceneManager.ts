import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { OPERATOR_MAP } from '../data/operators';
import type { BattleEvent, BattleUnitState, MissionType, PlayableGeneralId, SceneMood } from '../data/types';
import { createGeneralBackdrop } from './generalDiorama';
import type { GeneralBackdropVisual } from './generalDiorama';
import { createHelideckDiorama, createRosterPedestal } from './helideckDiorama';
import type { HelideckEnv } from './helideckDiorama';
import { createSkyDomeTexture } from './proceduralTextures';
import { createUnitVisual, disposeUnitVisual } from './unitMeshFactory';
import type { UnitVisual } from './unitMeshFactory';
import { VfxSystem } from './vfxSystem';

export interface ProjectedUnitPos {
  uid: string;
  x: number;
  y: number;
  visible: boolean;
}

const ALLY_SLOTS: [number, number][] = [
  [-2.5, 1.5],
  [-3.8, 0.0],
  [-1.2, 2.9],
  [-4.4, 2.1],
];

const ENEMY_SLOTS: [number, number][] = [
  [2.2, -1.9], // slot 0: HVT / Boss / Carrier
  [0.4, -3.6], // slot 1: Left flank guard
  [4.4, -0.3], // slot 2: Right flank guard
  [4.8, -3.3], // slot 3: Back-right drone / jammer
];

export class SceneManager {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  battleScene: THREE.Scene;
  rosterScene: THREE.Scene;
  generalScene: THREE.Scene;
  battleCamera: THREE.PerspectiveCamera;
  rosterCamera: THREE.PerspectiveCamera;
  generalCamera: THREE.PerspectiveCamera;

  private helideck: HelideckEnv;
  private vfx: VfxSystem;
  private rosterVfx: VfxSystem;
  private battleUnits = new Map<string, UnitVisual>();
  private rosterUnits: { id: string; vis: UnitVisual }[] = [];
  private rosterTurnGroup: THREE.Group;
  private generalSkyMesh: THREE.Mesh;
  private generalKeyLight: THREE.DirectionalLight;
  private generalRimLight: THREE.DirectionalLight;
  private activeGeneralBackdrop: GeneralBackdropVisual | null = null;
  private mode: 'battle' | 'roster' | 'general' = 'roster';

  private battleRimLight: THREE.DirectionalLight;
  private battleSkyMesh: THREE.Mesh;
  private baseBattleCamPos = new THREE.Vector3(-4.8, 8.2, 11.4);
  private baseBattleLook = new THREE.Vector3(0.2, 0.7, -0.4);
  private tempVec = new THREE.Vector3();
  private tempLook = new THREE.Vector3();
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private clockTime = 0;
  private cutInEnabled = true;
  private cutIn: {
    elapsed: number;
    duration: number;
    offset: THREE.Vector3;
    lookOffset: THREE.Vector3;
    rimColor: number;
    baseRimIntensity: number;
    peakRimIntensity: number;
  } | null = null;
  private isGeneralCutIn = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'default',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Shared RoomEnvironment IBL so gunmetal, armor, and visors catch crisp reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Battle Scene
    this.battleScene = new THREE.Scene();
    this.battleScene.background = new THREE.Color(0x0b141e);
    this.battleScene.fog = new THREE.FogExp2(0x0e1924, 0.02);
    this.battleScene.environment = envTex;
    this.battleScene.environmentIntensity = 0.52;

    this.battleSkyMesh = new THREE.Mesh(
      new THREE.SphereGeometry(65, 24, 16),
      new THREE.MeshBasicMaterial({
        map: createSkyDomeTexture('dusk'),
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      }),
    );
    this.battleScene.add(this.battleSkyMesh);

    this.battleCamera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 140);
    this.battleScene.add(new THREE.HemisphereLight(0x9bd2ff, 0x1a2634, 0.95));

    const keyLight = new THREE.DirectionalLight(0xffe6bd, 2.15);
    keyLight.position.set(-7, 15, 10);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -10;
    keyLight.shadow.camera.right = 10;
    keyLight.shadow.camera.top = 10;
    keyLight.shadow.camera.bottom = -10;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 38;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.03;
    this.battleScene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x60a5fa, 0.55);
    fillLight.position.set(-10, 6, 8);
    this.battleScene.add(fillLight);

    this.battleRimLight = new THREE.DirectionalLight(0x38bdf8, 0.95);
    this.battleRimLight.position.set(12, 8, -10);
    this.battleScene.add(this.battleRimLight);

    this.helideck = createHelideckDiorama();
    this.battleScene.add(this.helideck.group);

    this.vfx = new VfxSystem();
    this.battleScene.add(this.vfx.group);

    // Roster Showcase Scene
    this.rosterScene = new THREE.Scene();
    this.rosterScene.background = new THREE.Color(0x0b1118);
    this.rosterScene.fog = new THREE.FogExp2(0x0b1118, 0.038);
    this.rosterScene.environment = envTex;
    this.rosterScene.environmentIntensity = 0.72;

    const rosterSkyMesh = new THREE.Mesh(
      new THREE.SphereGeometry(40, 20, 12),
      new THREE.MeshBasicMaterial({
        map: createSkyDomeTexture('roster'),
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      }),
    );
    this.rosterScene.add(rosterSkyMesh);

    this.rosterCamera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 80);
    this.rosterCamera.position.set(0, 2.35, 9.2);
    this.rosterCamera.lookAt(0, 0.95, 0);

    this.rosterScene.add(new THREE.HemisphereLight(0x9bd2ff, 0x0b121c, 0.95));
    const rKey = new THREE.DirectionalLight(0xfef3c7, 2.1);
    rKey.position.set(4.5, 9, 7);
    rKey.castShadow = true;
    rKey.shadow.mapSize.set(1024, 1024);
    rKey.shadow.camera.left = -5.5;
    rKey.shadow.camera.right = 5.5;
    rKey.shadow.camera.top = 5.5;
    rKey.shadow.camera.bottom = -5.5;
    rKey.shadow.camera.near = 1;
    rKey.shadow.camera.far = 24;
    rKey.shadow.bias = -0.0004;
    rKey.shadow.normalBias = 0.025;
    this.rosterScene.add(rKey);

    const rRim = new THREE.DirectionalLight(0x38bdf8, 1.55);
    rRim.position.set(-7, 5, -6);
    this.rosterScene.add(rRim);

    const rWarm = new THREE.DirectionalLight(0xf59e0b, 0.48);
    rWarm.position.set(6, 3.5, -5);
    this.rosterScene.add(rWarm);

    this.rosterTurnGroup = new THREE.Group();
    this.rosterTurnGroup.add(createRosterPedestal());
    this.rosterVfx = new VfxSystem();
    this.rosterTurnGroup.add(this.rosterVfx.group);
    this.rosterScene.add(this.rosterTurnGroup);

    // General Command Showcase Scene (dedicated 3D strategic backdrop)
    this.generalScene = new THREE.Scene();
    this.generalScene.background = new THREE.Color(0x071320);
    this.generalScene.fog = new THREE.FogExp2(0x071320, 0.036);
    this.generalScene.environment = envTex;
    this.generalScene.environmentIntensity = 0.78;

    this.generalSkyMesh = new THREE.Mesh(
      new THREE.SphereGeometry(42, 20, 12),
      new THREE.MeshBasicMaterial({
        map: createSkyDomeTexture('general_skyeye'),
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      }),
    );
    this.generalScene.add(this.generalSkyMesh);

    this.generalCamera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 85);
    this.generalCamera.position.set(0, 2.7, 9.6);
    this.generalCamera.lookAt(0, 1.25, 0);

    this.generalScene.add(new THREE.HemisphereLight(0x9bd2ff, 0x091018, 0.9));
    this.generalKeyLight = new THREE.DirectionalLight(0xe0f2fe, 2.1);
    this.generalKeyLight.position.set(4.5, 9.5, 7);
    this.generalKeyLight.castShadow = true;
    this.generalKeyLight.shadow.mapSize.set(1024, 1024);
    this.generalKeyLight.shadow.camera.left = -5.5;
    this.generalKeyLight.shadow.camera.right = 5.5;
    this.generalKeyLight.shadow.camera.top = 5.5;
    this.generalKeyLight.shadow.camera.bottom = -5.5;
    this.generalKeyLight.shadow.bias = -0.0004;
    this.generalScene.add(this.generalKeyLight);

    this.generalRimLight = new THREE.DirectionalLight(0x38bdf8, 1.65);
    this.generalRimLight.position.set(-7, 5, -6);
    this.generalScene.add(this.generalRimLight);

    this.resize();
  }

  resize(): void {
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    this.renderer.setSize(w, h, false);

    const aspect = w / h;
    this.battleCamera.aspect = aspect;
    this.rosterCamera.aspect = aspect;
    this.generalCamera.aspect = aspect;

    // Pull camera back & adjust framing cleanly for mobile portrait & short landscape viewports
    if (aspect < 0.9) {
      this.battleCamera.fov = 54;
      this.baseBattleCamPos.set(-4.2, 13.8, 19.6);
      this.baseBattleLook.set(-0.3, -0.8, -0.1);
      this.rosterCamera.position.set(0, 2.75, 11.8);
      this.rosterCamera.lookAt(0, 0.9, 0);
      this.generalCamera.position.set(0, 3.0, 11.4);
      this.generalCamera.lookAt(0, 1.25, 0);
    } else if (aspect < 1.35) {
      this.battleCamera.fov = 46;
      this.baseBattleCamPos.set(-5.4, 10.2, 14.2);
      this.baseBattleLook.set(0.0, 0.2, -0.2);
      this.rosterCamera.position.set(0, 2.5, 10.6);
      this.rosterCamera.lookAt(0, 0.95, 0);
      this.generalCamera.position.set(0, 2.8, 10.4);
      this.generalCamera.lookAt(0, 1.25, 0);
    } else if (h < 520 || aspect > 2.0) {
      this.battleCamera.fov = 43;
      this.baseBattleCamPos.set(-5.0, 8.8, 12.6);
      this.baseBattleLook.set(0.1, 0.45, -0.35);
      this.rosterCamera.position.set(0, 2.35, 11.8);
      this.rosterCamera.lookAt(0, 0.95, 0);
      this.generalCamera.position.set(0, 2.65, 11.2);
      this.generalCamera.lookAt(0, 1.25, 0);
    } else {
      this.battleCamera.fov = 40;
      this.baseBattleCamPos.set(-4.8, 8.2, 11.5);
      this.baseBattleLook.set(0.2, 0.7, -0.4);
      this.rosterCamera.position.set(0, 2.38, 11.2);
      this.rosterCamera.lookAt(0, 1.0, 0);
      this.generalCamera.position.set(0, 2.65, 10.4);
      this.generalCamera.lookAt(0, 1.28, 0);
    }

    this.battleCamera.updateProjectionMatrix();
    this.rosterCamera.updateProjectionMatrix();
    this.generalCamera.updateProjectionMatrix();
  }

  setSceneMode(mode: 'battle' | 'roster' | 'general'): void {
    this.mode = mode;
  }

  setShowcaseGeneral(generalId: PlayableGeneralId): void {
    if (this.activeGeneralBackdrop?.generalId === generalId) return;
    if (this.activeGeneralBackdrop) {
      this.generalScene.remove(this.activeGeneralBackdrop.root);
      this.activeGeneralBackdrop.dispose();
      this.activeGeneralBackdrop = null;
    }
    const next = createGeneralBackdrop(generalId);
    this.activeGeneralBackdrop = next;
    this.generalScene.add(next.root);

    const skyMat = this.generalSkyMesh.material as THREE.MeshBasicMaterial;
    skyMat.map = createSkyDomeTexture(`general_${generalId}`);
    skyMat.needsUpdate = true;

    this.generalScene.background = new THREE.Color(next.fogHex);
    (this.generalScene.fog as THREE.FogExp2).color.setHex(next.fogHex);
    this.generalRimLight.color.setHex(next.rimHex);
    this.generalKeyLight.color.setHex(next.keyHex);
  }

  setCutInEnabled(enabled: boolean): void {
    this.cutInEnabled = enabled;
    if (!enabled) this.clearCutIn();
  }

  private clearCutIn(): void {
    this.cutIn = null;
    this.isGeneralCutIn = false;
    this.battleRimLight.color.setHex(0x38bdf8);
    this.battleRimLight.intensity = 0.95;
  }

  triggerGeneralCutIn(accentHex: string, isAlly: boolean): void {
    if (!this.cutInEnabled) return;
    const color = new THREE.Color(accentHex).getHex();
    this.cutIn = {
      elapsed: 0,
      duration: 0.95,
      offset: isAlly
        ? new THREE.Vector3(1.6, -2.1, -2.8)
        : new THREE.Vector3(-1.2, -1.8, -2.5),
      lookOffset: isAlly
        ? new THREE.Vector3(-1.4, 0.35, 0.9)
        : new THREE.Vector3(1.5, 0.35, -1.0),
      rimColor: color,
      baseRimIntensity: 0.95,
      peakRimIntensity: 2.35,
    };
    this.isGeneralCutIn = true;
  }

  triggerSkillCutIn(actorUid: string, accentHex: string): void {
    if (!this.cutInEnabled) return;
    if (this.cutIn && this.isGeneralCutIn) return;
    const vis = this.battleUnits.get(actorUid);
    if (!vis) return;
    const color = new THREE.Color(accentHex).getHex();
    const toActor = vis.root.position.clone().sub(this.baseBattleLook);
    this.cutIn = {
      elapsed: 0,
      duration: 0.55,
      offset: new THREE.Vector3(toActor.x * 0.25, -0.75, -1.35),
      lookOffset: toActor.multiplyScalar(0.25).add(new THREE.Vector3(0, 0.2, 0)),
      rimColor: color,
      baseRimIntensity: 0.95,
      peakRimIntensity: 1.65,
    };
    this.isGeneralCutIn = false;
  }

  setupBattle(allies: BattleUnitState[], enemies: BattleUnitState[], mood: SceneMood, type: MissionType): void {
    this.clearBattleUnits();
    this.clearCutIn();
    this.vfx.clear();

    const skyMat = this.battleSkyMesh.material as THREE.MeshBasicMaterial;
    skyMat.map = createSkyDomeTexture(mood);
    skyMat.needsUpdate = true;

    if (mood === 'storm') {
      this.battleScene.background = new THREE.Color(0x0a0d1b);
      (this.battleScene.fog as THREE.FogExp2).color.setHex(0x10142a);
      (this.battleScene.fog as THREE.FogExp2).density = 0.022;
    } else if (mood === 'fog') {
      this.battleScene.background = new THREE.Color(0x13202a);
      (this.battleScene.fog as THREE.FogExp2).color.setHex(0x182b36);
      (this.battleScene.fog as THREE.FogExp2).density = 0.028;
    } else if (mood === 'night') {
      this.battleScene.background = new THREE.Color(0x060b12);
      (this.battleScene.fog as THREE.FogExp2).color.setHex(0x07101b);
      (this.battleScene.fog as THREE.FogExp2).density = 0.022;
    } else {
      this.battleScene.background = new THREE.Color(0x0b141e);
      (this.battleScene.fog as THREE.FogExp2).color.setHex(0x101e2c);
      (this.battleScene.fog as THREE.FogExp2).density = 0.018;
    }

    this.helideck.applyMood(mood, type);
    this.syncUnits(allies, enemies);
  }

  clearBattleUnits(): void {
    this.clearCutIn();
    for (const vis of this.battleUnits.values()) {
      this.battleScene.remove(vis.root);
      disposeUnitVisual(vis);
    }
    this.battleUnits.clear();
  }

  syncUnits(allies: BattleUnitState[], enemies: BattleUnitState[]): void {
    const activeUids = new Set<string>();
    for (const u of [...allies, ...enemies]) {
      activeUids.add(u.uid);
    }
    for (const [uid, vis] of this.battleUnits.entries()) {
      if (!activeUids.has(uid)) {
        this.battleScene.remove(vis.root);
        disposeUnitVisual(vis);
        this.battleUnits.delete(uid);
      }
    }

    for (const u of [...allies, ...enemies]) {
      let vis = this.battleUnits.get(u.uid);
      if (!vis) {
        vis = createUnitVisual(u.modelStyle, u.accentHex);
        this.battleUnits.set(u.uid, vis);
        this.battleScene.add(vis.root);
      }

      const slotArr = u.team === 'ally' ? ALLY_SLOTS : ENEMY_SLOTS;
      const [sx, sz] = slotArr[u.slotIndex % slotArr.length];
      vis.root.position.set(sx, 0, sz);

      // Explicit YXZ yaw+pitch so allied units facing -Z never flip upside down!
      const targetX = u.team === 'ally' ? 3.0 : -3.0;
      const targetZ = u.team === 'ally' ? -2.5 : 2.5;
      const yaw = Math.atan2(targetX - sx, targetZ - sz);
      vis.body.rotation.order = 'YXZ';

      const isStealthed = u.statuses.some((s) => s.type === 'stealth');
      vis.root.visible = u.alive;
      if (!u.alive) continue;

      // Attack animation + recoil offsets along facing direction
      const dirSign = u.team === 'ally' ? 1 : -1;
      let moveAmt = -u.recoil * 0.14;
      let liftAmt = 0;
      let pitch = 0;
      if (u.attackAnim > 0.02) {
        const pulse = Math.sin(u.attackAnim * Math.PI);
        if (u.attackKind === 'lunge') {
          moveAmt += pulse * 0.52;
        } else if (u.attackKind === 'cast') {
          liftAmt += pulse * 0.24;
        } else if (u.attackKind === 'kick') {
          moveAmt -= pulse * 0.22;
          pitch = -pulse * 0.14;
        }
      }
      vis.body.position.x = moveAmt * 0.7 * dirSign;
      vis.body.position.z = -moveAmt * 0.7 * dirSign;
      if (!vis.isFlying) {
        vis.body.position.y = Math.max(0, liftAmt);
      }
      vis.body.rotation.set(pitch, yaw, 0);

      // Dedicated weapon recoil kick
      if (vis.weaponGroup) {
        vis.weaponGroup.position.z = -u.recoil * 0.14;
        vis.weaponGroup.rotation.x = -u.recoil * 0.18;
      }

      // Hit flash & stealth while preserving per-mesh original emissive/opacity/transparent
      for (let i = 0; i < vis.flashMeshes.length; i++) {
        const mat = vis.flashMeshes[i].material;
        if (mat instanceof THREE.MeshStandardMaterial) {
          const origColor = vis.originalColors[i];
          const origIntensity = vis.originalEmissiveIntensities[i];
          const origOpacity = vis.originalOpacities[i];
          const origTrans = vis.originalTransparents[i];
          if (u.hitFlash > 0.05) {
            mat.emissive.setHex(0xffffff);
            mat.emissiveIntensity = Math.max(origIntensity, u.hitFlash * 1.4);
            mat.transparent = origTrans;
            mat.opacity = origOpacity;
          } else if (isStealthed) {
            mat.emissive.setHex(0x2dd4bf);
            mat.emissiveIntensity = 0.28;
            mat.transparent = true;
            mat.opacity = Math.min(0.42, origOpacity);
          } else {
            mat.emissive.setHex(origColor);
            mat.emissiveIntensity = origIntensity;
            mat.transparent = origTrans;
            mat.opacity = origOpacity;
          }
        }
      }
    }

    if (this.battleUnits.size > 12) {
      for (const u of enemies) {
        if (!u.alive) {
          const deadVis = this.battleUnits.get(u.uid);
          if (deadVis) {
            this.battleScene.remove(deadVis.root);
            disposeUnitVisual(deadVis);
            this.battleUnits.delete(u.uid);
          }
        }
      }
    }
  }

  private getUnitTipWorld(vis: UnitVisual): THREE.Vector3 {
    const out = vis.weaponTipLocal.clone();
    vis.body.localToWorld(out);
    return out;
  }

  handleBattleEvents(events: BattleEvent[]): void {
    let skillCutInDone = false;
    for (const ev of events) {
      if (ev.type === 'fire' && ev.actorUid && ev.targetUid) {
        const a = this.battleUnits.get(ev.actorUid);
        const t = this.battleUnits.get(ev.targetUid);
        if (a && t) {
          const from = ev.label === '連鎖電弧'
            ? a.root.position.clone().add(new THREE.Vector3(0, a.isFlying ? 1.45 : 1.05, 0))
            : this.getUnitTipWorld(a);
          const to = t.root.position.clone().add(new THREE.Vector3(0, t.isFlying ? 1.45 : 1.0, 0));
          const secVis = ev.secondaryTargetUid ? this.battleUnits.get(ev.secondaryTargetUid) : undefined;
          const secondaryTo = secVis
            ? secVis.root.position.clone().add(new THREE.Vector3(0, secVis.isFlying ? 1.45 : 1.0, 0))
            : undefined;
          const style = ev.vfxStyle ?? (ev.team === 'ally' ? 'burst_carbine' : 'enemy_heavy');
          this.vfx.spawnAttackEffect(style, from, to, ev.team === 'ally', Boolean(ev.isSpecial), secondaryTo);
        }
        if (!skillCutInDone && ev.isSpecial && ev.team === 'ally' && ev.actorUid) {
          this.triggerSkillCutIn(ev.actorUid, ev.accentHex ?? '#38bdf8');
          skillCutInDone = true;
        }
      } else if (ev.type === 'damage' && ev.targetUid) {
        const t = this.battleUnits.get(ev.targetUid);
        if (t) {
          const p = t.root.position.clone().add(new THREE.Vector3(0, t.isFlying ? 1.45 : 1.0, 0));
          if (ev.label === '灼燒') {
            this.vfx.spawnBurnTick(p);
          } else {
            this.vfx.spawnExplosion(p, ev.isCrit ? 0xfbbf24 : 0xf97316, ev.isCrit ? 8 : 4, ev.isCrit ? 0.9 : 0.55);
          }
        }
      } else if (ev.type === 'heal' && ev.targetUid) {
        const t = this.battleUnits.get(ev.targetUid);
        if (t) {
          this.vfx.spawnRing(t.root.position, 0x22c55e, 2.4, 0.58);
        }
      } else if (ev.type === 'status') {
        if (ev.label === '破盾!' && ev.targetUid) {
          const t = this.battleUnits.get(ev.targetUid);
          if (t) this.vfx.spawnShieldBreak(t.root.position);
        } else if (ev.vfxStyle === 'phalanx_dome' || ev.vfxStyle === 'repair_beam' || ev.vfxStyle === 'radar_pulse') {
          const center = ev.team === 'enemy' ? new THREE.Vector3(2.8, 0.2, -2.0) : new THREE.Vector3(-2.6, 0.2, 1.8);
          this.vfx.spawnAttackEffect(ev.vfxStyle, center, center, ev.team !== 'enemy', true);
        }
        if (!skillCutInDone && ev.isSpecial && ev.team === 'ally' && ev.actorUid) {
          this.triggerSkillCutIn(ev.actorUid, ev.accentHex ?? '#38bdf8');
          skillCutInDone = true;
        }
      } else if (ev.type === 'unit_down' && ev.targetUid) {
        const t = this.battleUnits.get(ev.targetUid);
        if (t) {
          this.vfx.spawnExplosion(
            t.root.position.clone().add(new THREE.Vector3(0, 0.8, 0)),
            0xef4444,
            12,
            1.2,
          );
        }
      } else if (ev.type === 'general_power' && ev.vfxType) {
        this.vfx.triggerGeneralPower(ev.vfxType, ev.team === 'ally');
        if (ev.team === 'ally' || (ev.powerTier ?? 0) >= 5) {
          this.triggerGeneralCutIn(ev.accentHex ?? (ev.team === 'ally' ? '#38bdf8' : '#ef4444'), ev.team === 'ally');
        }
      }
    }
  }

  setRosterSquad(squadIds: string[], selectedOperatorId?: string): void {
    for (const old of this.rosterUnits) {
      this.rosterTurnGroup.remove(old.vis.root);
      disposeUnitVisual(old.vis);
    }
    this.rosterUnits = [];

    const activeList = squadIds.slice(0, 4);
    const spacing = 1.65;
    const startX = -((activeList.length - 1) * spacing) / 2;
    let selectedFoundInSquad = false;

    const addSpotlight = (vis: UnitVisual, accentHex: string) => {
      const cone = new THREE.Mesh(
        new THREE.CylinderGeometry(0.7, 0.95, 3.2, 24, 1, true),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(accentHex).getHex(),
          transparent: true,
          opacity: 0.14,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      cone.position.y = 1.6;
      vis.root.add(cone);
      vis.spotlightMesh = cone;
      if (vis.baseRing.material instanceof THREE.MeshBasicMaterial) {
        vis.baseRing.material.opacity = 0.92;
      }
    };

    activeList.forEach((id, i) => {
      const def = OPERATOR_MAP[id];
      if (!def) return;
      const isSelected = id === selectedOperatorId;
      if (isSelected) selectedFoundInSquad = true;
      const vis = createUnitVisual(def.modelStyle, def.accentHex);
      const baseZ = Math.abs(i - 1.5) > 1 ? -0.4 : 0.35;
      vis.root.position.set(startX + i * spacing, 0, isSelected ? baseZ + 0.65 : baseZ);
      vis.root.scale.setScalar(isSelected ? 1.34 : 1.18);
      vis.body.lookAt(0, 0, 12);
      if (isSelected) addSpotlight(vis, def.accentHex);
      this.rosterTurnGroup.add(vis.root);
      this.rosterUnits.push({ id, vis });
    });

    if (selectedOperatorId && !selectedFoundInSquad) {
      const def = OPERATOR_MAP[selectedOperatorId];
      if (def) {
        const vis = createUnitVisual(def.modelStyle, def.accentHex);
        vis.root.position.set(0, 0, 1.45);
        vis.root.scale.setScalar(1.36);
        vis.body.lookAt(0, 0, 12);
        addSpotlight(vis, def.accentHex);
        this.rosterTurnGroup.add(vis.root);
        this.rosterUnits.push({ id: selectedOperatorId, vis });
      }
    }
  }

  triggerRosterLevelUpEffect(selectedOperatorId: string): void {
    const found = this.rosterUnits.find((r) => r.id === selectedOperatorId);
    const pos = found ? found.vis.root.position.clone() : new THREE.Vector3(0, 0, 1.2);
    this.rosterVfx.spawnLevelUpPillar(pos);
  }

  pickEnemyAtClientPos(clientX: number, clientY: number, enemies: BattleUnitState[]): string | null {
    if (this.mode !== 'battle') return null;
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.battleCamera);

    let bestUid: string | null = null;
    let bestDist = Infinity;
    for (const e of enemies) {
      if (!e.alive) continue;
      const vis = this.battleUnits.get(e.uid);
      if (!vis) continue;
      const hitPt = this.tempVec.copy(vis.root.position);
      hitPt.y += vis.isFlying ? 1.45 : 0.9;
      const distToRay = this.raycaster.ray.distanceToPoint(hitPt);
      if (distToRay < (e.isBoss ? 1.35 : 0.95) && distToRay < bestDist) {
        bestDist = distToRay;
        bestUid = e.uid;
      }
    }
    return bestUid;
  }

  projectUnits(units: BattleUnitState[]): ProjectedUnitPos[] {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const isShortLandscape = h < 520 && w >= 600;
    const padX = w < 680 ? 44 : 48;
    const minY = isShortLandscape ? 54 : w < 680 ? 110 : 72;
    const maxY = Math.max(minY + 80, h - (isShortLandscape ? 98 : 144));
    const minSepX = isShortLandscape ? 84 : w < 680 ? 88 : 104;
    const minSepY = isShortLandscape ? 40 : w < 680 ? 54 : 58;

    const results: ProjectedUnitPos[] = units.map((u) => {
      const vis = this.battleUnits.get(u.uid);
      if (!vis || !u.alive) return { uid: u.uid, x: 0, y: 0, visible: false };
      this.tempVec.copy(vis.root.position);
      this.tempVec.y += u.isBoss ? 2.85 : vis.isFlying ? 2.15 : 2.1;
      this.tempVec.project(this.battleCamera);
      const visible = this.tempVec.z < 1 && this.tempVec.z > -1;
      const rawX = (this.tempVec.x * 0.5 + 0.5) * w;
      const rawY = (-this.tempVec.y * 0.5 + 0.5) * h;
      return {
        uid: u.uid,
        x: Math.max(padX, Math.min(w - padX, rawX)),
        y: Math.max(minY, Math.min(maxY, rawY)),
        visible,
      };
    });

    // Deterministic 2D bounding-box de-overlap pass (6 iterations)
    const visibleItems = results.filter((r) => r.visible);
    for (let iter = 0; iter < 6; iter++) {
      for (let i = 0; i < visibleItems.length; i++) {
        for (let j = i + 1; j < visibleItems.length; j++) {
          const a = visibleItems[i];
          const b = visibleItems[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const overlapX = minSepX - Math.abs(dx);
          const overlapY = minSepY - Math.abs(dy);
          if (overlapX > 0 && overlapY > 0) {
            if (overlapY <= overlapX) {
              const push = overlapY * 0.52;
              const sign = dy >= 0 ? 1 : -1;
              a.y -= push * sign;
              b.y += push * sign;
            } else {
              const push = overlapX * 0.52;
              const sign = dx >= 0 ? 1 : -1;
              a.x -= push * sign;
              b.x += push * sign;
            }
            a.x = Math.max(padX, Math.min(w - padX, a.x));
            b.x = Math.max(padX, Math.min(w - padX, b.x));
            a.y = Math.max(minY, Math.min(maxY, a.y));
            b.y = Math.max(minY, Math.min(maxY, b.y));
          }
        }
      }
    }

    return results;
  }

  private animateUnitLiving(vis: UnitVisual, dt: number, phase: number): void {
    if (vis.upperBody) {
      vis.upperBody.position.y = 0.76 + Math.sin(this.clockTime * 2.4 + phase) * 0.016;
    }
    if (vis.headGroup) {
      vis.headGroup.rotation.y = Math.sin(this.clockTime * 0.9 + phase * 1.7) * 0.12;
    }
    if (vis.cloakParts) {
      for (let i = 0; i < vis.cloakParts.length; i++) {
        vis.cloakParts[i].rotation.x = 0.18 + Math.sin(this.clockTime * 2.8 + phase + i * 0.7) * 0.08;
      }
    }
    if (vis.rotors) {
      for (const r of vis.rotors) {
        r.rotation.y += dt * 22;
      }
    }
    if (vis.dronePivot) {
      vis.dronePivot.rotation.y = this.clockTime * 2.0 + phase;
    }
  }

  render(dt: number): void {
    this.clockTime += dt;

    if (this.mode === 'battle') {
      this.helideck.update(this.clockTime);
      this.vfx.update(dt);

      for (const vis of this.battleUnits.values()) {
        if (!vis.root.visible) continue;
        const phase = vis.root.position.x * 0.9 + vis.root.position.z * 0.7;
        if (vis.isFlying) {
          vis.body.position.y = Math.sin(this.clockTime * 3.1 + phase) * 0.13;
        } else if (vis.body.position.y <= 0.04) {
          vis.body.position.y = 0;
        }
        this.animateUnitLiving(vis, dt, phase);
      }

      const shake = this.vfx.shakeAmount;
      let camOffX = 0;
      let camOffY = 0;
      let camOffZ = 0;
      this.tempLook.copy(this.baseBattleLook);

      if (this.cutIn) {
        this.cutIn.elapsed += dt;
        const u = Math.min(1, this.cutIn.elapsed / this.cutIn.duration);
        const env = Math.sin(u * Math.PI);
        camOffX = this.cutIn.offset.x * env;
        camOffY = this.cutIn.offset.y * env;
        camOffZ = this.cutIn.offset.z * env;
        this.tempLook.addScaledVector(this.cutIn.lookOffset, env);
        this.battleRimLight.color.setHex(this.cutIn.rimColor);
        this.battleRimLight.intensity =
          this.cutIn.baseRimIntensity +
          (this.cutIn.peakRimIntensity - this.cutIn.baseRimIntensity) * env;
        if (u >= 1) {
          this.clearCutIn();
        }
      }

      this.battleCamera.position.set(
        this.baseBattleCamPos.x + camOffX + (Math.random() - 0.5) * shake + Math.sin(this.clockTime * 0.32) * 0.28,
        this.baseBattleCamPos.y + camOffY + (Math.random() - 0.5) * shake * 0.8,
        this.baseBattleCamPos.z + camOffZ + (Math.random() - 0.5) * shake,
      );
      this.battleCamera.lookAt(this.tempLook);
      this.renderer.render(this.battleScene, this.battleCamera);
    } else if (this.mode === 'general') {
      this.activeGeneralBackdrop?.update(this.clockTime, dt);
      this.renderer.render(this.generalScene, this.generalCamera);
    } else {
      this.rosterVfx.update(dt);
      this.rosterTurnGroup.rotation.y = Math.sin(this.clockTime * 0.4) * 0.24;
      for (const { vis } of this.rosterUnits) {
        const phase = vis.root.position.x * 1.1;
        this.animateUnitLiving(vis, dt, phase);
      }
      this.renderer.render(this.rosterScene, this.rosterCamera);
    }
  }
}
