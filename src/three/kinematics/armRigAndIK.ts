import * as THREE from 'three';
import {
  ArmSide,
  FootTarget,
  LookAtTarget,
  PelvisTarget,
  StepTarget,
} from '../actions/characterActionParser';
import {
  ArmRigAdapter,
  ArmSideCapability,
  LowerBodyCapability,
  LowerBodyPose,
  MattressConstraint,
  PostureMode,
  StepPlan,
  UpperBodyCapability,
  UpperBodyOrientation,
} from '../interaction/handActionCoordinator';
import {
  ArmMetricsSpec,
  BodyCollisionSpec,
  LowerBodySpec,
  ModelProfileConfig,
  PlaceholderSkinProfileConfig,
  UpperBodySpec,
} from '../models/modelRegistry';

export type { ArmSide } from '../actions/characterActionParser';

export const TOTAL_BONE_SLOTS = 20;

export const UPPER_BODY_SLOTS = {
  ROOT: 0,
  HIPS: 1,
  SPINE: 2,
  CHEST: 3,
  NECK: 4,
  HEAD: 5,
} as const;

export const LEG_SLOTS = {
  THIGH_L: 14,
  CALF_L: 15,
  FOOT_L: 16,
  THIGH_R: 17,
  CALF_R: 18,
  FOOT_R: 19,
} as const;

export interface ArmBoneSlotIndices {
  shoulder: number;
  upperArm: number;
  forearm: number;
  hand: number;
}

export interface ArmChainRig {
  side: ArmSide;
  sign: 1 | -1;
  slots: ArmBoneSlotIndices;
  metrics: ArmMetricsSpec;
  claviclePivot: THREE.Vector3;
  shoulderRest: THREE.Vector3;
  elbowRest: THREE.Vector3;
  wristRest: THREE.Vector3;
  handCenterRest: THREE.Vector3;
  handTipDirRest: THREE.Vector3;
  upperLength: number;
  foreLength: number;
  totalLength: number;
  upperRestDir: THREE.Vector3;
  foreRestDir: THREE.Vector3;
  clavicleRestDir: THREE.Vector3;
  shoulderBone: THREE.Bone;
  upperArmBone: THREE.Bone;
  forearmBone: THREE.Bone;
  handBone: THREE.Bone;
  currentWristTarget: THREE.Vector3;
}

export interface LegChainRig {
  side: ArmSide;
  sign: 1 | -1;
  slots: {
    thigh: number;
    calf: number;
    foot: number;
  };
  thighRest: THREE.Vector3;
  kneeRest: THREE.Vector3;
  ankleRest: THREE.Vector3;
  footRest: THREE.Vector3;
  soleOffsetY: number;
  thighLength: number;
  calfLength: number;
  totalLength: number;
  thighRestDir: THREE.Vector3;
  calfRestDir: THREE.Vector3;
  thighRestBasisInv: THREE.Quaternion;
  calfRestBasisInv: THREE.Quaternion;
  thighBone: THREE.Bone;
  calfBone: THREE.Bone;
  footBone: THREE.Bone;
}

export interface LiveArmPoseJoints {
  claviclePivot: THREE.Vector3;
  shoulder: THREE.Vector3;
  elbow: THREE.Vector3;
  wrist: THREE.Vector3;
  palm: THREE.Vector3;
  handTip: THREE.Vector3;
}

export interface LiveSelfContactFrame {
  side: ArmSide;
  palmLocal: THREE.Vector3;
  wristLocal: THREE.Vector3;
  headDeltaMat: THREE.Matrix4;
  headDeltaInv: THREE.Matrix4;
  chestDeltaMat: THREE.Matrix4;
  chestDeltaInv: THREE.Matrix4;
  spineDeltaMat: THREE.Matrix4;
  spineDeltaInv: THREE.Matrix4;
  hipsDeltaMat: THREE.Matrix4;
  hipsDeltaInv: THREE.Matrix4;
  arms: {
    left: LiveArmPoseJoints | null;
    right: LiveArmPoseJoints | null;
  };
  legs: {
    left: { hip: THREE.Vector3; knee: THREE.Vector3; ankle: THREE.Vector3 } | null;
    right: { hip: THREE.Vector3; knee: THREE.Vector3; ankle: THREE.Vector3 } | null;
  };
}

export interface CharacterArmRig extends ArmRigAdapter {
  profile: ModelProfileConfig;
  characterRoot: THREE.Group;
  rootBone: THREE.Bone;
  hipsBone: THREE.Bone | null;
  spineBone: THREE.Bone | null;
  chestBone: THREE.Bone | null;
  neckBone: THREE.Bone | null;
  headBone: THREE.Bone | null;
  bones: THREE.Bone[];
  skeleton: THREE.Skeleton;
  chains: Partial<Record<ArmSide, ArmChainRig>>;
  legChains: Partial<Record<ArmSide, LegChainRig>>;
  /** Maps skeleton/mesh bone indices to uBoneMatrices uniform slot indices (0..TOTAL_BONE_SLOTS-1) */
  boneToUniformSlot: Map<number, number>;
  /** Slot index assigned to stationary root */
  torsoSlot: number;
  getChain: (side: ArmSide) => ArmChainRig | null;
  getLegChain: (side: ArmSide) => LegChainRig | null;
  getBoneSlotForRole: (role: 'torso' | 'upper_arm_l' | 'upper_arm_r' | 'hand_l' | 'hand_r') => number;
  /** Recomputes bone matrices + uBoneMatrices array */
  syncSkeletonUniforms: (boneMatricesOut: THREE.Matrix4[]) => void;
  /** Binds an equipped garment mesh (e.g. top_tee / top_jacket) to torso + active arms */
  bindGarmentMesh: (mesh: THREE.Mesh, bindOffsetInCharSpace: THREE.Vector3) => THREE.SkinnedMesh;
  /** Binds an equipped hair mesh rigidly to the Head bone */
  bindHairMesh: (mesh: THREE.Mesh, bindOffsetInCharSpace: THREE.Vector3) => THREE.SkinnedMesh;
  /** Returns rest wrist position in characterRoot local space */
  getRestWristLocal: (side: ArmSide) => THREE.Vector3 | null;
  /** Returns shoulder pivot position in characterRoot local space */
  getShoulderOriginLocal: (side: ArmSide) => THREE.Vector3 | null;
  /** Returns live joint positions in characterRoot local space */
  getLiveArmJointsLocal: (side: ArmSide) => {
    shoulder: THREE.Vector3;
    elbow: THREE.Vector3;
    wrist: THREE.Vector3;
    handTip: THREE.Vector3;
  } | null;
  /** Returns live leg joint positions in characterRoot local space */
  getLiveLegJointsLocal: (side: ArmSide) => {
    hip: THREE.Vector3;
    knee: THREE.Vector3;
    ankle: THREE.Vector3;
  } | null;
  /** Returns live deformed palm center, body inverse transforms, and joints for contact detection */
  getLiveSelfContactFrame: (side: ArmSide) => LiveSelfContactFrame | null;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function sdEllipsoid(
  px: number,
  py: number,
  pz: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number
): number {
  const x = (px - cx) / rx;
  const y = (py - cy) / ry;
  const z = (pz - cz) / rz;
  const k0 = Math.sqrt(x * x + y * y + z * z);
  if (k0 < 1e-6) return -Math.min(rx, ry, rz);
  const x2 = x / rx;
  const y2 = y / ry;
  const z2 = z / rz;
  const k1 = Math.sqrt(x2 * x2 + y2 * y2 + z2 * z2);
  return (k0 * (k0 - 1.0)) / k1;
}

function sdTaperedCapsule(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  ra: number,
  rb: number
): number {
  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const dotBA = bax * bax + bay * bay + baz * baz;
  const h = dotBA > 1e-10 ? clamp((pax * bax + pay * bay + paz * baz) / dotBA, 0, 1) : 0;
  const dx = pax - bax * h;
  const dy = pay - bay * h;
  const dz = paz - baz * h;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * h);
}

function evalPlaceholderTorsoDistance(
  x: number,
  y: number,
  z: number,
  skinCfg: PlaceholderSkinProfileConfig,
  collision: BodyCollisionSpec
): number {
  const ax = Math.abs(x);
  const neck = sdTaperedCapsule(
    x,
    y,
    z,
    0,
    1.462,
    0.005,
    0,
    1.348,
    0.002,
    skinCfg.neckRadiusTop,
    skinCfg.neckRadiusBot
  );

  const uc = skinCfg.upperChest;
  const upperChest = sdEllipsoid(x, y, z, 0, uc.cy, 0.004, uc.rx, uc.ry, uc.rz);
  const chestPec = uc.pec
    ? sdEllipsoid(ax, y, z, uc.pec.cx, uc.pec.cy, uc.pec.cz, uc.pec.rx, uc.pec.ry, uc.pec.rz)
    : Infinity;
  const ub = skinCfg.upperBack;
  const upperBack = sdEllipsoid(
    ub.cx > 0 ? ax : x,
    y,
    z,
    ub.cx,
    ub.cy,
    ub.cz,
    ub.rx,
    ub.ry,
    ub.rz
  );
  const mw = skinCfg.midWaist;
  const midWaist = sdEllipsoid(x, y, z, 0, mw.cy, 0.001, mw.rx, mw.ry, mw.rz);
  const pv = skinCfg.pelvis;
  const pelvis = sdEllipsoid(x, y, z, 0, pv.cy, 0.001, pv.rx, pv.ry, pv.rz);
  const hipSide = pv.hipSide
    ? sdEllipsoid(ax, y, z, pv.hipSide.cx, pv.hipSide.cy, 0.0, pv.hipSide.rx, pv.hipSide.ry, pv.hipSide.rz)
    : Infinity;

  let thighDist = Infinity;
  for (const cap of collision.thighCapsules) {
    thighDist = Math.min(
      thighDist,
      sdTaperedCapsule(
        x,
        y,
        z,
        cap.a.x,
        cap.a.y,
        cap.a.z,
        cap.b.x,
        cap.b.y,
        cap.b.z,
        skinCfg.thighRadiusTop,
        skinCfg.thighRadiusBot
      )
    );
  }

  return Math.min(neck, upperChest, chestPec, upperBack, midWaist, pelvis, hipSide, thighDist);
}

function evalPlaceholderArmDistance(
  px: number,
  py: number,
  pz: number,
  chain: ArmChainRig,
  skinCfg: PlaceholderSkinProfileConfig
): number {
  const sh = chain.shoulderRest;
  const el = chain.elbowRest;
  const wr = chain.wristRest;
  const hc = chain.handCenterRest;
  const sign = chain.sign;
  const r = skinCfg.armRadii;

  const deltoid = sdEllipsoid(
    px,
    py,
    pz,
    sh.x - sign * 0.002,
    sh.y,
    sh.z,
    r.deltoid.rx,
    r.deltoid.ry,
    r.deltoid.rz
  );
  const upperArm = sdTaperedCapsule(
    px,
    py,
    pz,
    sh.x + sign * 0.002,
    sh.y - 0.018,
    sh.z + 0.001,
    el.x,
    el.y,
    el.z,
    r.upperStart,
    r.elbow
  );
  const forearm = sdTaperedCapsule(
    px,
    py,
    pz,
    el.x,
    el.y,
    el.z,
    wr.x,
    wr.y,
    wr.z,
    r.elbow,
    r.wrist
  );
  const hand = sdTaperedCapsule(
    px,
    py,
    pz,
    wr.x,
    wr.y,
    wr.z,
    hc.x - sign * 0.007,
    hc.y - 0.068 * r.handScale,
    hc.z + 0.008,
    0.026 * r.handScale,
    0.014 * r.handScale
  );

  return Math.min(deltoid, upperArm, forearm, hand);
}

function normalizeTop4Candidates(
  candidates: Array<[number, number]>,
  fallbackSlot: number,
  outIndices: [number, number, number, number],
  outWeights: [number, number, number, number]
): void {
  const sorted = candidates.filter(([, w]) => w > 1e-6).sort((a, b) => b[1] - a[1]);
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    if (i < sorted.length) {
      outIndices[i] = sorted[i][0];
      outWeights[i] = sorted[i][1];
      sum += sorted[i][1];
    } else {
      outIndices[i] = 0;
      outWeights[i] = 0;
    }
  }
  if (sum <= 1e-6) {
    outIndices[0] = fallbackSlot;
    outIndices[1] = 0;
    outIndices[2] = 0;
    outIndices[3] = 0;
    outWeights[0] = 1;
    outWeights[1] = 0;
    outWeights[2] = 0;
    outWeights[3] = 0;
  } else {
    const inv = 1 / sum;
    for (let i = 0; i < 4; i++) {
      outWeights[i] *= inv;
    }
  }
}

/**
 * Evaluates vertical torso/pelvis/neck/head blend weights.
 * Base of spine sits on HIPS (slot 1) so pelvis translation/pitch carries the upper body.
 */
function computeTorsoVerticalWeights(
  ax: number,
  y: number,
  hipsSlot: number,
  hasTorso: boolean,
  hasHead: boolean
): { hipsW: number; spineW: number; chestW: number; neckW: number; headW: number; baseSlot: number } {
  const baseSlot = hipsSlot;
  if (!hasTorso && !hasHead) {
    return { hipsW: 1, spineW: 0, chestW: 0, neckW: 0, headW: 0, baseSlot };
  }

  let hipsW = 1;
  let spineW = 0;
  let chestW = 0;
  let neckW = 0;
  let headW = 0;

  if (hasTorso) {
    const spineBase = smoothstep(0.86, 1.045, y);
    const chestFromSpine = smoothstep(1.03, 1.215, y);
    hipsW = 1 - spineBase;
    spineW = spineBase * (1 - chestFromSpine);
    chestW = spineBase * chestFromSpine;
  }

  if (hasHead) {
    if (y >= 1.455) {
      return { hipsW: 0, spineW: 0, chestW: 0, neckW: 0, headW: 1, baseSlot };
    }
    if (y >= 1.335 && ax < 0.088) {
      const neckBlend = smoothstep(1.335, 1.385, y);
      const headBlend = smoothstep(1.39, 1.445, y);
      const baseChest = hasTorso ? chestW : hipsW;
      const keepChest = baseChest * (1 - neckBlend);
      neckW = baseChest * neckBlend * (1 - headBlend);
      headW = baseChest * neckBlend * headBlend;
      if (hasTorso) {
        chestW = keepChest;
      } else {
        hipsW = keepChest;
      }
    }
  }

  return { hipsW, spineW, chestW, neckW, headW, baseSlot };
}

/**
 * Computes smooth lower-body LBS weights (Hips <-> Thigh <-> Calf <-> Foot)
 * keeping the seated glute cushion stable while allowing crisp 90+ deg hip & knee bends.
 */
