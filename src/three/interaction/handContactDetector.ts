import * as THREE from 'three';
import { ArmSide } from '../actions/characterActionParser';
import { LiveSelfContactFrame } from '../kinematics/armRigAndIK';
import { PlayerProxyJoints } from '../models/bedProp';
import { ModelProfileConfig } from '../models/modelRegistry';
import {
  evaluateHumanoidHeadOnlySDF,
  evaluateHumanoidTorsoOnlySDF,
} from '../models/sdfHumanoid';
import { BodyType, TOUCH_ZONE_META, TouchZoneId } from '../spec/rigSpec';

export type PlayerContactPointId =
  | 'player_palm_l'
  | 'player_palm_r'
  | 'player_wrist_l'
  | 'player_wrist_r'
  | 'player_shoulder_l'
  | 'player_shoulder_r'
  | 'player_chest'
  | 'player_waist';

export interface PlayerContactPointMeta {
  id: PlayerContactPointId;
  defaultLabel: string;
  radius: number;
}

export const PLAYER_CONTACT_POINTS: readonly PlayerContactPointMeta[] = [
  { id: 'player_palm_l', defaultLabel: '左手心', radius: 0.060 },
  { id: 'player_palm_r', defaultLabel: '右手心', radius: 0.060 },
  { id: 'player_wrist_l', defaultLabel: '左手腕', radius: 0.050 },
  { id: 'player_wrist_r', defaultLabel: '右手腕', radius: 0.050 },
  { id: 'player_shoulder_l', defaultLabel: '左肩', radius: 0.070 },
  { id: 'player_shoulder_r', defaultLabel: '右肩', radius: 0.070 },
  { id: 'player_chest', defaultLabel: '胸口', radius: 0.088 },
  { id: 'player_waist', defaultLabel: '腰腹', radius: 0.084 },
] as const;

export const PLAYER_CONTACT_POINT_MAP: Record<PlayerContactPointId, PlayerContactPointMeta> = {
  player_palm_l: PLAYER_CONTACT_POINTS[0],
  player_palm_r: PLAYER_CONTACT_POINTS[1],
  player_wrist_l: PLAYER_CONTACT_POINTS[2],
  player_wrist_r: PLAYER_CONTACT_POINTS[3],
  player_shoulder_l: PLAYER_CONTACT_POINTS[4],
  player_shoulder_r: PLAYER_CONTACT_POINTS[5],
  player_chest: PLAYER_CONTACT_POINTS[6],
  player_waist: PLAYER_CONTACT_POINTS[7],
};

export type PlayerCustomNameMap = Partial<Record<PlayerContactPointId, string>>;

export function resolvePlayerPointDisplayLabel(
  pointId: PlayerContactPointId,
  customNames?: PlayerCustomNameMap
): string {
  const custom = customNames?.[pointId]?.trim();
  if (custom) return custom;
  return PLAYER_CONTACT_POINT_MAP[pointId].defaultLabel;
}

export interface HandDragContactResult {
  key: string;
  handSide: ArmSide;
  handLabel: '左手' | '右手';
  owner: 'self' | 'player';
  ownerLabel: '自己' | '你';
  targetId: TouchZoneId | PlayerContactPointId;
  targetLabel: string;
  /** Surface clearance in meters (lower = closer contact) */
  clearance: number;
  /** Complete live prompt text, e.g. "TA 的右手碰到了自己的左肩" */
  promptText: string;
  /** World-space anchor of the moved palm center when detected */
  palmWorld: { x: number; y: number; z: number };
}

export interface HandContactLogEntry {
  id: string;
  handSide: ArmSide;
  handLabel: '左手' | '右手';
  owner: 'self' | 'player';
  ownerLabel: '自己' | '你';
  targetId: TouchZoneId | PlayerContactPointId;
  targetLabel: string;
  /** Formatted release entry: "哪只手 · 谁 · 哪里" */
  summaryText: string;
  timestamp: number;
}

interface InternalCandidate {
  key: string;
  owner: 'self' | 'player';
  targetId: TouchZoneId | PlayerContactPointId;
  targetLabel: string;
  clearance: number;
  enterThreshold: number;
  exitThreshold: number;
}

