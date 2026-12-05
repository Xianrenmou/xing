import * as THREE from 'three';
import { DotMatrixSharedUniforms } from '../materials/dotMatrixMaterial';
import { disposeObject3DTree } from './glbPipeline';
import { UpperBodyPoseAction } from '../actions/characterActionParser';
import { ModelProfileConfig } from './modelRegistry';
import { LowerBodyPose } from '../interaction/handActionCoordinator';

export interface SceneStoolSpec {
  id: string;
  label: string;
  /** Top sitting contact surface Y in meters (character start frame) */
  seatTopY: number;
  /** Stool center Z in meters relative to character start origin (negative = behind standing heels) */
  centerZ: number;
  /** Seat surface X radius */
  seatRadiusX: number;
  /** Seat surface Z radius */
  seatRadiusZ: number;
  /** Placeholder slab thickness */
  seatThickness: number;
}

export type StoolHeightPresetId = 'low' | 'standard' | 'high';

export const STOOL_PRESETS: Record<StoolHeightPresetId, SceneStoolSpec> = {
  low: {
    id: 'low',
    label: '矮凳 39cm',
    seatTopY: 0.39,
    centerZ: -0.255,
    seatRadiusX: 0.178,
    seatRadiusZ: 0.158,
    seatThickness: 0.020,
  },
  standard: {
    id: 'standard',
    label: '标准 46cm',
    seatTopY: 0.46,
    centerZ: -0.255,
    seatRadiusX: 0.178,
    seatRadiusZ: 0.158,
    seatThickness: 0.020,
  },
  high: {
    id: 'high',
    label: '高凳 54cm',
    seatTopY: 0.54,
    centerZ: -0.255,
    seatRadiusX: 0.178,
    seatRadiusZ: 0.158,
    seatThickness: 0.020,
  },
};

export interface BuiltStoolProp {
  group: THREE.Group;
  spec: SceneStoolSpec;
  dispose: () => void;
}