function computeLowerBodyLegWeights(
  x: number,
  y: number,
  z: number,
  legChains: Partial<Record<ArmSide, LegChainRig>>,
  hipsSlot: number
): Array<[number, number]> {
  const ax = Math.abs(x);
  const side: ArmSide = x >= 0 ? 'left' : 'right';
  const leg = legChains[side];
  if (!leg) {
    return [[hipsSlot, 1]];
  }

  const th = leg.thighRest;
  const kn = leg.kneeRest;
  const ak = leg.ankleRest;

  // Foot sole & ankle hinge
  const ankleT = smoothstep(ak.y + 0.032, ak.y - 0.020, y);
  if (ankleT >= 0.999) {
    return [[leg.slots.foot, 1]];
  }

  // Thigh vs Calf blend around the knee
  const pRelTh = new THREE.Vector3(x - th.x, y - th.y, z - th.z);
  const sThigh = pRelTh.dot(leg.thighRestDir);
  const kneeT = smoothstep(-0.044, 0.044, sThigh - leg.thighLength);

  const rawThighW = (1 - kneeT) * (1 - ankleT);
  const rawCalfW = kneeT * (1 - ankleT);
  const rawFootW = ankleT;

  // Hip-to-thigh crease & glute cushion stabilization above y = 0.77
  if (y < 0.77) {
    return [
      [leg.slots.thigh, rawThighW],
      [leg.slots.calf, rawCalfW],
      [leg.slots.foot, rawFootW],
    ];
  }

  // Smooth crotch/pelvis center split + preserve rear glutes on Hips so seat contact stays plump
  const sideSpread = smoothstep(0.018, 0.068, ax);
  const hipDrop = smoothstep(0.905, 0.775, y);
  const gluteAnchor =
    smoothstep(-0.012, -0.048, z) * smoothstep(0.79, 0.855, y);
  const legShare = clamp(hipDrop * (0.28 + 0.72 * sideSpread) * (1 - 0.78 * gluteAnchor), 0, 1);
  const hipsW = 1 - legShare;

  return [
    [hipsSlot, hipsW],
    [leg.slots.thigh, legShare * rawThighW],
    [leg.slots.calf, legShare * rawCalfW],
    [leg.slots.foot, legShare * rawFootW],
  ];
}

/**
 * Evaluates procedural placeholder LBS vertex weights across Hips, Spine, Chest, Neck, Head,
 * active arm chains, and active leg chains.
 */
function computePlaceholderSkinWeights(
  charPos: THREE.Vector3,
  profile: ModelProfileConfig,
  chains: Partial<Record<ArmSide, ArmChainRig>>,
  legChains: Partial<Record<ArmSide, LegChainRig>>,
  hipsSlot: number,
  hasTorso: boolean,
  hasHead: boolean,
  hasLegs: boolean,
  outIndices: [number, number, number, number],
  outWeights: [number, number, number, number],
  meshName = ''
): void {
  const skinCfg = profile.placeholderSkin;
  if (!skinCfg) {
    outIndices[0] = hipsSlot;
    outIndices[1] = 0;
    outIndices[2] = 0;
    outIndices[3] = 0;
    outWeights[0] = 1;
    outWeights[1] = 0;
    outWeights[2] = 0;
    outWeights[3] = 0;
    return;
  }

  const x = charPos.x;
  const y = charPos.y;
  const z = charPos.z;
  const ax = Math.abs(x);

  const vWeights = computeTorsoVerticalWeights(ax, y, hipsSlot, hasTorso, hasHead);
  const side: ArmSide = x >= 0 ? 'left' : 'right';
  const chain = chains[side];

  const isGarmentMesh = meshName.length > 0 && !meshName.includes('BaseBody');

  // Below pelvisCutoffY (y < 0.65): purely legs & feet (hands never hang this low at rest)
  if (y < skinCfg.pelvisCutoffY && !isGarmentMesh && hasLegs) {
    normalizeTop4Candidates(
      computeLowerBodyLegWeights(x, y, z, legChains, hipsSlot),
      hipsSlot,
      outIndices,
      outWeights
    );
    return;
  }

  const inNeckOrHead = y > 1.335 && ax < 0.092;
  if (!chain || ax < skinCfg.midlineStopX || y > skinCfg.headCutoffY || inNeckOrHead) {
    if (y < 0.90 && !isGarmentMesh && hasLegs) {
      normalizeTop4Candidates(
        computeLowerBodyLegWeights(x, y, z, legChains, hipsSlot),
        hipsSlot,
        outIndices,
        outWeights
      );
      return;
    }
    normalizeTop4Candidates(
      [
        [hipsSlot, vWeights.hipsW],
        [UPPER_BODY_SLOTS.SPINE, vWeights.spineW],
        [UPPER_BODY_SLOTS.CHEST, vWeights.chestW],
        [UPPER_BODY_SLOTS.NECK, vWeights.neckW],
        [UPPER_BODY_SLOTS.HEAD, vWeights.headW],
      ],
      hipsSlot,
      outIndices,
      outWeights
    );
    return;
  }

  const gBind = profile.garmentBinding;
  const isStationaryGarment =
    isGarmentMesh && gBind.stationaryMeshPatterns.some((pat) => meshName.includes(pat));

  if (isStationaryGarment) {
    const armHoleBlend =
      y > gBind.armHoleMinY && ax > gBind.armHoleStartX
        ? smoothstep(gBind.armHoleStartX, gBind.armHoleEndX, ax) * 0.45
        : 0;
    const chestScale = 1 - armHoleBlend;
    normalizeTop4Candidates(
      [
        [hipsSlot, vWeights.hipsW],
        [UPPER_BODY_SLOTS.SPINE, vWeights.spineW],
        [UPPER_BODY_SLOTS.CHEST, vWeights.chestW * chestScale],
        [UPPER_BODY_SLOTS.NECK, vWeights.neckW],
        [chain.slots.shoulder, vWeights.chestW * armHoleBlend],
      ],
      hipsSlot,
      outIndices,
      outWeights
    );
    return;
  }

  const sh = chain.shoulderRest;
  const el = chain.elbowRest;
  const sign = chain.sign;

  const dTorso = evalPlaceholderTorsoDistance(x, y, z, skinCfg, profile.bodyCollision);
  const dArm = evalPlaceholderArmDistance(x, y, z, chain, skinCfg);

  const armpitClear = y < skinCfg.armpitCutoffY && ax < skinCfg.armpitInnerX;
  let armInfluence: number;
  if (armpitClear && dTorso < dArm) {
    armInfluence = 0;
  } else {
    armInfluence = smoothstep(-0.022, 0.022, dTorso - dArm);
  }

  const isSleeve = gBind.sleeveMeshPatterns.some((pat) => meshName.includes(pat));
  if (isSleeve) {
    armInfluence = Math.max(armInfluence, smoothstep(Math.abs(sh.x) * 0.72, Math.abs(sh.x) * 0.94, ax));
  }

  const clavicleFactor =
    y > skinCfg.armpitCutoffY && ax < skinCfg.clavicleShelfOuterX
      ? smoothstep(0.058, Math.abs(sh.x) - 0.01, ax) * smoothstep(1.245, 1.31, y) * 0.65
      : 0;

  if (armInfluence <= 0.002 && clavicleFactor <= 0.002) {
    if (y < 0.90 && !isGarmentMesh && hasLegs) {
      normalizeTop4Candidates(
        computeLowerBodyLegWeights(x, y, z, legChains, hipsSlot),
        hipsSlot,
        outIndices,
        outWeights
      );
      return;
    }
    normalizeTop4Candidates(
      [
        [hipsSlot, vWeights.hipsW],
        [UPPER_BODY_SLOTS.SPINE, vWeights.spineW],
        [UPPER_BODY_SLOTS.CHEST, vWeights.chestW],
        [UPPER_BODY_SLOTS.NECK, vWeights.neckW],
        [UPPER_BODY_SLOTS.HEAD, vWeights.headW],
      ],
      hipsSlot,
      outIndices,
      outWeights
    );
    return;
  }

  const upperAxis = chain.upperRestDir;
  const foreAxis = chain.foreRestDir;

  const pRelSh = new THREE.Vector3(x - sh.x, y - sh.y, z - sh.z);
  const sUpper = pRelSh.dot(upperAxis);
  const pRelEl = new THREE.Vector3(x - el.x, y - el.y, z - el.z);
  const sFore = pRelEl.dot(foreAxis);

  const elbowT = smoothstep(-0.038, 0.038, sUpper - chain.upperLength);
  const wristT = smoothstep(-0.024, 0.024, sFore - chain.foreLength);

  const medialDist = sign * (x - sh.x);
  const deltoidUpperBlend =
    smoothstep(-0.034, 0.018, medialDist) * smoothstep(-0.025, 0.025, sUpper + 0.015);
  const wUpperBase = (1 - elbowT) * deltoidUpperBlend;
  const wShoulderFromArm = (1 - elbowT) * (1 - deltoidUpperBlend);
  const wFore = elbowT * (1 - wristT);
  const wHand = elbowT * wristT;

  const nonArmW = clamp((1 - armInfluence) * (1 - clavicleFactor), 0, 1);
  const clavicleW = clamp(
    (1 - armInfluence) * clavicleFactor + armInfluence * wShoulderFromArm,
    0,
    1
  );
  const upperW = armInfluence * wUpperBase;
  const foreW = armInfluence * wFore;
  const handW = armInfluence * wHand;

  const baseCandidates: Array<[number, number]> =
    y < 0.90 && !isGarmentMesh && hasLegs && nonArmW > 0.001
      ? computeLowerBodyLegWeights(x, y, z, legChains, hipsSlot).map(
          ([slot, w]) => [slot, w * nonArmW] as [number, number]
        )
      : [
          [hipsSlot, nonArmW * vWeights.hipsW],
          [UPPER_BODY_SLOTS.SPINE, nonArmW * vWeights.spineW],
          [UPPER_BODY_SLOTS.CHEST, nonArmW * vWeights.chestW],
        ];

  normalizeTop4Candidates(
    [
      ...baseCandidates,
      [chain.slots.shoulder, clavicleW],
      [chain.slots.upperArm, upperW],
      [chain.slots.forearm, foreW],
      [chain.slots.hand, handW],
    ],
    hasTorso ? UPPER_BODY_SLOTS.CHEST : hipsSlot,
    outIndices,
    outWeights
  );
}

function attachSkinAttributesAndUpgradeMesh(
  mesh: THREE.Mesh,
  profile: ModelProfileConfig,
  chains: Partial<Record<ArmSide, ArmChainRig>>,
  legChains: Partial<Record<ArmSide, LegChainRig>>,
  skeleton: THREE.Skeleton,
  hipsSlot: number,
  hasTorso: boolean,
  hasHead: boolean,
  hasLegs: boolean,
  bindOffsetInCharSpace = new THREE.Vector3(0, 0, 0),
  rigidSlotOverride?: number
): THREE.SkinnedMesh {
  const geo = mesh.geometry;
  const posAttr = geo.attributes.position;
  const count = posAttr.count;

  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  if (rigidSlotOverride !== undefined) {
    for (let i = 0; i < count; i++) {
      const base = i * 4;
      skinIndices[base] = rigidSlotOverride;
      skinWeights[base] = 1;
    }
  } else {
    const tmpCharPos = new THREE.Vector3();
    const idxTuple: [number, number, number, number] = [0, 0, 0, 0];
    const wgtTuple: [number, number, number, number] = [1, 0, 0, 0];

    for (let i = 0; i < count; i++) {
      tmpCharPos.fromBufferAttribute(posAttr, i).add(bindOffsetInCharSpace);
      computePlaceholderSkinWeights(
        tmpCharPos,
        profile,
        chains,
        legChains,
        hipsSlot,
        hasTorso,
        hasHead,
        hasLegs,
        idxTuple,
        wgtTuple,
        mesh.name
      );
      const base = i * 4;
      skinIndices[base] = idxTuple[0];
      skinIndices[base + 1] = idxTuple[1];
      skinIndices[base + 2] = idxTuple[2];
      skinIndices[base + 3] = idxTuple[3];
      skinWeights[base] = wgtTuple[0];
      skinWeights[base + 1] = wgtTuple[1];
      skinWeights[base + 2] = wgtTuple[2];
      skinWeights[base + 3] = wgtTuple[3];
    }
  }

  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  const generousSphere = new THREE.Sphere(
    new THREE.Vector3(
      0.35 - bindOffsetInCharSpace.x,
      0.85 - bindOffsetInCharSpace.y,
      -0.05 - bindOffsetInCharSpace.z
    ),
    3.4
  );
  geo.boundingSphere = generousSphere.clone();

  let skinned: THREE.SkinnedMesh;
  if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
    skinned = mesh as THREE.SkinnedMesh;
  } else {
    skinned = new THREE.SkinnedMesh(geo, mesh.material);
    skinned.name = mesh.name;
    skinned.position.copy(mesh.position);
    skinned.quaternion.copy(mesh.quaternion);
    skinned.scale.copy(mesh.scale);
    skinned.userData = { ...mesh.userData };
    skinned.castShadow = mesh.castShadow;
    skinned.receiveShadow = mesh.receiveShadow;

    const parent = mesh.parent;
    if (parent) {
      const idx = parent.children.indexOf(mesh);
      parent.remove(mesh);
      parent.add(skinned);
      if (idx >= 0 && idx < parent.children.length - 1) {
        parent.children.splice(idx, 0, parent.children.pop()!);
      }
    }
  }

  skinned.frustumCulled = false;
  skinned.boundingSphere = generousSphere;
  skinned.bindMode = THREE.AttachedBindMode;
  const bindMatrix = new THREE.Matrix4().makeTranslation(
    bindOffsetInCharSpace.x,
    bindOffsetInCharSpace.y,
    bindOffsetInCharSpace.z
  );
  skinned.bind(skeleton, bindMatrix);
  return skinned;
}

/**
 * Clamps desired wrist position against the live posed collision envelope:
 * head, neck, chest, waist, pelvis, and live-posed thigh capsules (standing or seated!).
 */