const ENTER_SELF_SURFACE = 0.080;
const EXIT_SELF_SURFACE = 0.098;
const ENTER_SELF_THIGH = 0.074;
const EXIT_SELF_THIGH = 0.090;
const ENTER_SAME_SHOULDER = 0.034;
const EXIT_SAME_SHOULDER = 0.046;
const ENTER_PLAYER_SPHERE = 0.074;
const EXIT_PLAYER_SPHERE = 0.096;
const ANTI_FLICKER_HYSTERESIS = 0.014;

const _seg = new THREE.Vector3();
const _diff = new THREE.Vector3();
const _closest = new THREE.Vector3();
const _pHead = new THREE.Vector3();
const _pChest = new THREE.Vector3();
const _pSpine = new THREE.Vector3();
const _pHips = new THREE.Vector3();
const _pTorsoSel = new THREE.Vector3();
const _grad = new THREE.Vector3();
const _surfacePt = new THREE.Vector3();
const _viewDir = new THREE.Vector3();
const _palmWorld = new THREE.Vector3();
const _medialShoulder = new THREE.Vector3();
const _intimateA = new THREE.Vector3();
const _intimateB = new THREE.Vector3();

function distPointToSegment(
  p: THREE.Vector3,
  a: THREE.Vector3,
  b: THREE.Vector3
): number {
  _seg.subVectors(b, a);
  const lenSq = _seg.lengthSq();
  if (lenSq < 1e-8) return p.distanceTo(a);
  const t = Math.max(0, Math.min(1, _diff.subVectors(p, a).dot(_seg) / lenSq));
  _closest.copy(a).addScaledVector(_seg, t);
  return p.distanceTo(_closest);
}

function computeHeadGradient(
  p: THREE.Vector3,
  bodyType: BodyType,
  out: THREE.Vector3
): THREE.Vector3 {
  const eps = 0.004;
  const gx =
    evaluateHumanoidHeadOnlySDF(p.x + eps, p.y, p.z, bodyType) -
    evaluateHumanoidHeadOnlySDF(p.x - eps, p.y, p.z, bodyType);
  const gy =
    evaluateHumanoidHeadOnlySDF(p.x, p.y + eps, p.z, bodyType) -
    evaluateHumanoidHeadOnlySDF(p.x, p.y - eps, p.z, bodyType);
  const gz =
    evaluateHumanoidHeadOnlySDF(p.x, p.y, p.z + eps, bodyType) -
    evaluateHumanoidHeadOnlySDF(p.x, p.y, p.z - eps, bodyType);
  out.set(gx, gy, gz);
  if (out.lengthSq() > 1e-12) out.normalize();
  else out.set(0, 0, 1);
  return out;
}

function computeTorsoGradient(
  p: THREE.Vector3,
  bodyType: BodyType,
  out: THREE.Vector3
): THREE.Vector3 {
  const eps = 0.004;
  const gx =
    evaluateHumanoidTorsoOnlySDF(p.x + eps, p.y, p.z, bodyType) -
    evaluateHumanoidTorsoOnlySDF(p.x - eps, p.y, p.z, bodyType);
  const gy =
    evaluateHumanoidTorsoOnlySDF(p.x, p.y + eps, p.z, bodyType) -
    evaluateHumanoidTorsoOnlySDF(p.x, p.y - eps, p.z, bodyType);
  const gz =
    evaluateHumanoidTorsoOnlySDF(p.x, p.y, p.z + eps, bodyType) -
    evaluateHumanoidTorsoOnlySDF(p.x, p.y, p.z - eps, bodyType);
  out.set(gx, gy, gz);
  if (out.lengthSq() > 1e-12) out.normalize();
  else out.set(0, 0, 1);
  return out;
}

function isZoneExcludedForDraggedArm(zone: TouchZoneId, draggedSide: ArmSide): boolean {
  if (draggedSide === 'left') {
    return (
      zone === 'palm_l' ||
      zone === 'hand_back_l' ||
      zone === 'wrist_l' ||
      zone === 'forearm_l' ||
      zone === 'upper_arm_l'
    );
  }
  return (
    zone === 'palm_r' ||
    zone === 'hand_back_r' ||
    zone === 'wrist_r' ||
    zone === 'forearm_r' ||
    zone === 'upper_arm_r'
  );
}