function buildOvalRingLoop(
  radiusX: number,
  radiusZ: number,
  y: number,
  segments: number,
  color: number,
  opacity: number
): THREE.LineLoop {
  const pts: number[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(Math.cos(a) * radiusX, y, Math.sin(a) * radiusZ);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  return new THREE.LineLoop(geo, mat);
}

/**
 * Builds a clean, lightweight geometric placeholder stool (seat disc + height rim + slim post + floor ring)
 * strictly as a spatial reference for sit-down seat contact & height changes.
 * Raycasting is disabled on all nodes so taps/drags pass through to the character.
 */
export function createStoolProp(
  spec: SceneStoolSpec,
  _sharedUniforms?: DotMatrixSharedUniforms
): BuiltStoolProp {
  const group = new THREE.Group();
  group.name = 'StudioTestStool';
  group.position.set(0, 0, spec.centerZ);

  const slabThickness = spec.seatThickness;
  const slabCenterY = spec.seatTopY - slabThickness * 0.5;

  // 1. Minimal translucent placeholder seat pad whose top face sits at exact spec.seatTopY
  const seatGeo = new THREE.CylinderGeometry(1, 1, slabThickness, 28, 1);
  seatGeo.scale(spec.seatRadiusX, 1, spec.seatRadiusZ);
  const seatMat = new THREE.MeshBasicMaterial({
    color: 0x162236,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const seatMesh = new THREE.Mesh(seatGeo, seatMat);
  seatMesh.name = 'Stool_PlaceholderSeat';
  seatMesh.position.set(0, slabCenterY, 0);
  group.add(seatMesh);

  // Crisp top surface contour rim at exact seatTopY so contact height reads cleanly
  const topRim = buildOvalRingLoop(
    spec.seatRadiusX,
    spec.seatRadiusZ,
    spec.seatTopY + 0.0005,
    36,
    0x688ec4,
    0.72
  );
  topRim.name = 'Stool_SeatRim';
  group.add(topRim);

  // 2. Slim vertical center reference post connecting seat to y = 0
  const postHeight = Math.max(0.05, spec.seatTopY - slabThickness);
  const postGeo = new THREE.CylinderGeometry(0.011, 0.011, postHeight, 10, 1);
  const postMat = new THREE.MeshBasicMaterial({
    color: 0x263954,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const postMesh = new THREE.Mesh(postGeo, postMat);
  postMesh.name = 'Stool_PlaceholderPost';
  postMesh.position.set(0, postHeight * 0.5, 0);
  group.add(postMesh);

  // 3. Subtle ground footprint ring at y = 0.002
  const baseRing = buildOvalRingLoop(0.115, 0.105, 0.002, 28, 0x4f719e, 0.45);
  baseRing.name = 'Stool_BaseRing';
  group.add(baseRing);

  group.traverse((obj) => {
    obj.raycast = () => {};
  });

  return {
    group,
    spec,
    dispose: () => {
      disposeObject3DTree(group);
    },
  };
}

export interface SitPoseExtras {
  torsoLookAt?: UpperBodyPoseAction['torsoLookAt'];
  headLookAt?: UpperBodyPoseAction['headLookAt'];
  leftHand?: UpperBodyPoseAction['leftHand'];
  rightHand?: UpperBodyPoseAction['rightHand'];
  durationMs?: number;
}

/**
 * Evaluates whether the character can sit onto the stool from `currentLowerPose`
 * without teleporting feet or dragging the body across the floor.
 */
export function evaluateSitOnStool(
  stool: SceneStoolSpec,
  profile: ModelProfileConfig,
  currentLowerPose: LowerBodyPose,
  extras?: SitPoseExtras
): { ok: true; action: UpperBodyPoseAction } | { ok: false; reason: string } {
  const lb = profile.lowerBody;
  const pelvisY = stool.seatTopY + lb.hipsSeatOffsetY;
  const isAlreadySeated = currentLowerPose.pelvisPos.y < lb.hipsRest.y - 0.12;

  if (isAlreadySeated) {
    return {
      ok: true,
      action: {
        type: 'pose',
        pelvisTarget: {
          x: Number((-currentLowerPose.pelvisPos.x).toFixed(4)),
          y: Number(pelvisY.toFixed(4)),
          z: Number((stool.centerZ + 0.012).toFixed(4)),
        },
        torsoLookAt: extras?.torsoLookAt,
        headLookAt: extras?.headLookAt,
        leftHand: extras?.leftHand,
        rightHand: extras?.rightHand,
        durationMs: extras?.durationMs ?? 520,
      },
    };
  }

  const midFootX = (currentLowerPose.leftFootPos.x + currentLowerPose.rightFootPos.x) * 0.5;
  const midFootZ = (currentLowerPose.leftFootPos.z + currentLowerPose.rightFootPos.z) * 0.5;
  const stanceAiX = -midFootX;
  const distToStoolZ = midFootZ - stool.centerZ;

  if (Math.abs(stanceAiX) > 0.065) {
    return {
      ok: false,
      reason: '当前站位已偏离凳子，够不到凳子，保持站立',
    };
  }
  if (distToStoolZ > 0.34 || distToStoolZ < 0.13) {
    return {
      ok: false,
      reason: '当前位置离凳子太远，够不到凳子，保持站立',
    };
  }
  if (
    currentLowerPose.leftFootPos.z - stool.centerZ < 0.11 ||
    currentLowerPose.rightFootPos.z - stool.centerZ < 0.11
  ) {
    return {
      ok: false,
      reason: '脚位离凳面太近，不适合直接坐下',
    };
  }

  return {
    ok: true,
    action: {
      type: 'pose',
      // Keep feet planted right where they are (`leftFoot` / `rightFoot` omitted)
      pelvisTarget: {
        x: Number(stanceAiX.toFixed(4)),
        y: Number(pelvisY.toFixed(4)),
        z: Number((stool.centerZ + 0.012).toFixed(4)),
      },
      torsoLookAt: extras?.torsoLookAt,
      headLookAt: extras?.headLookAt,
      leftHand: extras?.leftHand,
      rightHand: extras?.rightHand,
      durationMs: extras?.durationMs ?? 1040,
    },
  };
}

/**
 * Derives a grounded sit-down pose target in the character-start frame
 * directly from the stool geometry and the active character profile proportions.
 * Keeps feet planted where they stood (zero foot sliding) and seats glutes flush on `seatTopY`.
 */
export function buildSitPoseForStool(
  stool: SceneStoolSpec,
  profile: ModelProfileConfig,
  extras?: SitPoseExtras
): UpperBodyPoseAction {
  const lb = profile.lowerBody;
  const pelvisY = stool.seatTopY + lb.hipsSeatOffsetY;
  const pelvisZ = stool.centerZ + 0.012;

  return {
    type: 'pose',
    pelvisTarget: {
      x: 0,
      y: Number(pelvisY.toFixed(4)),
      z: Number(pelvisZ.toFixed(4)),
    },
    torsoLookAt: extras?.torsoLookAt,
    headLookAt: extras?.headLookAt,
    leftHand: extras?.leftHand,
    rightHand: extras?.rightHand,
    durationMs: extras?.durationMs ?? 1040,
  };
}