function clampWristTargetAgainstCollision(
  target: THREE.Vector3,
  shoulderPivot: THREE.Vector3,
  maxReach: number,
  minReach: number,
  collision: BodyCollisionSpec,
  side: ArmSide,
  headDeltaMat: THREE.Matrix4,
  headDeltaInv: THREE.Matrix4,
  chestDeltaMat: THREE.Matrix4,
  chestDeltaInv: THREE.Matrix4,
  spineDeltaMat: THREE.Matrix4,
  spineDeltaInv: THREE.Matrix4,
  hipsDeltaMat: THREE.Matrix4,
  hipsDeltaInv: THREE.Matrix4,
  thighLDeltaMat: THREE.Matrix4,
  thighRDeltaMat: THREE.Matrix4,
  mattressConstraint: MattressConstraint | null = null
): THREE.Vector3 {
  const sign = side === 'left' ? 1 : -1;
  const out = target.clone();
  const diff = new THREE.Vector3();
  const seg = new THREE.Vector3();
  const closest = new THREE.Vector3();
  const localOut = new THREE.Vector3();
  const capA = new THREE.Vector3();
  const capB = new THREE.Vector3();

  for (let iter = 0; iter < 4; iter++) {
    for (let eIdx = 0; eIdx < collision.ellipsoids.length; eIdx++) {
      const el = collision.ellipsoids[eIdx];
      // 0: head -> headDeltaMat; 1,2: neck & chest -> chestDeltaMat; 3: waist -> spineDeltaMat; 4: pelvis -> hipsDeltaMat
      const dMat =
        eIdx === 0
          ? headDeltaMat
          : eIdx <= 2
            ? chestDeltaMat
            : eIdx === 3
              ? spineDeltaMat
              : hipsDeltaMat;
      const dInv =
        eIdx === 0
          ? headDeltaInv
          : eIdx <= 2
            ? chestDeltaInv
            : eIdx === 3
              ? spineDeltaInv
              : hipsDeltaInv;

      localOut.copy(out).applyMatrix4(dInv);

      const dx = (localOut.x - el.cx) / el.rx;
      const dy = (localOut.y - el.cy) / el.ry;
      const dz = (localOut.z - el.cz) / el.rz;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < 1.0) {
        if (dSq < 1e-6) {
          localOut.x += sign * el.rx;
          localOut.z += el.rz * 0.5;
        } else {
          const invD = 1.0 / Math.sqrt(dSq);
          localOut.x = el.cx + dx * invD * el.rx;
          localOut.y = el.cy + dy * invD * el.ry;
          localOut.z = el.cz + dz * invD * el.rz;
        }
        out.copy(localOut).applyMatrix4(dMat);
      }
    }

    for (let cIdx = 0; cIdx < collision.thighCapsules.length; cIdx++) {
      const cap = collision.thighCapsules[cIdx];
      const thMat = cIdx === 0 ? thighLDeltaMat : thighRDeltaMat;
      capA.copy(cap.a).applyMatrix4(thMat);
      capB.copy(cap.b).applyMatrix4(thMat);

      seg.subVectors(capB, capA);
      const segLenSq = Math.max(1e-8, seg.lengthSq());
      const t = clamp(diff.subVectors(out, capA).dot(seg) / segLenSq, 0, 1);
      closest.copy(capA).addScaledVector(seg, t);
      diff.subVectors(out, closest);
      const dist = diff.length();
      if (dist < cap.minRadius) {
        if (dist < 1e-5) out.x += sign * cap.minRadius;
        else out.copy(closest).addScaledVector(diff.divideScalar(dist), cap.minRadius);
      }
    }

    // Back-cross guard evaluated in chest bind-pose space (works at any pelvis orientation)
    localOut.copy(out).applyMatrix4(chestDeltaInv);
    const chestBackShoulderX = sign * 0.16;
    if (
      localOut.z < -0.25 &&
      localOut.x * sign < Math.abs(chestBackShoulderX) * collision.backCrossGuardRatio
    ) {
      localOut.x =
        sign * Math.max(Math.abs(localOut.x), Math.abs(chestBackShoulderX) * collision.backCrossGuardRatio);
      out.copy(localOut).applyMatrix4(chestDeltaMat);
    }

    if (
      mattressConstraint &&
      out.x >= mattressConstraint.minX - 0.05 &&
      out.x <= mattressConstraint.maxX + 0.05 &&
      out.z >= mattressConstraint.minZ - 0.05 &&
      out.z <= mattressConstraint.maxZ + 0.05
    ) {
      const minWristBedY = mattressConstraint.topY + 0.025;
      if (out.y < minWristBedY) {
        out.y = minWristBedY;
      }
      if (
        (mattressConstraint.exclusionCapsuleA &&
          mattressConstraint.exclusionCapsuleB &&
          mattressConstraint.exclusionRadius) ||
        (mattressConstraint.exclusionCenterRoot && mattressConstraint.exclusionRadius)
      ) {
        const rad = mattressConstraint.exclusionRadius;
        if (mattressConstraint.exclusionCapsuleA && mattressConstraint.exclusionCapsuleB) {
          capA.copy(mattressConstraint.exclusionCapsuleA);
          capB.copy(mattressConstraint.exclusionCapsuleB);
        } else {
          const exc = mattressConstraint.exclusionCenterRoot!;
          capA.set(exc.x, exc.y, exc.z - 0.55);
          capB.set(exc.x, exc.y, exc.z + 0.25);
        }
        seg.subVectors(capB, capA);
        const segLenSq = Math.max(1e-8, seg.lengthSq());
        const t = clamp(diff.subVectors(out, capA).dot(seg) / segLenSq, 0, 1);
        closest.copy(capA).addScaledVector(seg, t);
        diff.subVectors(out, closest);
        const eDist = diff.length();
        if (eDist < rad) {
          if (eDist < 1e-5) {
            out.x += sign * rad;
          } else {
            out.copy(closest).addScaledVector(diff.divideScalar(eDist), rad);
          }
          if (out.y < minWristBedY) out.y = minWristBedY;
        }
      }
    } else if (out.y < collision.minHeightY) {
      out.y = collision.minHeightY;
    }

    diff.subVectors(out, shoulderPivot);
    const len = diff.length();
    if (len < 1e-5) {
      out.copy(shoulderPivot).add(new THREE.Vector3(sign * 0.06, -minReach, 0.04));
    } else if (len > maxReach) {
      out.copy(shoulderPivot).addScaledVector(diff, maxReach / len);
    } else if (len < minReach) {
      out.copy(shoulderPivot).addScaledVector(diff, minReach / len);
    }
  }

  return out;
}

function getWorldPosInCharRoot(
  obj: THREE.Object3D,
  invCharRootMatrix: THREE.Matrix4
): THREE.Vector3 {
  return new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld).applyMatrix4(invCharRootMatrix);
}

function evaluateTorsoAngles(
  lookAt: LookAtTarget | null,
  spec: UpperBodySpec
): { yaw: number; pitch: number } {
  if (!lookAt) return { yaw: 0, pitch: 0 };
  const vx = -lookAt.x;
  const vy = lookAt.y;
  const vz = lookAt.z;
  const len = Math.hypot(vx, vy, vz);
  if (len <= 1e-6) return { yaw: 0, pitch: 0 };

  const dx = vx / len;
  const dy = vy / len;
  const dz = vz / len;

  const rawYaw = Math.atan2(dx, dz);
  const horiz = Math.hypot(dx, dz);
  const rawPitch = -Math.atan2(dy, Math.max(0.05, horiz));

  return {
    yaw: clamp(rawYaw, -spec.maxTorsoYawRad, spec.maxTorsoYawRad),
    pitch: clamp(rawPitch, spec.minTorsoPitchRad, spec.maxTorsoPitchRad),
  };
}

function evaluateHeadAngles(
  lookAt: LookAtTarget | null,
  torsoYaw: number,
  torsoPitch: number,
  spec: UpperBodySpec
): { relYaw: number; relPitch: number } {
  if (!lookAt) return { relYaw: 0, relPitch: 0 };
  const vx = -lookAt.x;
  const vy = lookAt.y;
  const vz = lookAt.z;
  const len = Math.hypot(vx, vy, vz);
  if (len <= 1e-6) return { relYaw: 0, relPitch: 0 };

  const dx = vx / len;
  const dy = vy / len;
  const dz = vz / len;

  const rawTotalYaw = clamp(
    Math.atan2(dx, dz),
    -spec.maxHeadTotalYawRad,
    spec.maxHeadTotalYawRad
  );
  const horiz = Math.hypot(dx, dz);
  const rawTotalPitch = -Math.atan2(dy, Math.max(0.05, horiz));

  const relYaw = clamp(
    rawTotalYaw - torsoYaw,
    -spec.maxHeadRelYawRad,
    spec.maxHeadRelYawRad
  );
  const relPitch = clamp(
    rawTotalPitch - torsoPitch,
    spec.minHeadPitchRad,
    spec.maxHeadPitchRad
  );

  return { relYaw, relPitch };
}

/**
 * Computes posed chest rotation and position in characterRoot space starting from
 * the live pelvis (Hips position + pelvic pitch) -> Spine -> Chest.
 */
function computeChestTransformForPose(
  lowerPose: LowerBodyPose,
  torsoYaw: number,
  torsoPitch: number,
  upperSpec: UpperBodySpec,
  lowerSpec: LowerBodySpec,
  torsoRoll = 0
): { chestWorldQuat: THREE.Quaternion; chestPosedPos: THREE.Vector3 } {
  const hipsQuat = lowerPose.pelvisQuat
    ? lowerPose.pelvisQuat.clone()
    : new THREE.Quaternion().setFromEuler(
        new THREE.Euler(lowerPose.pelvisPitch, 0, 0, 'YXZ')
      );
  const spineLocalQuat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(torsoPitch * 0.42, torsoYaw * 0.42, torsoRoll * 0.42, 'YXZ')
  );
  const chestLocalQuat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(torsoPitch * 0.58, torsoYaw * 0.58, torsoRoll * 0.58, 'YXZ')
  );

  const spineWorldQuat = hipsQuat.clone().multiply(spineLocalQuat);
  const chestWorldQuat = spineWorldQuat.clone().multiply(chestLocalQuat);

  const spinePos = lowerPose.pelvisPos
    .clone()
    .add(upperSpec.spineRest.clone().sub(lowerSpec.hipsRest).applyQuaternion(hipsQuat));
  const chestPosedPos = spinePos
    .clone()
    .add(upperSpec.chestRest.clone().sub(upperSpec.spineRest).applyQuaternion(spineWorldQuat));

  return { chestWorldQuat, chestPosedPos };
}

/**
 * Builds an orthonormal bone basis (Y = -segDir pointing toward parent, X = lateralLeft, Z = X cross Y)
 * so leg segments bend cleanly in the sagittal plane with zero spurious axial twist.
 */
function computeSegmentBasisQuat(
  segDir: THREE.Vector3,
  lateralLeftHint: THREE.Vector3
): THREE.Quaternion {
  const yAxis = segDir.clone().negate().normalize();
  const zAxis = new THREE.Vector3().crossVectors(lateralLeftHint, yAxis);
  if (zAxis.lengthSq() < 1e-8) {
    zAxis.set(0, 0, 1);
  } else {
    zAxis.normalize();
  }
  const xAxis = new THREE.Vector3().crossVectors(yAxis, zAxis).normalize();
  const mat = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  return new THREE.Quaternion().setFromRotationMatrix(mat);
}

/**
 * Builds the full 20-bone character rig (Root -> Hips -> Spine/Chest/Neck/Head/Arms + Thigh/Calf/Foot)
 * strictly from `profile`, supporting standing, sitting on a test stool, upper-body turn,
 * hand-holding IK, and explicit missing-bone capability reporting.
 */