function collectSelfCandidates(
  frame: LiveSelfContactFrame,
  profile: ModelProfileConfig,
  out: InternalCandidate[]
): void {
  const palm = frame.palmLocal;
  const bodyType = profile.bodyType;
  const isMale = bodyType === 'male';

  const upsertSelf = (
    zone: TouchZoneId,
    clearance: number,
    enterThreshold = ENTER_SELF_SURFACE,
    exitThreshold = EXIT_SELF_SURFACE
  ) => {
    if (isZoneExcludedForDraggedArm(zone, frame.side)) return;
    if (clearance > exitThreshold) return;
    const key = `self:${zone}`;
    const existing = out.find((c) => c.key === key);
    if (existing) {
      if (clearance < existing.clearance) {
        existing.clearance = clearance;
        existing.enterThreshold = enterThreshold;
        existing.exitThreshold = exitThreshold;
      }
      return;
    }
    out.push({
      key,
      owner: 'self',
      targetId: zone,
      targetLabel: TOUCH_ZONE_META[zone].label,
      clearance,
      enterThreshold,
      exitThreshold,
    });
  };

  // 1. Deformed Head & Neck (arm-free SDF in live Head inverse space)
  _pHead.copy(palm).applyMatrix4(frame.headDeltaInv);
  if (_pHead.y >= 1.335 && _pHead.y <= 1.78) {
    const dHead = evaluateHumanoidHeadOnlySDF(_pHead.x, _pHead.y, _pHead.z, bodyType);
    if (dHead <= EXIT_SELF_SURFACE) {
      computeHeadGradient(_pHead, bodyType, _grad);
      _surfacePt.copy(_pHead).addScaledVector(_grad, -dHead);
      if (_surfacePt.y >= 1.345) {
        _viewDir.copy(_grad);
        const zone = profile.touchConfig.classifyHit({
          restLocalPoint: _surfacePt,
          restLocalNormal: _grad,
          restViewDirLocal: _viewDir,
          accessorySlot: 'body',
        });
        upsertSelf(zone, Math.max(0, dHead));
      }
    }
  }

  // 2. Deformed Torso (Chest / Abdomen / Waist / Back / Buttocks / Intimate) in Chest/Spine/Hips spaces
  _pChest.copy(palm).applyMatrix4(frame.chestDeltaInv);
  _pSpine.copy(palm).applyMatrix4(frame.spineDeltaInv);
  _pHips.copy(palm).applyMatrix4(frame.hipsDeltaInv);

  let bestTorsoD = Infinity;
  let hasBestTorso = false;

  if (_pChest.y >= 1.11 && _pChest.y <= 1.40) {
    const dC = evaluateHumanoidTorsoOnlySDF(_pChest.x, _pChest.y, _pChest.z, bodyType);
    if (dC < bestTorsoD) {
      bestTorsoD = dC;
      _pTorsoSel.copy(_pChest);
      hasBestTorso = true;
    }
  }
  if (_pSpine.y >= 0.93 && _pSpine.y <= 1.18) {
    const dS = evaluateHumanoidTorsoOnlySDF(_pSpine.x, _pSpine.y, _pSpine.z, bodyType);
    if (dS < bestTorsoD) {
      bestTorsoD = dS;
      _pTorsoSel.copy(_pSpine);
      hasBestTorso = true;
    }
  }
  if (_pHips.y >= 0.68 && _pHips.y <= 0.98) {
    const dH = evaluateHumanoidTorsoOnlySDF(_pHips.x, _pHips.y, _pHips.z, bodyType);
    if (dH < bestTorsoD) {
      bestTorsoD = dH;
      _pTorsoSel.copy(_pHips);
      hasBestTorso = true;
    }
  }

  if (hasBestTorso && bestTorsoD <= EXIT_SELF_SURFACE) {
    computeTorsoGradient(_pTorsoSel, bodyType, _grad);
    _surfacePt.copy(_pTorsoSel).addScaledVector(_grad, -bestTorsoD);
    _viewDir.copy(_grad);
    const zone = profile.touchConfig.classifyHit({
      restLocalPoint: _surfacePt,
      restLocalNormal: _grad,
      restViewDirLocal: _viewDir,
      accessorySlot: 'body',
    });
    upsertSelf(zone, Math.max(0, bestTorsoD));
  }

  // 2b. Dedicated live Crotch / Intimate region in Hips space (front & underside, never rear buttocks)
  if (
    Math.abs(_pHips.x) <= 0.076 &&
    _pHips.y >= 0.700 &&
    _pHips.y <= 0.862 &&
    _pHips.z >= -0.015
  ) {
    _intimateA.set(0, 0.758, 0.028).applyMatrix4(frame.hipsDeltaMat);
    _intimateB.set(0, 0.842, 0.052).applyMatrix4(frame.hipsDeltaMat);
    const intimateDist = Math.max(0, distPointToSegment(palm, _intimateA, _intimateB) - 0.054);
    const centerBias = Math.abs(_pHips.x) <= 0.058 && _pHips.y <= 0.850 ? 0.014 : 0.004;
    upsertSelf('intimate', Math.max(0, intimateDist - centerBias));
  }

  // 3. Live Shoulders (clavicle-to-deltoid cap)
  for (const s of ['left', 'right'] as const) {
    const arm = frame.arms[s];
    if (!arm) continue;
    _medialShoulder.copy(arm.claviclePivot).lerp(arm.shoulder, 0.42);
    const radius = isMale ? 0.044 : 0.036;
    const dist = distPointToSegment(palm, _medialShoulder, arm.shoulder) - radius;
    const zone: TouchZoneId = s === 'left' ? 'shoulder_l' : 'shoulder_r';
    if (s === frame.side) {
      upsertSelf(zone, Math.max(0, dist), ENTER_SAME_SHOULDER, EXIT_SAME_SHOULDER);
    } else {
      upsertSelf(zone, Math.max(0, dist));
    }
  }

  // 4. Opposite Arm (explicitly excludes the dragged arm & hand!)
  const otherSide: ArmSide = frame.side === 'left' ? 'right' : 'left';
  const otherArm = frame.arms[otherSide];
  if (otherArm) {
    const uDist =
      distPointToSegment(palm, otherArm.shoulder, otherArm.elbow) - (isMale ? 0.040 : 0.032);
    upsertSelf(otherSide === 'left' ? 'upper_arm_l' : 'upper_arm_r', Math.max(0, uDist));

    const fDist =
      distPointToSegment(palm, otherArm.elbow, otherArm.wrist) - (isMale ? 0.030 : 0.024);
    upsertSelf(otherSide === 'left' ? 'forearm_l' : 'forearm_r', Math.max(0, fDist));

    const wDist = palm.distanceTo(otherArm.wrist) - (isMale ? 0.025 : 0.021);
    upsertSelf(otherSide === 'left' ? 'wrist_l' : 'wrist_r', Math.max(0, wDist));

    const pDist = palm.distanceTo(otherArm.palm) - (isMale ? 0.032 : 0.028);
    upsertSelf(otherSide === 'left' ? 'palm_l' : 'palm_r', Math.max(0, pDist));
  }

  // 5. Live Legs (Thighs & Calves)
  for (const s of ['left', 'right'] as const) {
    const leg = frame.legs[s];
    if (!leg) continue;
    const thighDist =
      distPointToSegment(palm, leg.hip, leg.knee) - (isMale ? 0.054 : 0.058);
    upsertSelf(
      s === 'left' ? 'thigh_l' : 'thigh_r',
      Math.max(0, thighDist),
      ENTER_SELF_THIGH,
      EXIT_SELF_THIGH
    );

    const calfDist =
      distPointToSegment(palm, leg.knee, leg.ankle) - (isMale ? 0.038 : 0.036);
    upsertSelf(s === 'left' ? 'calf_l' : 'calf_r', Math.max(0, calfDist));
  }
}