export function buildArmRigFromProfile(
  characterRoot: THREE.Group,
  profile: ModelProfileConfig
): CharacterArmRig {
  const savedRotY = characterRoot.rotation.y;
  characterRoot.rotation.y = 0;
  characterRoot.updateMatrixWorld(true);
  const invRootMat = new THREE.Matrix4().copy(characterRoot.matrixWorld).invert();

  const nativeSkinnedMeshes: THREE.SkinnedMesh[] = [];
  characterRoot.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      nativeSkinnedMeshes.push(obj as THREE.SkinnedMesh);
    }
  });

  const supportedHands: ArmSide[] = [];
  const unavailableHands: Array<{ side: ArmSide; reason: string }> = [];
  const chains: Partial<Record<ArmSide, ArmChainRig>> = {};
  const legChains: Partial<Record<ArmSide, LegChainRig>> = {};

  const hipsSlot = UPPER_BODY_SLOTS.HIPS;
  let nextArmSlot = 6;
  const bones: THREE.Bone[] = [];
  const boneToUniformSlot = new Map<number, number>();

  let rootBone: THREE.Bone;
  let hipsBone: THREE.Bone | null = null;
  let spineBone: THREE.Bone | null = null;
  let chestBone: THREE.Bone | null = null;
  let neckBone: THREE.Bone | null = null;
  let headBone: THREE.Bone | null = null;
  let hasPelvis = false;
  let hasTorso = false;
  let hasHead = false;
  let hasLegs = false;
  const missingUpperBones: string[] = [];
  const missingLowerBones: string[] = [];
  let skeleton: THREE.Skeleton;

  const lbSpec = profile.lowerBody;
  const ubSpec = profile.upperBody;

  if (profile.skinningStrategy === 'glb_native' && nativeSkinnedMeshes.length > 0) {
    for (const sm of nativeSkinnedMeshes) {
      sm.frustumCulled = false;
      if (!sm.boundingSphere) sm.computeBoundingSphere();
      if (sm.boundingSphere) {
        sm.boundingSphere.center.set(0.35, 0.85, -0.05);
        sm.boundingSphere.radius = Math.max(sm.boundingSphere.radius, 3.4);
      }
    }
    const primarySkinned = nativeSkinnedMeshes[0];
    skeleton = primarySkinned.skeleton;
    const skelBones = skeleton.bones;
    const boneByName = new Map<string, { bone: THREE.Bone; index: number }>();
    skelBones.forEach((b, idx) => {
      if (b.name) boneByName.set(b.name, { bone: b, index: idx });
    });

    rootBone =
      boneByName.get(profile.boneMap.root)?.bone ??
      (skelBones[0] || new THREE.Bone());

    for (let i = 0; i < skelBones.length; i++) {
      boneToUniformSlot.set(i, UPPER_BODY_SLOTS.ROOT);
    }
    bones.push(...skelBones);

    const hpEntry = profile.boneMap.hips ? boneByName.get(profile.boneMap.hips) : undefined;
    if (hpEntry) {
      hasPelvis = true;
      hipsBone = hpEntry.bone;
      boneToUniformSlot.set(hpEntry.index, UPPER_BODY_SLOTS.HIPS);
    } else {
      missingLowerBones.push(profile.boneMap.hips ?? 'Hips');
    }

    const spEntry = profile.boneMap.spine ? boneByName.get(profile.boneMap.spine) : undefined;
    const chEntry = profile.boneMap.chest ? boneByName.get(profile.boneMap.chest) : undefined;
    if (spEntry && chEntry) {
      hasTorso = true;
      spineBone = spEntry.bone;
      chestBone = chEntry.bone;
      boneToUniformSlot.set(spEntry.index, UPPER_BODY_SLOTS.SPINE);
      boneToUniformSlot.set(chEntry.index, UPPER_BODY_SLOTS.CHEST);
    } else {
      if (!spEntry) missingUpperBones.push(profile.boneMap.spine ?? 'Spine');
      if (!chEntry) missingUpperBones.push(profile.boneMap.chest ?? 'Chest');
    }

    const nkEntry = profile.boneMap.neck ? boneByName.get(profile.boneMap.neck) : undefined;
    const hdEntry = profile.boneMap.head ? boneByName.get(profile.boneMap.head) : undefined;
    if (nkEntry && hdEntry) {
      hasHead = true;
      neckBone = nkEntry.bone;
      headBone = hdEntry.bone;
      boneToUniformSlot.set(nkEntry.index, UPPER_BODY_SLOTS.NECK);
      boneToUniformSlot.set(hdEntry.index, UPPER_BODY_SLOTS.HEAD);
    } else {
      if (!nkEntry) missingUpperBones.push(profile.boneMap.neck ?? 'Neck');
      if (!hdEntry) missingUpperBones.push(profile.boneMap.head ?? 'Head');
    }

    for (const side of ['left', 'right'] as const) {
      const sign: 1 | -1 = side === 'left' ? 1 : -1;
      const bMap = profile.boneMap.arms[side];
      const metrics = profile.armSpecs[side];
      if (!bMap || !metrics) {
        unavailableHands.push({ side, reason: 'disabled_in_profile' });
        continue;
      }
      const upEntry = boneByName.get(bMap.upperArm);
      const foEntry = boneByName.get(bMap.forearm);
      const haEntry = boneByName.get(bMap.hand);
      if (!upEntry || !foEntry || !haEntry) {
        unavailableHands.push({ side, reason: 'missing_usable_bones_in_glb' });
        continue;
      }
      const shEntry = bMap.shoulder ? boneByName.get(bMap.shoulder) : undefined;
      const shSlot = shEntry ? nextArmSlot++ : hasTorso ? UPPER_BODY_SLOTS.CHEST : hipsSlot;
      const upSlot = nextArmSlot++;
      const foSlot = nextArmSlot++;
      const haSlot = nextArmSlot++;
      if (shEntry) boneToUniformSlot.set(shEntry.index, shSlot);
      boneToUniformSlot.set(upEntry.index, upSlot);
      boneToUniformSlot.set(foEntry.index, foSlot);
      boneToUniformSlot.set(haEntry.index, haSlot);

      const shoulderPos = getWorldPosInCharRoot(upEntry.bone, invRootMat);
      const elbowPos = getWorldPosInCharRoot(foEntry.bone, invRootMat);
      const wristPos = getWorldPosInCharRoot(haEntry.bone, invRootMat);
      const clavPos = shEntry
        ? getWorldPosInCharRoot(shEntry.bone, invRootMat)
        : shoulderPos.clone().add(new THREE.Vector3(-sign * 0.08, 0.02, 0));
      const upperVec = elbowPos.clone().sub(shoulderPos);
      const foreVec = wristPos.clone().sub(elbowPos);
      const tipDir = (bMap.handTipOffsetLocal ?? new THREE.Vector3(0, -1, 0.08)).clone().normalize();
      chains[side] = {
        side,
        sign,
        slots: { shoulder: shSlot, upperArm: upSlot, forearm: foSlot, hand: haSlot },
        metrics,
        claviclePivot: clavPos,
        shoulderRest: shoulderPos,
        elbowRest: elbowPos,
        wristRest: wristPos,
        handCenterRest: wristPos.clone().addScaledVector(tipDir, 0.068),
        handTipDirRest: tipDir,
        upperLength: metrics.upperArmLength ?? upperVec.length(),
        foreLength: metrics.forearmLength ?? foreVec.length(),
        totalLength: metrics.totalArmLength ?? upperVec.length() + foreVec.length(),
        upperRestDir: upperVec.clone().normalize(),
        foreRestDir: foreVec.clone().normalize(),
        clavicleRestDir: shoulderPos.clone().sub(clavPos).normalize(),
        shoulderBone: shEntry?.bone ?? upEntry.bone,
        upperArmBone: upEntry.bone,
        forearmBone: foEntry.bone,
        handBone: haEntry.bone,
        currentWristTarget: wristPos.clone(),
      };
      supportedHands.push(side);
    }

    for (const side of ['left', 'right'] as const) {
      const sign: 1 | -1 = side === 'left' ? 1 : -1;
      const lMap = profile.boneMap.legs[side];
      if (!lMap) {
        missingLowerBones.push(side === 'left' ? 'LeftLeg' : 'RightLeg');
        continue;
      }
      const thEntry = boneByName.get(lMap.thigh);
      const caEntry = boneByName.get(lMap.calf);
      const ftEntry = boneByName.get(lMap.foot);
      if (!thEntry || !caEntry || !ftEntry) {
        if (!thEntry) missingLowerBones.push(lMap.thigh);
        if (!caEntry) missingLowerBones.push(lMap.calf);
        if (!ftEntry) missingLowerBones.push(lMap.foot);
        continue;
      }
      const slots =
        side === 'left'
          ? { thigh: LEG_SLOTS.THIGH_L, calf: LEG_SLOTS.CALF_L, foot: LEG_SLOTS.FOOT_L }
          : { thigh: LEG_SLOTS.THIGH_R, calf: LEG_SLOTS.CALF_R, foot: LEG_SLOTS.FOOT_R };
      boneToUniformSlot.set(thEntry.index, slots.thigh);
      boneToUniformSlot.set(caEntry.index, slots.calf);
      boneToUniformSlot.set(ftEntry.index, slots.foot);

      const thighRest = getWorldPosInCharRoot(thEntry.bone, invRootMat);
      const kneeRest = getWorldPosInCharRoot(caEntry.bone, invRootMat);
      const ankleRest = getWorldPosInCharRoot(ftEntry.bone, invRootMat);
      const thighVec = kneeRest.clone().sub(thighRest);
      const calfVec = ankleRest.clone().sub(kneeRest);
      const thighRestDir = thighVec.clone().normalize();
      const calfRestDir = calfVec.clone().normalize();
      const lateralRest = new THREE.Vector3(1, 0, 0);
      legChains[side] = {
        side,
        sign,
        slots,
        thighRest,
        kneeRest,
        ankleRest,
        footRest: new THREE.Vector3(ankleRest.x, 0, ankleRest.z),
        soleOffsetY: ankleRest.y,
        thighLength: thighVec.length(),
        calfLength: calfVec.length(),
        totalLength: thighVec.length() + calfVec.length(),
        thighRestDir,
        calfRestDir,
        thighRestBasisInv: computeSegmentBasisQuat(thighRestDir, lateralRest).invert(),
        calfRestBasisInv: computeSegmentBasisQuat(calfRestDir, lateralRest).invert(),
        thighBone: thEntry.bone,
        calfBone: caEntry.bone,
        footBone: ftEntry.bone,
      };
    }
    hasLegs = hasPelvis && Boolean(legChains.left && legChains.right);
  } else {
    // ── Placeholder SDF / Non-Skinned GLB Adapter Mode ──
    const glbHips = profile.boneMap.hips
      ? characterRoot.getObjectByName(profile.boneMap.hips)
      : null;
    const glbSpine = profile.boneMap.spine
      ? characterRoot.getObjectByName(profile.boneMap.spine)
      : null;
    const glbChest = profile.boneMap.chest
      ? characterRoot.getObjectByName(profile.boneMap.chest)
      : null;
    const glbNeck = profile.boneMap.neck
      ? characterRoot.getObjectByName(profile.boneMap.neck)
      : null;
    const glbHead = profile.boneMap.head
      ? characterRoot.getObjectByName(profile.boneMap.head)
      : null;

    hasPelvis = Boolean(glbHips);
    hasTorso = Boolean(glbSpine && glbChest);
    hasHead = Boolean(glbNeck && glbHead);

    if (!glbHips) missingLowerBones.push(profile.boneMap.hips ?? 'Hips');
    if (!glbSpine) missingUpperBones.push(profile.boneMap.spine ?? 'Spine');
    if (!glbChest) missingUpperBones.push(profile.boneMap.chest ?? 'Chest');
    if (!glbNeck) missingUpperBones.push(profile.boneMap.neck ?? 'Neck');
    if (!glbHead) missingUpperBones.push(profile.boneMap.head ?? 'Head');

    rootBone = new THREE.Bone();
    rootBone.name = `${profile.boneMap.root}_Skel`;
    rootBone.position.set(0, 0, 0);
    bones[UPPER_BODY_SLOTS.ROOT] = rootBone;
    boneToUniformSlot.set(UPPER_BODY_SLOTS.ROOT, UPPER_BODY_SLOTS.ROOT);

    const hipsPos = glbHips ? getWorldPosInCharRoot(glbHips, invRootMat) : lbSpec.hipsRest;
    const spinePos = glbSpine ? getWorldPosInCharRoot(glbSpine, invRootMat) : ubSpec.spineRest;
    const chestPos = glbChest ? getWorldPosInCharRoot(glbChest, invRootMat) : ubSpec.chestRest;
    const neckPos = glbNeck ? getWorldPosInCharRoot(glbNeck, invRootMat) : ubSpec.neckRest;
    const headPos = glbHead ? getWorldPosInCharRoot(glbHead, invRootMat) : ubSpec.headRest;

    hipsBone = new THREE.Bone();
    hipsBone.name = profile.boneMap.hips ?? 'Hips';
    hipsBone.position.copy(hipsPos);
    rootBone.add(hipsBone);
    bones[UPPER_BODY_SLOTS.HIPS] = hipsBone;
    boneToUniformSlot.set(UPPER_BODY_SLOTS.HIPS, UPPER_BODY_SLOTS.HIPS);

    spineBone = new THREE.Bone();
    spineBone.name = profile.boneMap.spine ?? 'Spine';
    spineBone.position.copy(spinePos).sub(hipsPos);
    hipsBone.add(spineBone);
    bones[UPPER_BODY_SLOTS.SPINE] = spineBone;
    boneToUniformSlot.set(UPPER_BODY_SLOTS.SPINE, UPPER_BODY_SLOTS.SPINE);

    chestBone = new THREE.Bone();
    chestBone.name = profile.boneMap.chest ?? 'Chest';
    chestBone.position.copy(chestPos).sub(spinePos);
    spineBone.add(chestBone);
    bones[UPPER_BODY_SLOTS.CHEST] = chestBone;
    boneToUniformSlot.set(UPPER_BODY_SLOTS.CHEST, UPPER_BODY_SLOTS.CHEST);

    neckBone = new THREE.Bone();
    neckBone.name = profile.boneMap.neck ?? 'Neck';
    neckBone.position.copy(neckPos).sub(chestPos);
    chestBone.add(neckBone);
    bones[UPPER_BODY_SLOTS.NECK] = neckBone;
    boneToUniformSlot.set(UPPER_BODY_SLOTS.NECK, UPPER_BODY_SLOTS.NECK);

    headBone = new THREE.Bone();
    headBone.name = profile.boneMap.head ?? 'Head';
    headBone.position.copy(headPos).sub(neckPos);
    neckBone.add(headBone);
    bones[UPPER_BODY_SLOTS.HEAD] = headBone;
    boneToUniformSlot.set(UPPER_BODY_SLOTS.HEAD, UPPER_BODY_SLOTS.HEAD);

    const armParentBone = hasTorso ? chestBone : hipsBone;
    const armParentWorldPos = hasTorso ? chestPos : hipsPos;

    for (const side of ['left', 'right'] as const) {
      const sign: 1 | -1 = side === 'left' ? 1 : -1;
      const bMap = profile.boneMap.arms[side];
      const metrics = profile.armSpecs[side];

      if (!bMap || !metrics) {
        unavailableHands.push({ side, reason: 'disabled_in_profile' });
        continue;
      }

      const glbUpper = characterRoot.getObjectByName(bMap.upperArm);
      const glbFore = characterRoot.getObjectByName(bMap.forearm);
      const glbHand = characterRoot.getObjectByName(bMap.hand);
      if (!glbUpper || !glbFore || !glbHand) {
        unavailableHands.push({ side, reason: 'missing_usable_bones_in_glb' });
        continue;
      }

      const glbShoulder = bMap.shoulder ? characterRoot.getObjectByName(bMap.shoulder) : null;
      const shoulderRest = (metrics.shoulderRest ?? getWorldPosInCharRoot(glbUpper, invRootMat)).clone();
      const elbowRest = (metrics.elbowRest ?? getWorldPosInCharRoot(glbFore, invRootMat)).clone();
      const wristRest = (metrics.wristRest ?? getWorldPosInCharRoot(glbHand, invRootMat)).clone();
      const claviclePivot = (
        metrics.claviclePivot ??
        (glbShoulder
          ? getWorldPosInCharRoot(glbShoulder, invRootMat)
          : new THREE.Vector3(sign * 0.045, shoulderRest.y + 0.026, shoulderRest.z))
      ).clone();
      const handCenterRest = (
        metrics.handCenterRest ??
        wristRest.clone().add(new THREE.Vector3(sign * 0.002, -0.072, 0.007))
      ).clone();

      const shoulderBone = new THREE.Bone();
      shoulderBone.name = bMap.shoulder ?? `${bMap.upperArm}_Clav`;
      shoulderBone.position.copy(claviclePivot).sub(armParentWorldPos);
      armParentBone.add(shoulderBone);

      const upperArmBone = new THREE.Bone();
      upperArmBone.name = bMap.upperArm;
      upperArmBone.position.copy(shoulderRest).sub(claviclePivot);
      shoulderBone.add(upperArmBone);

      const forearmBone = new THREE.Bone();
      forearmBone.name = bMap.forearm;
      forearmBone.position.copy(elbowRest).sub(shoulderRest);
      upperArmBone.add(forearmBone);

      const handBone = new THREE.Bone();
      handBone.name = bMap.hand;
      handBone.position.copy(wristRest).sub(elbowRest);
      forearmBone.add(handBone);

      const shSlot = nextArmSlot++;
      const upSlot = nextArmSlot++;
      const foSlot = nextArmSlot++;
      const haSlot = nextArmSlot++;

      bones[shSlot] = shoulderBone;
      bones[upSlot] = upperArmBone;
      bones[foSlot] = forearmBone;
      bones[haSlot] = handBone;

      boneToUniformSlot.set(shSlot, shSlot);
      boneToUniformSlot.set(upSlot, upSlot);
      boneToUniformSlot.set(foSlot, foSlot);
      boneToUniformSlot.set(haSlot, haSlot);

      const upperVec = elbowRest.clone().sub(shoulderRest);
      const foreVec = wristRest.clone().sub(elbowRest);
      const clavVec = shoulderRest.clone().sub(claviclePivot);
      const tipDir = (bMap.handTipOffsetLocal ?? new THREE.Vector3(0, -1, 0.08)).clone().normalize();

      chains[side] = {
        side,
        sign,
        slots: { shoulder: shSlot, upperArm: upSlot, forearm: foSlot, hand: haSlot },
        metrics,
        claviclePivot,
        shoulderRest,
        elbowRest,
        wristRest,
        handCenterRest,
        handTipDirRest: tipDir,
        upperLength: metrics.upperArmLength ?? upperVec.length(),
        foreLength: metrics.forearmLength ?? foreVec.length(),
        totalLength: metrics.totalArmLength ?? upperVec.length() + foreVec.length(),
        upperRestDir: upperVec.clone().normalize(),
        foreRestDir: foreVec.clone().normalize(),
        clavicleRestDir:
          clavVec.lengthSq() > 1e-8 ? clavVec.clone().normalize() : new THREE.Vector3(sign, 0, 0),
        shoulderBone,
        upperArmBone,
        forearmBone,
        handBone,
        currentWristTarget: wristRest.clone(),
      };
      supportedHands.push(side);
    }

    // Build Left & Right Leg chains parented under hipsBone
    for (const side of ['left', 'right'] as const) {
      const sign: 1 | -1 = side === 'left' ? 1 : -1;
      const lMap = profile.boneMap.legs[side];
      if (!lMap) {
        missingLowerBones.push(side === 'left' ? 'LeftLeg' : 'RightLeg');
        continue;
      }
      const glbThigh = characterRoot.getObjectByName(lMap.thigh);
      const glbCalf = characterRoot.getObjectByName(lMap.calf);
      const glbFoot = characterRoot.getObjectByName(lMap.foot);
      if (!glbThigh || !glbCalf || !glbFoot) {
        if (!glbThigh) missingLowerBones.push(lMap.thigh);
        if (!glbCalf) missingLowerBones.push(lMap.calf);
        if (!glbFoot) missingLowerBones.push(lMap.foot);
        continue;
      }

      const thighRest = getWorldPosInCharRoot(glbThigh, invRootMat);
      const kneeRest = getWorldPosInCharRoot(glbCalf, invRootMat);
      const ankleRest = getWorldPosInCharRoot(glbFoot, invRootMat);

      const thighBone = new THREE.Bone();
      thighBone.name = lMap.thigh;
      thighBone.position.copy(thighRest).sub(hipsPos);
      hipsBone.add(thighBone);

      const calfBone = new THREE.Bone();
      calfBone.name = lMap.calf;
      calfBone.position.copy(kneeRest).sub(thighRest);
      thighBone.add(calfBone);

      const footBone = new THREE.Bone();
      footBone.name = lMap.foot;
      footBone.position.copy(ankleRest).sub(kneeRest);
      calfBone.add(footBone);

      const slots =
        side === 'left'
          ? { thigh: LEG_SLOTS.THIGH_L, calf: LEG_SLOTS.CALF_L, foot: LEG_SLOTS.FOOT_L }
          : { thigh: LEG_SLOTS.THIGH_R, calf: LEG_SLOTS.CALF_R, foot: LEG_SLOTS.FOOT_R };

      bones[slots.thigh] = thighBone;
      bones[slots.calf] = calfBone;
      bones[slots.foot] = footBone;

      boneToUniformSlot.set(slots.thigh, slots.thigh);
      boneToUniformSlot.set(slots.calf, slots.calf);
      boneToUniformSlot.set(slots.foot, slots.foot);

      const thighVec = kneeRest.clone().sub(thighRest);
      const calfVec = ankleRest.clone().sub(kneeRest);
      const thighRestDir = thighVec.clone().normalize();
      const calfRestDir = calfVec.clone().normalize();
      const lateralRest = new THREE.Vector3(1, 0, 0);

      legChains[side] = {
        side,
        sign,
        slots,
        thighRest,
        kneeRest,
        ankleRest,
        footRest: new THREE.Vector3(ankleRest.x, 0, ankleRest.z),
        soleOffsetY: ankleRest.y,
        thighLength: thighVec.length(),
        calfLength: calfVec.length(),
        totalLength: thighVec.length() + calfVec.length(),
        thighRestDir,
        calfRestDir,
        thighRestBasisInv: computeSegmentBasisQuat(thighRestDir, lateralRest).invert(),
        calfRestBasisInv: computeSegmentBasisQuat(calfRestDir, lateralRest).invert(),
        thighBone,
        calfBone,
        footBone,
      };
    }

    hasLegs = hasPelvis && Boolean(legChains.left && legChains.right);

    characterRoot.add(rootBone);
    characterRoot.updateMatrixWorld(true);

    skeleton = new THREE.Skeleton(bones);
    skeleton.calculateInverses();

    const baseMeshes: THREE.Mesh[] = [];
    characterRoot.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj.name !== 'DotMatrixOverlay') {
        baseMeshes.push(obj as THREE.Mesh);
      }
    });
    for (const m of baseMeshes) {
      attachSkinAttributesAndUpgradeMesh(
        m,
        profile,
        chains,
        legChains,
        skeleton,
        hipsSlot,
        hasTorso,
        hasHead,
        hasLegs
      );
    }
  }

  characterRoot.rotation.y = savedRotY;
  characterRoot.updateMatrixWorld(true);

  const upperBodyCapability: UpperBodyCapability = {
    hasTorso,
    hasHead,
    missingReason:
      missingUpperBones.length > 0
        ? `当前模型缺少上身骨骼：${missingUpperBones.join(' / ')}`
        : undefined,
  };

  const lowerBodyCapability: LowerBodyCapability = {
    hasPelvis,
    hasLegs,
    missingReason:
      missingLowerBones.length > 0
        ? `当前模型缺少下肢骨骼：${missingLowerBones.join(' / ')}`
        : undefined,
    restPelvis: lbSpec.hipsRest.clone(),
    restLeftFoot: lbSpec.leftFootRest.clone(),
    restRightFoot: lbSpec.rightFootRest.clone(),
  };

  // Cached live transforms in characterRoot local space
  const liveHipsDeltaMat = new THREE.Matrix4();
  const liveHipsDeltaInv = new THREE.Matrix4();
  const liveSpineDeltaMat = new THREE.Matrix4();
  const liveSpineDeltaInv = new THREE.Matrix4();
  const liveChestDeltaMat = new THREE.Matrix4();
  const liveChestDeltaInv = new THREE.Matrix4();
  const liveHeadDeltaMat = new THREE.Matrix4();
  const liveHeadDeltaInv = new THREE.Matrix4();
  const liveThighLDeltaMat = new THREE.Matrix4();
  const liveThighRDeltaMat = new THREE.Matrix4();
  const liveChestRotQuat = new THREE.Quaternion();
  const liveChestRotInv = new THREE.Quaternion();
  const liveRootInv = new THREE.Matrix4();
  const tmpWorldMat = new THREE.Matrix4();
  const tmpDummyInv = new THREE.Matrix4();

  const refreshBodyMatrices = () => {
    characterRoot.updateMatrixWorld(true);
    skeleton.update();
    liveRootInv.copy(characterRoot.matrixWorld).invert();

    const getSlotIdx = (slotTarget: number): number => {
      for (const [skelIdx, slot] of boneToUniformSlot.entries()) {
        if (slot === slotTarget) return skelIdx;
      }
      return -1;
    };

    const readDelta = (slotTarget: number, outMat: THREE.Matrix4, outInv: THREE.Matrix4) => {
      const skelIdx = getSlotIdx(slotTarget);
      if (skelIdx >= 0 && skeleton.bones[skelIdx] && skeleton.boneInverses[skelIdx]) {
        tmpWorldMat.multiplyMatrices(
          skeleton.bones[skelIdx].matrixWorld,
          skeleton.boneInverses[skelIdx]
        );
        outMat.multiplyMatrices(liveRootInv, tmpWorldMat);
        outInv.copy(outMat).invert();
      } else {
        outMat.identity();
        outInv.identity();
      }
    };

    readDelta(UPPER_BODY_SLOTS.HIPS, liveHipsDeltaMat, liveHipsDeltaInv);
    readDelta(UPPER_BODY_SLOTS.SPINE, liveSpineDeltaMat, liveSpineDeltaInv);
    readDelta(UPPER_BODY_SLOTS.CHEST, liveChestDeltaMat, liveChestDeltaInv);
    readDelta(UPPER_BODY_SLOTS.HEAD, liveHeadDeltaMat, liveHeadDeltaInv);
    readDelta(LEG_SLOTS.THIGH_L, liveThighLDeltaMat, tmpDummyInv);
    readDelta(LEG_SLOTS.THIGH_R, liveThighRDeltaMat, tmpDummyInv);

    liveChestRotQuat.setFromRotationMatrix(liveChestDeltaMat).normalize();
    liveChestRotInv.copy(liveChestRotQuat).invert();
  };

  refreshBodyMatrices();

  const _hipsEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _spineEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _chestEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _neckEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _headEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  let activeMattressConstraint: MattressConstraint | null = null;
  const setMattressConstraint = (constraint: MattressConstraint | null) => {
    activeMattressConstraint = constraint;
  };

  const evaluateLowerBodyPose = (
    pelvisTarget: PelvisTarget | null | undefined,
    leftFootTarget: FootTarget | null | undefined,
    rightFootTarget: FootTarget | null | undefined,
    currentPose: LowerBodyPose
  ): { ok: true; pose: LowerBodyPose } | { ok: false; reason: string } => {
    if (!hasPelvis || !hasLegs || !legChains.left || !legChains.right) {
      return {
        ok: false,
        reason: lowerBodyCapability.missingReason ?? '当前模型缺少骨盆或下肢骨骼，已保持原姿势',
      };
    }

    const nextPelvis = currentPose.pelvisPos.clone();
    let nextPitch = currentPose.pelvisPitch;
    if (pelvisTarget === null) {
      nextPelvis.copy(lbSpec.hipsRest);
      nextPitch = 0;
    } else if (pelvisTarget !== undefined) {
      // AI char-start coords: +X = character RIGHT (-X in Root), +Y = UP, +Z = FORWARD
      nextPelvis.set(-pelvisTarget.x, pelvisTarget.y, pelvisTarget.z);
      if (pelvisTarget.y < lbSpec.minPelvisY || pelvisTarget.y > lbSpec.maxPelvisY) {
        return { ok: false, reason: '目标坐高超出人体安全范围，已保持原姿势' };
      }
      const horizOff = Math.hypot(
        nextPelvis.x - lbSpec.hipsRest.x,
        nextPelvis.z - lbSpec.hipsRest.z
      );
      if (horizOff > lbSpec.maxPelvisHorizOffset) {
        return { ok: false, reason: '目标骨盆水平位移过远，已保持原姿势' };
      }
      if (pelvisTarget.pitch !== undefined) {
        nextPitch = clamp(pelvisTarget.pitch, THREE.MathUtils.degToRad(-12), THREE.MathUtils.degToRad(20));
      } else {
        const dropRatio = clamp(
          (lbSpec.hipsRest.y - nextPelvis.y) / Math.max(0.1, lbSpec.hipsRest.y - 0.42),
          0,
          1
        );
        // Subtle natural pelvic forward tilt when seated so lower spine stays balanced
        nextPitch = THREE.MathUtils.degToRad(4.5) * dropRatio;
      }
    }

    const resolveFoot = (
      ft: FootTarget | null | undefined,
      cur: THREE.Vector3,
      restFoot: THREE.Vector3
    ): THREE.Vector3 | null => {
      if (ft === null) return restFoot.clone();
      if (ft === undefined) return cur.clone();
      if (ft.y < -0.01 || ft.y > 0.35) return null;
      return new THREE.Vector3(-ft.x, Math.max(0, ft.y), ft.z);
    };

    const nextL = resolveFoot(leftFootTarget, currentPose.leftFootPos, lbSpec.leftFootRest);
    const nextR = resolveFoot(rightFootTarget, currentPose.rightFootPos, lbSpec.rightFootRest);
    if (!nextL || !nextR) {
      return { ok: false, reason: '目标落脚高度无效，已保持原姿势' };
    }

    const isSeatedTarget = nextPelvis.y < lbSpec.hipsRest.y - 0.12;
    if (isSeatedTarget && leftFootTarget === undefined && rightFootTarget === undefined) {
      const midFootX = (nextL.x + nextR.x) * 0.5;
      const midFootZ = (nextL.z + nextR.z) * 0.5;
      const distZ = midFootZ - nextPelvis.z;
      if (Math.abs(midFootX - nextPelvis.x) > 0.065 || distZ > 0.34 || distZ < 0.12) {
        return { ok: false, reason: '当前站位已偏离座位，够不到座位，保持原姿势' };
      }
    }

    // Check anatomical leg reachability from the posed hip socket to each target ankle
    const hipsQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(nextPitch, 0, 0, 'YXZ'));
    for (const [side, footPos] of [
      ['left', nextL] as const,
      ['right', nextR] as const,
    ]) {
      const chain = legChains[side]!;
      const hipWorld = nextPelvis
        .clone()
        .add(chain.thighRest.clone().sub(lbSpec.hipsRest).applyQuaternion(hipsQ));
      const ankleTarget = new THREE.Vector3(footPos.x, footPos.y + chain.soleOffsetY, footPos.z);
      const dist = hipWorld.distanceTo(ankleTarget);
      const minD = chain.totalLength * lbSpec.minKneeFlexRatio;
      const maxD = chain.totalLength * lbSpec.maxLegExtensionRatio;
      if (dist > maxD || dist < minD) {
        return { ok: false, reason: '目标位置超出腿长可自然屈伸范围，已保持原姿势' };
      }
    }

    return {
      ok: true,
      pose: {
        pelvisPos: nextPelvis,
        pelvisPitch: nextPitch,
        pelvisQuat: hipsQ,
        leftFootPos: nextL,
        rightFootPos: nextR,
        leftKneeHint: null,
        rightKneeHint: null,
        postureMode: isSeatedTarget ? 'seated' : 'standing',
      },
    };
  };

  const evaluateStepPose = (
    foot: ArmSide,
    target: StepTarget,
    currentPose: LowerBodyPose
  ): { ok: true; plan: StepPlan } | { ok: false; reason: string } => {
    if (!hasPelvis || !hasLegs || !legChains.left || !legChains.right) {
      return {
        ok: false,
        reason: lowerBodyCapability.missingReason ?? '当前模型缺少骨盆或下肢骨骼，无法迈步',
      };
    }

    if (currentPose.pelvisPos.y < lbSpec.hipsRest.y - 0.12) {
      return { ok: false, reason: '当前正坐着，请先站起来再迈步' };
    }

    const stanceSide: ArmSide = foot === 'left' ? 'right' : 'left';
    const stanceChain = legChains[stanceSide]!;
    const swingChain = legChains[foot]!;
    const stanceFoot =
      (stanceSide === 'left' ? currentPose.leftFootPos : currentPose.rightFootPos).clone();
    const fromSwing =
      (foot === 'left' ? currentPose.leftFootPos : currentPose.rightFootPos).clone();

    const startMidX = (currentPose.leftFootPos.x + currentPose.rightFootPos.x) * 0.5;
    const startMidZ = (currentPose.leftFootPos.z + currentPose.rightFootPos.z) * 0.5;

    // AI coords: +X = character RIGHT (-X in Root), +Z = character FORWARD (+Z in Root)
    const desiredRootX = startMidX - target.x;
    const desiredRootZ = startMidZ + target.z;

    // Reject targets that cross onto or behind the supporting foot
    const minCrossGapX = 0.105;
    if (foot === 'right' && desiredRootX > stanceFoot.x - minCrossGapX) {
      return { ok: false, reason: '目标落点与左脚过近或交叉，未执行迈步' };
    }
    if (foot === 'left' && desiredRootX < stanceFoot.x + minCrossGapX) {
      return { ok: false, reason: '目标落点与右脚过近或交叉，未执行迈步' };
    }

    // Clamp overly far step targets cleanly into natural reachable stance envelope
    const minGapX = 0.12;
    const maxStanceSpread = 0.44;
    let dx = desiredRootX - stanceFoot.x;
    let dz = clamp(desiredRootZ - stanceFoot.z, -0.22, 0.26);
    if (foot === 'right') dx = Math.min(dx, -minGapX);
    else dx = Math.max(dx, minGapX);

    const spread = Math.hypot(dx, dz);
    if (spread > maxStanceSpread) {
      const scale = maxStanceSpread / spread;
      dx *= scale;
      dz *= scale;
      if (Math.abs(dx) < minGapX) {
        dx = foot === 'right' ? -minGapX : minGapX;
        const maxDz = Math.sqrt(Math.max(0, maxStanceSpread * maxStanceSpread - minGapX * minGapX));
        dz = clamp(dz, -maxDz, maxDz);
      }
    }

    const toSwing = new THREE.Vector3(stanceFoot.x + dx, 0, stanceFoot.z + dz);
    const wasClamped = Math.hypot(toSwing.x - desiredRootX, toSwing.z - desiredRootZ) > 0.006;

    if (toSwing.distanceTo(fromSwing) < 0.015) {
      return { ok: false, reason: '目标落点与当前脚位几乎相同，未执行迈步' };
    }

    const restPelvisZBias =
      lbSpec.hipsRest.z - (lbSpec.leftFootRest.z + lbSpec.rightFootRest.z) * 0.5;

    const computeSafeMaxPelvisY = (
      px: number,
      pz: number,
      leftFoot: THREE.Vector3,
      rightFoot: THREE.Vector3
    ): number => {
      let safeY = lbSpec.hipsRest.y;
      for (const [chain, fp] of [
        [legChains.left!, leftFoot],
        [legChains.right!, rightFoot],
      ] as const) {
        const hipOffX = chain.thighRest.x - lbSpec.hipsRest.x;
        const hipOffZ = chain.thighRest.z - lbSpec.hipsRest.z;
        const horiz = Math.hypot(px + hipOffX - fp.x, pz + hipOffZ - fp.z);
        const maxVert = Math.sqrt(Math.max(0.09, (chain.totalLength * 0.986) ** 2 - horiz * horiz));
        const legMaxY = chain.soleOffsetY + maxVert + (lbSpec.hipsRest.y - chain.thighRest.y);
        if (legMaxY < safeY) safeY = legMaxY;
      }
      return safeY;
    };

    const nextLeftFoot = foot === 'left' ? toSwing : stanceFoot;
    const nextRightFoot = foot === 'right' ? toSwing : stanceFoot;

    const toPelvisX = (stanceFoot.x + toSwing.x) * 0.5;
    const toPelvisZ = (stanceFoot.z + toSwing.z) * 0.5 + restPelvisZBias;
    const toPelvisY = clamp(
      Math.min(
        lbSpec.hipsRest.y - 0.006,
        computeSafeMaxPelvisY(toPelvisX, toPelvisZ, nextLeftFoot, nextRightFoot)
      ),
      lbSpec.minPelvisY,
      lbSpec.hipsRest.y
    );
    const toPelvis = new THREE.Vector3(toPelvisX, toPelvisY, toPelvisZ);

    // Phase 1 weight shift over supporting foot
    const shiftX = stanceFoot.x - stanceChain.sign * 0.026;
    const shiftZ = stanceFoot.z + restPelvisZBias + 0.004;
    const stanceHipOffX = stanceChain.thighRest.x - lbSpec.hipsRest.x;
    const stanceHipOffZ = stanceChain.thighRest.z - lbSpec.hipsRest.z;
    const stanceHoriz = Math.hypot(
      shiftX + stanceHipOffX - stanceFoot.x,
      shiftZ + stanceHipOffZ - stanceFoot.z
    );
    const stanceMaxVert = Math.sqrt(
      Math.max(0.09, (stanceChain.totalLength * 0.985) ** 2 - stanceHoriz * stanceHoriz)
    );
    const stanceMaxY =
      stanceChain.soleOffsetY + stanceMaxVert + (lbSpec.hipsRest.y - stanceChain.thighRest.y);
    const shiftY = clamp(
      Math.min(currentPose.pelvisPos.y - 0.012, toPelvisY - 0.008, stanceMaxY),
      lbSpec.minPelvisY,
      lbSpec.hipsRest.y - 0.01
    );
    const weightShiftPelvis = new THREE.Vector3(shiftX, shiftY, shiftZ);

    // Phase 2->3 landing pelvis: ~72% transferred toward final center so swing leg stays well within reach
    const landX = shiftX + (toPelvisX - shiftX) * 0.72;
    const landZ = shiftZ + (toPelvisZ - shiftZ) * 0.72;
    const landMaxY = computeSafeMaxPelvisY(landX, landZ, nextLeftFoot, nextRightFoot);
    const landY = clamp(
      Math.min(shiftY - 0.004, toPelvisY - 0.01, landMaxY),
      lbSpec.minPelvisY,
      lbSpec.hipsRest.y
    );
    const landingPelvis = new THREE.Vector3(landX, landY, landZ);

    // Verify min knee-flex ratio isn't violated on swing leg either
    const swingHipOffX = swingChain.thighRest.x - lbSpec.hipsRest.x;
    const swingHipOffZ = swingChain.thighRest.z - lbSpec.hipsRest.z;
    const swingAnkleTarget = new THREE.Vector3(toSwing.x, swingChain.soleOffsetY, toSwing.z);
    const swingHipAtFinal = new THREE.Vector3(
      toPelvis.x + swingHipOffX,
      toPelvis.y + (swingChain.thighRest.y - lbSpec.hipsRest.y),
      toPelvis.z + swingHipOffZ
    );
    const finalDist = swingHipAtFinal.distanceTo(swingAnkleTarget);
    if (
      finalDist < swingChain.totalLength * lbSpec.minKneeFlexRatio ||
      finalDist > swingChain.totalLength * lbSpec.maxLegExtensionRatio
    ) {
      return { ok: false, reason: '目标点位超出腿部自然活动范围，未执行迈步' };
    }

    const stepTravel = fromSwing.distanceTo(toSwing);
    const peakLiftY = clamp(0.074 + stepTravel * 0.22, 0.074, 0.135);
    const peakTorsoRoll = -stanceChain.sign * clamp(0.026 + stepTravel * 0.07, 0.028, 0.048);

    return {
      ok: true,
      plan: {
        foot,
        fromPelvis: currentPose.pelvisPos.clone(),
        fromPelvisPitch: currentPose.pelvisPitch,
        weightShiftPelvis,
        landingPelvis,
        toPelvis,
        toPelvisPitch: 0,
        stanceFootPos: stanceFoot,
        fromSwingFootPos: fromSwing,
        toSwingFootPos: toSwing,
        peakLiftY,
        peakTorsoRoll,
        wasClamped,
      },
    };
  };

  // Scratch vectors for zero-GC leg IK
  const _hipsQuat = new THREE.Quaternion();
  const _hipsQuatInv = new THREE.Quaternion();
  const _hipWorld = new THREE.Vector3();
  const _ankleTarget = new THREE.Vector3();
  const _toAnkle = new THREE.Vector3();
  const _legDir = new THREE.Vector3();
  const _poleBase = new THREE.Vector3();
  const _poleOrtho = new THREE.Vector3();
  const _kneePos = new THREE.Vector3();
  const _actualAnkle = new THREE.Vector3();
  const _thighDir = new THREE.Vector3();
  const _calfDir = new THREE.Vector3();
  const _sagittalLeft = new THREE.Vector3();
  const _qThighWorld = new THREE.Quaternion();
  const _qThighWorldInv = new THREE.Quaternion();
  const _qCalfWorld = new THREE.Quaternion();
  const _qCalfWorldInv = new THREE.Quaternion();
  const _qFootFlat = new THREE.Quaternion();
  const _hipsLeftDir = new THREE.Vector3();
  const _midLeg = new THREE.Vector3();
  const _hipsForward = new THREE.Vector3();
  const _footRelaxEuler = new THREE.Euler();

  const solveLegChain = (
    chain: LegChainRig,
    hipsPos: THREE.Vector3,
    hipsQuat: THREE.Quaternion,
    hipsQuatInv: THREE.Quaternion,
    footGroundPos: THREE.Vector3,
    kneeHintPos?: THREE.Vector3 | null,
    postureMode?: PostureMode
  ) => {
    _hipWorld
      .copy(chain.thighRest)
      .sub(lbSpec.hipsRest)
      .applyQuaternion(hipsQuat)
      .add(hipsPos);

    _ankleTarget.set(
      footGroundPos.x,
      footGroundPos.y + chain.soleOffsetY,
      footGroundPos.z
    );

    _toAnkle.subVectors(_ankleTarget, _hipWorld);
    const rawDist = _toAnkle.length();
    const L1 = chain.thighLength;
    const L2 = chain.calfLength;
    const minLeg = Math.max(Math.abs(L1 - L2) + 0.055, (L1 + L2) * 0.40);
    const maxLeg = (L1 + L2) * 0.996;
    const d = clamp(rawDist, minLeg, maxLeg);

    if (rawDist > 1e-5) {
      _legDir.copy(_toAnkle).multiplyScalar(1 / rawDist);
    } else {
      _legDir.set(0, -1, 0).applyQuaternion(hipsQuat).normalize();
    }

    // Default anatomical forward/outward knee pole transformed into live pelvis orientation
    const bendRatio = clamp(1 - d / (L1 + L2), 0, 1);
    if (kneeHintPos) {
      _midLeg.addVectors(_hipWorld, _ankleTarget).multiplyScalar(0.5);
      _poleBase.subVectors(kneeHintPos, _midLeg);
      if (_poleBase.lengthSq() < 1e-5) {
        _poleBase.set(chain.sign * (0.04 + 0.12 * bendRatio), 0.22, 1.0).applyQuaternion(hipsQuat);
      }
      _poleBase.normalize();
    } else {
      _poleBase
        .set(chain.sign * (0.04 + 0.12 * bendRatio), 0.22, 1.0)
        .applyQuaternion(hipsQuat)
        .normalize();
    }

    _poleOrtho.copy(_poleBase).addScaledVector(_legDir, -_poleBase.dot(_legDir));
    if (_poleOrtho.lengthSq() < 1e-6) {
      _poleOrtho.set(chain.sign * 0.1, 0, 1).applyQuaternion(hipsQuat);
      _poleOrtho.addScaledVector(_legDir, -_poleOrtho.dot(_legDir));
    }
    _poleOrtho.normalize();

    const cosAlpha = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
    const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

    _kneePos
      .copy(_hipWorld)
      .addScaledVector(_legDir, L1 * cosAlpha)
      .addScaledVector(_poleOrtho, L1 * sinAlpha);

    if (rawDist > maxLeg) {
      _actualAnkle.copy(_hipWorld).addScaledVector(_legDir, maxLeg);
    } else if (rawDist < minLeg) {
      _actualAnkle.copy(_hipWorld).addScaledVector(_legDir, minLeg);
    } else {
      _actualAnkle.copy(_ankleTarget);
    }

    if (
      postureMode === 'lying' &&
      activeMattressConstraint &&
      _kneePos.x >= activeMattressConstraint.minX - 0.05 &&
      _kneePos.x <= activeMattressConstraint.maxX + 0.05 &&
      _kneePos.z >= activeMattressConstraint.minZ - 0.05 &&
      _kneePos.z <= activeMattressConstraint.maxZ + 0.05
    ) {
      const minKneeBedY = activeMattressConstraint.topY + 0.044;
      if (_kneePos.y < minKneeBedY) {
        const dx = _kneePos.x - _hipWorld.x;
        const dz = _kneePos.z - _hipWorld.z;
        const hLen = Math.hypot(dx, dz);
        const clampedY = Math.min(_hipWorld.y - 0.03, Math.max(minKneeBedY, _hipWorld.y - L1 * 0.99));
        const dy = clampedY - _hipWorld.y;
        const reqHoriz = Math.sqrt(Math.max(0.002, L1 * L1 - dy * dy));
        if (hLen > 1e-4) {
          const sc = reqHoriz / hLen;
          _kneePos.set(_hipWorld.x + dx * sc, clampedY, _hipWorld.z + dz * sc);
        } else {
          _kneePos.set(_hipWorld.x + chain.sign * reqHoriz, clampedY, _hipWorld.z);
        }
        const toAnk = _actualAnkle.clone().sub(_kneePos);
        if (toAnk.lengthSq() > 1e-6) {
          _actualAnkle.copy(_kneePos).addScaledVector(toAnk.normalize(), L2);
          if (_actualAnkle.y < minKneeBedY) {
            _actualAnkle.y = minKneeBedY;
            const d2 = _actualAnkle.clone().sub(_kneePos);
            const h2 = Math.hypot(d2.x, d2.z);
            const dy2 = minKneeBedY - _kneePos.y;
            const req2 = Math.sqrt(Math.max(0.002, L2 * L2 - dy2 * dy2));
            if (h2 > 1e-4) {
              const sc2 = req2 / h2;
              _actualAnkle.set(_kneePos.x + d2.x * sc2, minKneeBedY, _kneePos.z + d2.z * sc2);
            }
          }
        }
      }
    }

    _thighDir.subVectors(_kneePos, _hipWorld).normalize();
    _calfDir.subVectors(_actualAnkle, _kneePos).normalize();

    // Sagittal lateral left vector aligned to pelvis's live left axis so knees bend cleanly without twisting
    _hipsLeftDir.set(1, 0, 0).applyQuaternion(hipsQuat).normalize();
    _sagittalLeft.crossVectors(_poleOrtho, _legDir);
    if (_sagittalLeft.lengthSq() < 1e-6) {
      _sagittalLeft.copy(_hipsLeftDir);
    } else {
      _sagittalLeft.normalize();
      if (_sagittalLeft.dot(_hipsLeftDir) < 0) _sagittalLeft.negate();
    }

    _qThighWorld
      .copy(computeSegmentBasisQuat(_thighDir, _sagittalLeft))
      .multiply(chain.thighRestBasisInv);
    _qCalfWorld
      .copy(computeSegmentBasisQuat(_calfDir, _sagittalLeft))
      .multiply(chain.calfRestBasisInv);

    chain.thighBone.quaternion.copy(hipsQuatInv).multiply(_qThighWorld);
    _qThighWorldInv.copy(_qThighWorld).invert();
    chain.calfBone.quaternion.copy(_qThighWorldInv).multiply(_qCalfWorld);

    _qCalfWorldInv.copy(_qCalfWorld).invert();
    if (postureMode === 'lying') {
      const mattressY = activeMattressConstraint?.topY ?? 0.44;
      const isKneelingOnBed =
        _hipWorld.y > _kneePos.y + 0.14 && _kneePos.y <= mattressY + 0.105;
      // Kneeling trails instep cleanly along mattress (+1.28 rad); supine/side gently relaxes toes (+0.24 rad)
      _footRelaxEuler.set(isKneelingOnBed ? 1.28 : 0.24, 0, 0, 'YXZ');
      _qFootFlat.setFromEuler(_footRelaxEuler);
      chain.footBone.quaternion.copy(_qFootFlat);
    } else {
      // Standing / seated / bed-edge: keep sole flat on y = 0 facing pelvis heading
      _hipsForward.set(0, 0, 1).applyQuaternion(hipsQuat);
      const hipsHorizYaw = Math.atan2(_hipsForward.x, _hipsForward.z);
      const localFootYaw = Math.atan2(
        _poleOrtho.x * Math.cos(hipsHorizYaw) - _poleOrtho.z * Math.sin(hipsHorizYaw),
        Math.max(0.25, _poleOrtho.x * Math.sin(hipsHorizYaw) + _poleOrtho.z * Math.cos(hipsHorizYaw))
      );
      const footLiftPitch =
        footGroundPos.y > 0.004 ? -clamp(footGroundPos.y * 0.45, 0, 0.055) : 0;
      _qFootFlat.setFromEuler(
        new THREE.Euler(footLiftPitch, hipsHorizYaw + localFootYaw * 0.45, 0, 'YXZ')
      );
      chain.footBone.quaternion.copy(_qCalfWorldInv).multiply(_qFootFlat);
    }
  };

  const applyUpperBodyBonesOnly = (pose: UpperBodyOrientation) => {
    if (hasTorso && spineBone && chestBone) {
      const yaw = clamp(pose.torsoYaw, -ubSpec.maxTorsoYawRad, ubSpec.maxTorsoYawRad);
      const pitch = clamp(pose.torsoPitch, ubSpec.minTorsoPitchRad, ubSpec.maxTorsoPitchRad);
      const roll = clamp(pose.torsoRoll ?? 0, -0.18, 0.18);
      _spineEuler.set(pitch * 0.42, yaw * 0.42, roll * 0.42, 'YXZ');
      _chestEuler.set(pitch * 0.58, yaw * 0.58, roll * 0.58, 'YXZ');
      spineBone.quaternion.setFromEuler(_spineEuler);
      chestBone.quaternion.setFromEuler(_chestEuler);
    }

    if (hasHead && neckBone && headBone) {
      const relYaw = clamp(pose.headRelYaw, -ubSpec.maxHeadRelYawRad, ubSpec.maxHeadRelYawRad);
      const relPitch = clamp(pose.headRelPitch, ubSpec.minHeadPitchRad, ubSpec.maxHeadPitchRad);
      _neckEuler.set(relPitch * 0.42, relYaw * 0.42, 0, 'YXZ');
      _headEuler.set(relPitch * 0.58, relYaw * 0.58, 0, 'YXZ');
      neckBone.quaternion.setFromEuler(_neckEuler);
      headBone.quaternion.setFromEuler(_headEuler);
    }
  };

  const applyUpperBodyPose = (pose: UpperBodyOrientation) => {
    applyUpperBodyBonesOnly(pose);
    refreshBodyMatrices();
  };

  const applyFullBodyPose = (lower: LowerBodyPose, upper: UpperBodyOrientation) => {
    if (hasPelvis && hipsBone) {
      hipsBone.position.copy(lower.pelvisPos);
      if (lower.pelvisQuat) {
        hipsBone.quaternion.copy(lower.pelvisQuat);
      } else {
        _hipsEuler.set(lower.pelvisPitch, 0, 0, 'YXZ');
        hipsBone.quaternion.setFromEuler(_hipsEuler);
      }
      _hipsQuat.copy(hipsBone.quaternion);
      _hipsQuatInv.copy(_hipsQuat).invert();

      if (hasLegs) {
        if (legChains.left) {
          solveLegChain(
            legChains.left,
            lower.pelvisPos,
            _hipsQuat,
            _hipsQuatInv,
            lower.leftFootPos,
            lower.leftKneeHint,
            lower.postureMode
          );
        }
        if (legChains.right) {
          solveLegChain(
            legChains.right,
            lower.pelvisPos,
            _hipsQuat,
            _hipsQuatInv,
            lower.rightFootPos,
            lower.rightKneeHint,
            lower.postureMode
          );
        }
      }
    }

    applyUpperBodyBonesOnly(upper);
    refreshBodyMatrices();
  };

  const defaultLowerPose: LowerBodyPose = {
    pelvisPos: lbSpec.hipsRest.clone(),
    pelvisPitch: 0,
    pelvisQuat: new THREE.Quaternion(),
    leftFootPos: lbSpec.leftFootRest.clone(),
    rightFootPos: lbSpec.rightFootRest.clone(),
    postureMode: 'standing',
  };

  const getPosedArmAnchor = (
    side: ArmSide,
    torsoYaw: number,
    torsoPitch: number,
    lowerPose: LowerBodyPose = defaultLowerPose,
    torsoRoll = 0
  ): ArmSideCapability | null => {
    const chain = chains[side];
    if (!chain) return null;

    const activeLower = hasPelvis ? lowerPose : defaultLowerPose;
    const { chestWorldQuat, chestPosedPos } = computeChestTransformForPose(
      activeLower,
      torsoYaw,
      torsoPitch,
      ubSpec,
      lbSpec,
      torsoRoll
    );

    const chestRest = ubSpec.chestRest;
    const shoulderOriginLocal = chain.shoulderRest
      .clone()
      .sub(chestRest)
      .applyQuaternion(chestWorldQuat)
      .add(chestPosedPos);

    const restWristLocal = chain.wristRest
      .clone()
      .sub(chestRest)
      .applyQuaternion(chestWorldQuat)
      .add(chestPosedPos);

    // Apply natural seated-lap hand rest ONLY when seated/bed-edge (never when lying!)
    const isSeatedPosture =
      activeLower.postureMode === 'seated' ||
      activeLower.postureMode === 'bed_edge' ||
      (!activeLower.postureMode && activeLower.pelvisPos.y < lbSpec.hipsRest.y - 0.12);
    if (isSeatedPosture) {
      const sitDrop = clamp(
        (lbSpec.hipsRest.y - activeLower.pelvisPos.y) / Math.max(0.1, lbSpec.hipsRest.y - 0.42),
        0,
        1
      );
      if (sitDrop > 0.02) {
        const forwardDir = new THREE.Vector3(0, 0, 1).applyQuaternion(chestWorldQuat);
        const upDir = new THREE.Vector3(0, 1, 0).applyQuaternion(chestWorldQuat);
        const lateralDir = new THREE.Vector3(chain.sign, 0, 0).applyQuaternion(chestWorldQuat);
        restWristLocal.addScaledVector(forwardDir, 0.115 * sitDrop);
        restWristLocal.addScaledVector(upDir, 0.085 * sitDrop);
        restWristLocal.addScaledVector(lateralDir, 0.015 * sitDrop);
      }
    }

    return {
      side,
      armLength: chain.totalLength,
      shoulderOriginLocal,
      restWristLocal,
      chestWorldQuat,
    };
  };

  const syncSkeletonUniforms = (boneMatricesOut: THREE.Matrix4[]) => {
    characterRoot.updateMatrixWorld(true);
    skeleton.update();
    liveRootInv.copy(characterRoot.matrixWorld).invert();
    for (let i = 0; i < boneMatricesOut.length; i++) {
      boneMatricesOut[i].identity();
    }
    boneToUniformSlot.forEach((uniformSlot, skelIdx) => {
      const bone = skeleton.bones[skelIdx];
      const inv = skeleton.boneInverses[skelIdx];
      if (bone && inv && uniformSlot >= 0 && uniformSlot < boneMatricesOut.length) {
        tmpWorldMat.multiplyMatrices(bone.matrixWorld, inv);
        boneMatricesOut[uniformSlot].multiplyMatrices(liveRootInv, tmpWorldMat);
      }
    });
  };

  // Scratch math helpers reused across arm IK calls
  const _posedClavPivot = new THREE.Vector3();
  const _posedShoulderRest = new THREE.Vector3();
  const _posedClavDir = new THREE.Vector3();
  const _posedUpperDir = new THREE.Vector3();
  const _posedForeDir = new THREE.Vector3();
  const _posedPoleBase = new THREE.Vector3();
  const _relTarget = new THREE.Vector3();
  const _newShoulder = new THREE.Vector3();
  const _clavDir = new THREE.Vector3();
  const _qClavFromBind = new THREE.Quaternion();
  const _qClavWorldDelta = new THREE.Quaternion();
  const _dir = new THREE.Vector3();
  const _pole = new THREE.Vector3();
  const _elbowPos = new THREE.Vector3();
  const _upperVec = new THREE.Vector3();
  const _foreVec = new THREE.Vector3();
  const _qUpperFromBind = new THREE.Quaternion();
  const _qUpperWorldDelta = new THREE.Quaternion();
  const _qForeFromBind = new THREE.Quaternion();
  const _qForeWorldDelta = new THREE.Quaternion();
  const _qZero = new THREE.Quaternion();
  const _qTwist = new THREE.Quaternion();
  const _handOut = new THREE.Vector3();
  const _qTmp = new THREE.Quaternion();

  const _relTargetLocal = new THREE.Vector3();
  const _elbowLocalCheck = new THREE.Vector3();
  const _chestPosWorld = new THREE.Vector3();

  const solveArmToTarget = (
    side: ArmSide,
    desiredWristCharLocal: THREE.Vector3,
    elbowHintCharLocal?: THREE.Vector3 | null
  ): THREE.Vector3 | null => {
    const chain = chains[side];
    if (!chain) return null;

    const L1 = chain.upperLength;
    const L2 = chain.foreLength;
    const maxReach = chain.totalLength * chain.metrics.maxReachRatio;
    const minReach = chain.metrics.minReach;

    _posedClavPivot.copy(chain.claviclePivot).applyMatrix4(liveChestDeltaMat);
    _posedShoulderRest.copy(chain.shoulderRest).applyMatrix4(liveChestDeltaMat);
    _posedClavDir.copy(chain.clavicleRestDir).applyQuaternion(liveChestRotQuat).normalize();
    _posedUpperDir.copy(chain.upperRestDir).applyQuaternion(liveChestRotQuat).normalize();
    _posedForeDir.copy(chain.foreRestDir).applyQuaternion(liveChestRotQuat).normalize();
    _posedPoleBase.copy(chain.metrics.elbowPoleBase).applyQuaternion(liveChestRotQuat).normalize();

    const clampedInitial = clampWristTargetAgainstCollision(
      desiredWristCharLocal,
      _posedShoulderRest,
      maxReach + 0.035,
      minReach,
      profile.bodyCollision,
      side,
      liveHeadDeltaMat,
      liveHeadDeltaInv,
      liveChestDeltaMat,
      liveChestDeltaInv,
      liveSpineDeltaMat,
      liveSpineDeltaInv,
      liveHipsDeltaMat,
      liveHipsDeltaInv,
      liveThighLDeltaMat,
      liveThighRDeltaMat,
      activeMattressConstraint
    );

    _relTarget.subVectors(clampedInitial, _posedShoulderRest);
    _relTargetLocal.copy(_relTarget).applyQuaternion(liveChestRotInv);
    const raiseAbove = clamp((_relTargetLocal.y + 0.1) / 0.65, 0, 1);
    const forwardReach = clamp((_relTargetLocal.z - 0.12) / 0.5, 0, 1);
    const clavElevAngle = raiseAbove * THREE.MathUtils.degToRad(14);
    const clavProtractAngle = forwardReach * THREE.MathUtils.degToRad(10);

    _clavDir.copy(chain.clavicleRestDir);
    _clavDir.y += Math.sin(clavElevAngle) * 0.9;
    _clavDir.z += Math.sin(clavProtractAngle) * 0.85;
    _clavDir.applyQuaternion(liveChestRotQuat).normalize();

    const clavLen = _posedClavPivot.distanceTo(_posedShoulderRest);
    _newShoulder.copy(_posedClavPivot).addScaledVector(_clavDir, clavLen);

    _qClavWorldDelta.setFromUnitVectors(_posedClavDir, _clavDir);
    _qClavFromBind.copy(_qClavWorldDelta).multiply(liveChestRotQuat);
    chain.shoulderBone.quaternion.copy(liveChestRotInv).multiply(_qClavFromBind);

    const safeTarget = clampWristTargetAgainstCollision(
      clampedInitial,
      _newShoulder,
      maxReach,
      minReach,
      profile.bodyCollision,
      side,
      liveHeadDeltaMat,
      liveHeadDeltaInv,
      liveChestDeltaMat,
      liveChestDeltaInv,
      liveSpineDeltaMat,
      liveSpineDeltaInv,
      liveHipsDeltaMat,
      liveHipsDeltaInv,
      liveThighLDeltaMat,
      liveThighRDeltaMat,
      activeMattressConstraint
    );

    _dir.subVectors(safeTarget, _newShoulder);
    let dist = _dir.length();
    if (dist < 1e-5) {
      _dir.set(chain.sign * 0.25, -0.92, 0.25).applyQuaternion(liveChestRotQuat).normalize();
      dist = minReach;
    } else {
      _dir.divideScalar(dist);
    }
    dist = clamp(dist, minReach, maxReach);
    const finalWrist = _newShoulder.clone().addScaledVector(_dir, dist);

    if (elbowHintCharLocal) {
      _pole.subVectors(elbowHintCharLocal, _newShoulder);
      if (_pole.lengthSq() < 1e-5) {
        _pole.copy(_posedPoleBase);
      } else {
        _pole.normalize();
      }
    } else {
      _pole.copy(_posedPoleBase);
      const sideDot = Math.max(
        0,
        -_dir.dot(new THREE.Vector3(chain.sign, 0, 0).applyQuaternion(liveChestRotQuat))
      );
      const isFrontCross = _relTargetLocal.z >= -0.08;
      _pole.addScaledVector(
        new THREE.Vector3(0, 0, (isFrontCross ? 1.15 : -0.45) * sideDot).applyQuaternion(
          liveChestRotQuat
        ),
        1
      );
    }
    _pole.addScaledVector(_dir, -_pole.dot(_dir));
    if (_pole.lengthSq() < 1e-6) {
      _pole.set(chain.sign * 0.4, -0.7, -0.5).applyQuaternion(liveChestRotQuat);
      _pole.addScaledVector(_dir, -_pole.dot(_dir));
    }
    _pole.normalize();

    const cosA = clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

    _elbowPos
      .copy(_newShoulder)
      .addScaledVector(_dir, L1 * cosA)
      .addScaledVector(_pole, L1 * sinA);

    // Medial chest clearance checked in posed chest-local coordinates
    _chestPosWorld.copy(ubSpec.chestRest).applyMatrix4(liveChestDeltaMat);
    _elbowLocalCheck.subVectors(_elbowPos, _chestPosWorld).applyQuaternion(liveChestRotInv);
    if (
      _elbowLocalCheck.x * chain.sign < chain.metrics.elbowClearanceX &&
      _elbowLocalCheck.z > -0.15 &&
      _elbowLocalCheck.z < 0.128
    ) {
      if (_relTargetLocal.z >= -0.08 && _relTargetLocal.x * chain.sign < 0.04) {
        _elbowLocalCheck.z = 0.128;
      } else {
        _elbowLocalCheck.x = chain.sign * chain.metrics.elbowClearanceX;
      }
      _elbowPos
        .copy(_elbowLocalCheck)
        .applyQuaternion(liveChestRotQuat)
        .add(_chestPosWorld);
      const toEl = _elbowPos.clone().sub(_newShoulder);
      if (toEl.lengthSq() > 1e-6) {
        _elbowPos.copy(_newShoulder).addScaledVector(toEl.normalize(), L1);
      }
    }

    // Prevent elbow from dipping below active mattress plane
    if (
      activeMattressConstraint &&
      _elbowPos.x >= activeMattressConstraint.minX - 0.05 &&
      _elbowPos.x <= activeMattressConstraint.maxX + 0.05 &&
      _elbowPos.z >= activeMattressConstraint.minZ - 0.05 &&
      _elbowPos.z <= activeMattressConstraint.maxZ + 0.05 &&
      _elbowPos.y < activeMattressConstraint.topY + 0.032
    ) {
      _elbowPos.y = activeMattressConstraint.topY + 0.032;
      const toEl = _elbowPos.clone().sub(_newShoulder);
      if (toEl.lengthSq() > 1e-6) {
        _elbowPos.copy(_newShoulder).addScaledVector(toEl.normalize(), L1);
      }
    }

    _upperVec.subVectors(_elbowPos, _newShoulder).normalize();
    _foreVec.subVectors(finalWrist, _elbowPos).normalize();

    _qUpperWorldDelta.setFromUnitVectors(_posedUpperDir, _upperVec);
    _qUpperFromBind.copy(_qUpperWorldDelta).multiply(liveChestRotQuat);
    _qTmp.copy(_qClavFromBind).invert();
    chain.upperArmBone.quaternion.copy(_qTmp).multiply(_qUpperFromBind);

    const upperLocalDelta = chain.upperRestDir.clone().applyQuaternion(_qUpperFromBind);
    const qPreFore = _qUpperFromBind;
    const foreStartDir = chain.foreRestDir.clone().applyQuaternion(qPreFore).normalize();
    _qForeWorldDelta.setFromUnitVectors(foreStartDir, _foreVec);
    _qForeFromBind.copy(_qForeWorldDelta).multiply(qPreFore);
    _qTmp.copy(_qUpperFromBind).invert();
    chain.forearmBone.quaternion.copy(_qTmp).multiply(_qForeFromBind);

    void upperLocalDelta;
    _handOut
      .copy(_foreVec)
      .multiplyScalar(0.32)
      .add(new THREE.Vector3(chain.sign * 0.14, -0.04, 0.2).applyQuaternion(liveChestRotQuat));
    _qTwist.setFromAxisAngle(_foreVec, 0);
    _qZero.identity().slerp(_qTwist, 0.15);
    chain.handBone.quaternion.copy(_qZero);

    chain.currentWristTarget.copy(finalWrist);
    return finalWrist;
  };

  const hasCapability = (side: ArmSide): boolean => Boolean(chains[side]);
  const getCapability = (side: ArmSide): ArmSideCapability | null => {
    const chain = chains[side];
    if (!chain) return null;
    return {
      side,
      armLength: chain.totalLength,
      shoulderOriginLocal: chain.shoulderRest.clone(),
      restWristLocal: chain.wristRest.clone(),
    };
  };

  const getLiveWristLocal = (side: ArmSide): THREE.Vector3 | null => {
    const chain = chains[side];
    if (!chain) return null;
    characterRoot.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(characterRoot.matrixWorld).invert();
    return new THREE.Vector3().setFromMatrixPosition(chain.handBone.matrixWorld).applyMatrix4(inv);
  };

  const getLiveArmJointsLocal = (side: ArmSide) => {
    const chain = chains[side];
    if (!chain) return null;
    characterRoot.updateMatrixWorld(true);
    const invRoot = new THREE.Matrix4().copy(characterRoot.matrixWorld).invert();
    const toRoot = (obj: THREE.Object3D) =>
      new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld).applyMatrix4(invRoot);

    const shoulder = toRoot(chain.upperArmBone);
    const elbow = toRoot(chain.forearmBone);
    const wrist = toRoot(chain.handBone);

    const worldHandQ = new THREE.Quaternion();
    chain.handBone.getWorldQuaternion(worldHandQ);
    const rootQ = new THREE.Quaternion();
    characterRoot.getWorldQuaternion(rootQ);
    const localHandQ = rootQ.invert().multiply(worldHandQ);
    const handTip = wrist
      .clone()
      .addScaledVector(
        chain.handTipDirRest.clone().applyQuaternion(localHandQ),
        chain.metrics.handTipLength
      );

    return { shoulder, elbow, wrist, handTip };
  };

  const getLiveLegJointsLocal = (side: ArmSide) => {
    const chain = legChains[side];
    if (!chain) return null;
    characterRoot.updateMatrixWorld(true);
    const invRoot = new THREE.Matrix4().copy(characterRoot.matrixWorld).invert();
    const toRoot = (obj: THREE.Object3D) =>
      new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld).applyMatrix4(invRoot);
    return {
      hip: toRoot(chain.thighBone),
      knee: toRoot(chain.calfBone),
      ankle: toRoot(chain.footBone),
    };
  };

  const getBoneSlotForRole = (
    role: 'torso' | 'upper_arm_l' | 'upper_arm_r' | 'hand_l' | 'hand_r'
  ): number => {
    if (role === 'upper_arm_l') return chains.left?.slots.upperArm ?? hipsSlot;
    if (role === 'upper_arm_r') return chains.right?.slots.upperArm ?? hipsSlot;
    if (role === 'hand_l') return chains.left?.slots.hand ?? hipsSlot;
    if (role === 'hand_r') return chains.right?.slots.hand ?? hipsSlot;
    return hipsSlot;
  };

  const bindGarmentMesh = (
    mesh: THREE.Mesh,
    bindOffsetInCharSpace: THREE.Vector3
  ): THREE.SkinnedMesh => {
    return attachSkinAttributesAndUpgradeMesh(
      mesh,
      profile,
      chains,
      legChains,
      skeleton,
      hipsSlot,
      hasTorso,
      hasHead,
      hasLegs,
      bindOffsetInCharSpace
    );
  };

  const bindHairMesh = (
    mesh: THREE.Mesh,
    bindOffsetInCharSpace: THREE.Vector3
  ): THREE.SkinnedMesh => {
    const targetHeadSlot = hasHead
      ? UPPER_BODY_SLOTS.HEAD
      : hasTorso
        ? UPPER_BODY_SLOTS.CHEST
        : hipsSlot;
    return attachSkinAttributesAndUpgradeMesh(
      mesh,
      profile,
      chains,
      legChains,
      skeleton,
      hipsSlot,
      hasTorso,
      hasHead,
      hasLegs,
      bindOffsetInCharSpace,
      targetHeadSlot
    );
  };

  const getLiveHeadSegmentLocal = (): { p0: THREE.Vector3; p1: THREE.Vector3 } | null => {
    const p0 = new THREE.Vector3(0, 1.44, 0.008).applyMatrix4(liveHeadDeltaMat);
    const p1 = new THREE.Vector3(0, 1.635, 0.004).applyMatrix4(liveHeadDeltaMat);
    return { p0, p1 };
  };

  // Scratch allocations reused by getLiveSelfContactFrame
  const _cfInvRoot = new THREE.Matrix4();
  const _cfRootQ = new THREE.Quaternion();
  const _cfRootQInv = new THREE.Quaternion();
  const _cfHandQ = new THREE.Quaternion();
  const _cfLocalHandQ = new THREE.Quaternion();
  const _cfHandDir = new THREE.Vector3();

  const makeEmptyArmPose = (): LiveArmPoseJoints => ({
    claviclePivot: new THREE.Vector3(),
    shoulder: new THREE.Vector3(),
    elbow: new THREE.Vector3(),
    wrist: new THREE.Vector3(),
    palm: new THREE.Vector3(),
    handTip: new THREE.Vector3(),
  });
  const _cfArmLeft = makeEmptyArmPose();
  const _cfArmRight = makeEmptyArmPose();
  const _cfLegLeft = {
    hip: new THREE.Vector3(),
    knee: new THREE.Vector3(),
    ankle: new THREE.Vector3(),
  };
  const _cfLegRight = {
    hip: new THREE.Vector3(),
    knee: new THREE.Vector3(),
    ankle: new THREE.Vector3(),
  };

  const getLiveSelfContactFrame = (side: ArmSide): LiveSelfContactFrame | null => {
    const activeChain = chains[side];
    if (!activeChain) return null;

    refreshBodyMatrices();
    _cfInvRoot.copy(liveRootInv);
    characterRoot.getWorldQuaternion(_cfRootQ);
    _cfRootQInv.copy(_cfRootQ).invert();

    const fillArm = (
      s: ArmSide,
      out: LiveArmPoseJoints
    ): LiveArmPoseJoints | null => {
      const ch = chains[s];
      if (!ch) return null;
      out.claviclePivot.copy(ch.claviclePivot).applyMatrix4(liveChestDeltaMat);
      out.shoulder.setFromMatrixPosition(ch.upperArmBone.matrixWorld).applyMatrix4(_cfInvRoot);
      out.elbow.setFromMatrixPosition(ch.forearmBone.matrixWorld).applyMatrix4(_cfInvRoot);
      out.wrist.setFromMatrixPosition(ch.handBone.matrixWorld).applyMatrix4(_cfInvRoot);

      ch.handBone.getWorldQuaternion(_cfHandQ);
      _cfLocalHandQ.multiplyQuaternions(_cfRootQInv, _cfHandQ);
      _cfHandDir.copy(ch.handTipDirRest).applyQuaternion(_cfLocalHandQ).normalize();

      // Palm ellipsoid center sits ~0.050m past Wrist along the hand axis (matches SDF palm & mesh scale)
      const palmDist = 0.050 * (ch.metrics.handTipLength / 0.135);
      out.palm.copy(out.wrist).addScaledVector(_cfHandDir, palmDist);
      out.handTip.copy(out.wrist).addScaledVector(_cfHandDir, ch.metrics.handTipLength);
      return out;
    };

    const fillLeg = (
      s: ArmSide,
      out: { hip: THREE.Vector3; knee: THREE.Vector3; ankle: THREE.Vector3 }
    ) => {
      const lch = legChains[s];
      if (!lch) return null;
      out.hip.setFromMatrixPosition(lch.thighBone.matrixWorld).applyMatrix4(_cfInvRoot);
      out.knee.setFromMatrixPosition(lch.calfBone.matrixWorld).applyMatrix4(_cfInvRoot);
      out.ankle.setFromMatrixPosition(lch.footBone.matrixWorld).applyMatrix4(_cfInvRoot);
      return out;
    };

    const leftArm = fillArm('left', _cfArmLeft);
    const rightArm = fillArm('right', _cfArmRight);
    const activeArm = side === 'left' ? leftArm : rightArm;
    if (!activeArm) return null;

    return {
      side,
      palmLocal: activeArm.palm,
      wristLocal: activeArm.wrist,
      headDeltaMat: liveHeadDeltaMat,
      headDeltaInv: liveHeadDeltaInv,
      chestDeltaMat: liveChestDeltaMat,
      chestDeltaInv: liveChestDeltaInv,
      spineDeltaMat: liveSpineDeltaMat,
      spineDeltaInv: liveSpineDeltaInv,
      hipsDeltaMat: liveHipsDeltaMat,
      hipsDeltaInv: liveHipsDeltaInv,
      arms: {
        left: leftArm,
        right: rightArm,
      },
      legs: {
        left: fillLeg('left', _cfLegLeft),
        right: fillLeg('right', _cfLegRight),
      },
    };
  };

  return {
    modelId: profile.modelId,
    profile,
    characterRoot,
    rootBone,
    hipsBone,
    spineBone,
    chestBone,
    neckBone,
    headBone,
    bones,
    skeleton,
    chains,
    legChains,
    boneToUniformSlot,
    torsoSlot: hipsSlot,
    supportedHands,
    unavailableHands,
    upperBodyCapability,
    lowerBodyCapability,
    hasCapability,
    getCapability,
    evaluateTorsoLookAt: (lookAt) => evaluateTorsoAngles(lookAt, ubSpec),
    evaluateHeadLookAt: (lookAt, torsoYaw, torsoPitch) =>
      evaluateHeadAngles(lookAt, torsoYaw, torsoPitch, ubSpec),
    evaluateLowerBodyPose,
    evaluateStepPose,
    getPosedArmAnchor,
    applyUpperBodyPose,
    applyFullBodyPose,
    setMattressConstraint,
    getLiveWristLocal,
    getLiveHeadSegmentLocal,
    solveArmToTarget,
    syncSkeletonUniforms,
    bindGarmentMesh,
    bindHairMesh,
    getChain: (side) => chains[side] ?? null,
    getLegChain: (side) => legChains[side] ?? null,
    getBoneSlotForRole,
    getRestWristLocal: (side) => chains[side]?.wristRest.clone() ?? null,
    getShoulderOriginLocal: (side) => chains[side]?.shoulderRest.clone() ?? null,
    getLiveArmJointsLocal,
    getLiveLegJointsLocal,
    getLiveSelfContactFrame,
  };
}