function collectPlayerCandidates(
  palmWorld: THREE.Vector3,
  playerJoints: PlayerProxyJoints,
  customNames: PlayerCustomNameMap | undefined,
  out: InternalCandidate[]
): void {
  const coords: Record<PlayerContactPointId, THREE.Vector3> = {
    player_palm_l: playerJoints.leftPalm,
    player_palm_r: playerJoints.rightPalm,
    player_wrist_l: playerJoints.leftWrist,
    player_wrist_r: playerJoints.rightWrist,
    player_shoulder_l: playerJoints.leftShoulder,
    player_shoulder_r: playerJoints.rightShoulder,
    player_chest: playerJoints.chestCenter,
    player_waist: playerJoints.waistCenter,
  };

  for (const meta of PLAYER_CONTACT_POINTS) {
    const pos = coords[meta.id];
    const centerDist = palmWorld.distanceTo(pos);
    const clearance = Math.max(0, centerDist - meta.radius);
    if (clearance <= EXIT_PLAYER_SPHERE) {
      out.push({
        key: `player:${meta.id}`,
        owner: 'player',
        targetId: meta.id,
        targetLabel: resolvePlayerPointDisplayLabel(meta.id, customNames),
        clearance,
        enterThreshold: ENTER_PLAYER_SPHERE,
        exitThreshold: EXIT_PLAYER_SPHERE,
      });
    }
  }
}

export interface EvaluateHandDragContactParams {
  side: ArmSide;
  characterRoot: THREE.Object3D;
  profile: ModelProfileConfig;
  frame: LiveSelfContactFrame | null;
  intimateModeActive: boolean;
  playerJoints: PlayerProxyJoints | null;
  customNames?: PlayerCustomNameMap;
  previousContact: HandDragContactResult | null;
}

/**
 * Evaluates what the dragged hand's REAL deformed 3D palm center is currently touching:
 * - Self body targets (excluding the dragged hand & connected forearm/upper arm)
 * - Player reference targets (when intimateModeActive && playerJoints exist)
 * Returns null if pulled away or only passing in front without touching; applies hysteresis to avoid flicker.
 */
export function evaluateHandDragContact(
  params: EvaluateHandDragContactParams
): HandDragContactResult | null {
  const {
    side,
    characterRoot,
    profile,
    frame,
    intimateModeActive,
    playerJoints,
    customNames,
    previousContact,
  } = params;

  if (!frame) return null;

  _palmWorld.copy(frame.palmLocal);
  characterRoot.localToWorld(_palmWorld);

  const candidates: InternalCandidate[] = [];
  collectSelfCandidates(frame, profile, candidates);

  if (intimateModeActive && playerJoints) {
    collectPlayerCandidates(_palmWorld, playerJoints, customNames, candidates);
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => a.clearance - b.clearance);
  const best = candidates[0];

  let chosen: InternalCandidate | null = null;

  if (previousContact) {
    const retained = candidates.find((c) => c.key === previousContact.key);
    if (retained && retained.clearance <= retained.exitThreshold) {
      // Hold previous contact unless challenger is strictly inside its enter threshold AND noticeably closer
      if (
        best.key !== retained.key &&
        best.clearance <= best.enterThreshold &&
        best.clearance < retained.clearance - ANTI_FLICKER_HYSTERESIS
      ) {
        chosen = best;
      } else {
        chosen = retained;
      }
    }
  }

  if (!chosen) {
    const enterable = candidates.filter((c) => c.clearance <= c.enterThreshold);
    if (enterable.length === 0) return null;
    chosen = enterable[0];
  }

  const handLabel: '左手' | '右手' = side === 'left' ? '左手' : '右手';
  const ownerLabel: '自己' | '你' = chosen.owner === 'self' ? '自己' : '你';
  const promptText =
    chosen.owner === 'self'
      ? `TA 的${handLabel}碰到了自己的${chosen.targetLabel}`
      : `TA 的${handLabel}碰到了你的${chosen.targetLabel}`;

  return {
    key: chosen.key,
    handSide: side,
    handLabel,
    owner: chosen.owner,
    ownerLabel,
    targetId: chosen.targetId,
    targetLabel: chosen.targetLabel,
    clearance: Number(chosen.clearance.toFixed(4)),
    promptText,
    palmWorld: {
      x: Number(_palmWorld.x.toFixed(3)),
      y: Number(_palmWorld.y.toFixed(3)),
      z: Number(_palmWorld.z.toFixed(3)),
    },
  };
}

export function buildReleaseContactLogEntry(
  contact: HandDragContactResult
): HandContactLogEntry {
  return {
    id: `contact_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    handSide: contact.handSide,
    handLabel: contact.handLabel,
    owner: contact.owner,
    ownerLabel: contact.ownerLabel,
    targetId: contact.targetId,
    targetLabel: contact.targetLabel,
    summaryText: `TA ${contact.handLabel} · ${contact.ownerLabel} · ${contact.targetLabel}`,
    timestamp: Date.now(),
  };
}