/**
 * Evaluates the blended inverse skin matrix at the specific triangle hit by Raycaster
 * so any hit point & normal on a moved head/torso/arm/hand/thigh/calf transforms cleanly back into bind-pose space.
 */
export function transformHitToBindPose(
  hit: THREE.Intersection,
  characterRoot: THREE.Group,
  boneMatrices: THREE.Matrix4[],
  localPointOut: THREE.Vector3,
  localNormalOut: THREE.Vector3,
  viewDirLocalOut: THREE.Vector3,
  boneToUniformSlot?: Map<number, number>
): boolean {
  const mesh = hit.object as THREE.SkinnedMesh;
  const face = hit.face;
  if (!mesh || !mesh.isSkinnedMesh || !face) return false;

  const geo = mesh.geometry;
  const posAttr = geo.attributes.position;
  const skinIdxAttr = geo.attributes.skinIndex;
  const skinWgtAttr = geo.attributes.skinWeight;
  if (!posAttr || !skinIdxAttr || !skinWgtAttr) return false;

  const vA = new THREE.Vector3().fromBufferAttribute(posAttr, face.a);
  const vB = new THREE.Vector3().fromBufferAttribute(posAttr, face.b);
  const vC = new THREE.Vector3().fromBufferAttribute(posAttr, face.c);

  mesh.applyBoneTransform(face.a, vA);
  mesh.applyBoneTransform(face.b, vB);
  mesh.applyBoneTransform(face.c, vC);

  vA.applyMatrix4(mesh.matrixWorld);
  vB.applyMatrix4(mesh.matrixWorld);
  vC.applyMatrix4(mesh.matrixWorld);

  const bary = new THREE.Vector3();
  THREE.Triangle.getBarycoord(hit.point, vA, vB, vC, bary);

  const weightsBySlot = new Map<number, number>();
  const vertList = [
    { idx: face.a, bw: bary.x },
    { idx: face.b, bw: bary.y },
    { idx: face.c, bw: bary.z },
  ];
  for (const { idx, bw } of vertList) {
    for (let k = 0; k < 4; k++) {
      const rawIdx = Math.round(skinIdxAttr.getComponent(idx, k));
      const slotIdx = boneToUniformSlot ? (boneToUniformSlot.get(rawIdx) ?? 0) : rawIdx;
      const w = skinWgtAttr.getComponent(idx, k) * bw;
      if (w > 1e-5) {
        weightsBySlot.set(slotIdx, (weightsBySlot.get(slotIdx) ?? 0) + w);
      }
    }
  }

  const blendedMat = new THREE.Matrix4().set(
    0, 0, 0, 0,
    0, 0, 0, 0,
    0, 0, 0, 0,
    0, 0, 0, 0
  );
  let wSum = 0;
  for (const [slotIdx, w] of weightsBySlot.entries()) {
    const bm = boneMatrices[slotIdx];
    if (!bm) continue;
    for (let m = 0; m < 16; m++) {
      blendedMat.elements[m] += bm.elements[m] * w;
    }
    wSum += w;
  }

  if (wSum <= 1e-5) return false;
  if (Math.abs(wSum - 1) > 1e-4) {
    const invW = 1 / wSum;
    for (let m = 0; m < 16; m++) blendedMat.elements[m] *= invW;
  }

  const charDeformedPt = characterRoot.worldToLocal(hit.point.clone());
  const invSkin = blendedMat.clone().invert();

  localPointOut.copy(charDeformedPt).applyMatrix4(invSkin);

  const dirMat3 = new THREE.Matrix3().setFromMatrix4(invSkin);
  const normMat3 = new THREE.Matrix3().getNormalMatrix(invSkin);
  localNormalOut.applyMatrix3(normMat3).normalize();
  viewDirLocalOut.applyMatrix3(dirMat3).normalize();

  return true;
}
