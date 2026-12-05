import * as THREE from 'three';
import {
  ArmSide,
  IntimateAction,
  IntimateRole,
  KneePoseTarget,
  LieAction,
  PlayerPostureKind,
  ReachTargetNormalized,
} from '../actions/characterActionParser';
import { LowerBodyPose, UpperBodyOrientation } from '../interaction/handActionCoordinator';
import { disposeObject3DTree } from './glbPipeline';
import { ModelProfileConfig } from './modelRegistry';

export interface SceneBedSpec {
  id: string;
  label: string;
  /** Near edge in Three.js Root X (positive = character LEFT / AI -X) */
  bedMinX: number;
  /** Far edge in Three.js Root X */
  bedMaxX: number;
  /** Headboard end in Three.js Root Z */
  bedMinZ: number;
  /** Foot end in Three.js Root Z */
  bedMaxZ: number;
  /** Bed center X in Root space */
  centerX: number;
  /** Bed center Z in Root space */
  centerZ: number;
  /** Top surface height of mattress in meters (y) */
  mattressTopY: number;
  /** Top height of thin pillow zone near headboard */
  pillowTopY: number;
}

export const STUDIO_BED_SPEC: SceneBedSpec = {
  id: 'studio_bed',
  label: '单/双人测试床',
  bedMinX: 0.20,
  bedMaxX: 1.28,
  bedMinZ: -1.04,
  bedMaxZ: 0.92,
  centerX: 0.74,
  centerZ: -0.06,
  mattressTopY: 0.44,
  pillowTopY: 0.485,
};

export interface PlayerReferenceState {
  /** User must explicitly enter intimate mode before two-person presets are accepted */
  intimateModeActive: boolean;
  /** Spatial posture of player proxy */
  posture: PlayerPostureKind;
  /** Player reference position in AI char-start frame (+X=charRight, +Y=up, +Z=forward), meters */
  position: { x: number; y: number; z: number };
  /** Horizontal heading yaw offset in radians in Root/bed frame (0 = head at -Z, body along +Z) */
  facingYawRad: number;
  /** Desired lateral/intimate spacing distance in meters */
  distance: number;
  /** Relative vertical elevation above bed/TA (0 = same mattress plane, +0.30 = above) */
  relativeHeight: number;
}

export const PLAYER_TEST_PRESETS: Array<{
  id: string;
  label: string;
  state: Omit<PlayerReferenceState, 'intimateModeActive'>;
}> = [
  {
    id: 'bed_center',
    label: '玩家在床中',
    state: {
      posture: 'lying_supine',
      position: { x: -0.74, y: 0.53, z: -0.06 },
      facingYawRad: 0,
      distance: 0.28,
      relativeHeight: 0,
    },
  },
  {
    id: 'inner_side',
    label: '玩家偏内侧',
    state: {
      posture: 'lying_supine',
      position: { x: -0.94, y: 0.53, z: -0.06 },
      facingYawRad: 0,
      distance: 0.36,
      relativeHeight: 0,
    },
  },
  {
    id: 'near_edge',
    label: '玩家偏外侧',
    state: {
      posture: 'lying_supine',
      position: { x: -0.52, y: 0.53, z: -0.06 },
      facingYawRad: 0,
      distance: 0.36,
      relativeHeight: 0,
    },
  },
  {
    id: 'shifted_lower',
    label: '玩家偏床尾(+0.18)',
    state: {
      posture: 'lying_side_left',
      position: { x: -0.78, y: 0.59, z: 0.12 },
      facingYawRad: 0.14,
      distance: 0.34,
      relativeHeight: 0,
    },
  },
  {
    id: 'player_above',
    label: '玩家在上方(+0.28)',
    state: {
      posture: 'lying_prone',
      position: { x: -0.74, y: 0.78, z: -0.06 },
      facingYawRad: 0,
      distance: 0.28,
      relativeHeight: 0.28,
    },
  },
];

export const PLAYER_STANDING_TEST_STATE: Omit<
  PlayerReferenceState,
  'intimateModeActive'
> = {
  posture: 'standing',
  position: { x: 0.0, y: 0.88, z: 0.38 },
  facingYawRad: 0,
  distance: 0.38,
  relativeHeight: 0,
};

export function createDefaultPlayerReference(): PlayerReferenceState {
  return {
    intimateModeActive: false,
    ...PLAYER_TEST_PRESETS[0].state,
    position: { ...PLAYER_TEST_PRESETS[0].state.position },
  };
}

export interface PlayerProxyJoints {
  pelvisPos: THREE.Vector3;
  pelvisQuat: THREE.Quaternion;
  torsoTop: THREE.Vector3;
  headCenter: THREE.Vector3;
  headFrontDir: THREE.Vector3;
  chestCenter: THREE.Vector3;
  waistCenter: THREE.Vector3;
  leftHip: THREE.Vector3;
  leftKnee: THREE.Vector3;
  leftAnkle: THREE.Vector3;
  rightHip: THREE.Vector3;
  rightKnee: THREE.Vector3;
  rightAnkle: THREE.Vector3;
  leftShoulder: THREE.Vector3;
  leftElbow: THREE.Vector3;
  leftWrist: THREE.Vector3;
  leftPalm: THREE.Vector3;
  rightShoulder: THREE.Vector3;
  rightElbow: THREE.Vector3;
  rightWrist: THREE.Vector3;
  rightPalm: THREE.Vector3;
}

export type PlayerMarkerDotId =
  | 'player_palm_l'
  | 'player_palm_r'
  | 'player_wrist_l'
  | 'player_wrist_r'
  | 'player_shoulder_l'
  | 'player_shoulder_r'
  | 'player_chest'
  | 'player_waist';

export interface BuiltBedProp {
  group: THREE.Group;
  spec: SceneBedSpec;
  dispose: () => void;
}

export interface BuiltPlayerMarker {
  group: THREE.Group;
  update: (state: PlayerReferenceState, overrideJoints?: PlayerProxyJoints | null) => void;
  setContactDotsOverlay: (
    visible: boolean,
    opts?: {
      selectedPointId?: PlayerMarkerDotId | null;
      activeContactId?: PlayerMarkerDotId | null;
    }
  ) => void;
  getLatestJoints: () => PlayerProxyJoints | null;
  dispose: () => void;
}

function buildRectLoop(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  y: number,
  color: number,
  opacity: number
): THREE.LineLoop {
  const pts = [
    minX, y, minZ,
    maxX, y, minZ,
    maxX, y, maxZ,
    minX, y, maxZ,
  ];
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
 * Builds the geometric placeholder Studio Test Bed at `STUDIO_BED_SPEC`
 * with crisp surface rim at exact `mattressTopY = 0.44`, legs grounded at `y = 0`,
 * headboard + pillow contours, and all raycasting disabled so touch goes strictly to the character.
 */
export function createBedProp(spec: SceneBedSpec = STUDIO_BED_SPEC): BuiltBedProp {
  const group = new THREE.Group();
  group.name = 'StudioTestBed';

  const width = spec.bedMaxX - spec.bedMinX;
  const length = spec.bedMaxZ - spec.bedMinZ;
  const mattressHeight = 0.20;
  const frameHeight = 0.06;

  // 1. Translucent mattress body whose top face sits at exact `spec.mattressTopY`
  const matGeo = new THREE.BoxGeometry(width, mattressHeight, length);
  const matMat = new THREE.MeshBasicMaterial({
    color: 0x152033,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const matMesh = new THREE.Mesh(matGeo, matMat);
  matMesh.name = 'Bed_MattressVolume';
  matMesh.position.set(spec.centerX, spec.mattressTopY - mattressHeight * 0.5, spec.centerZ);
  group.add(matMesh);

  // Crisp top plane contour rim at exact mattressTopY so side-view contact is unmistakable
  const mattressRim = buildRectLoop(
    spec.bedMinX,
    spec.bedMaxX,
    spec.bedMinZ,
    spec.bedMaxZ,
    spec.mattressTopY + 0.0008,
    0x6a90c8,
    0.74
  );
  mattressRim.name = 'Bed_MattressTopRim';
  group.add(mattressRim);

  // Subtle dashed center/midline guide on mattress top
  const midPts = [
    spec.centerX, spec.mattressTopY + 0.001, spec.bedMinZ + 0.14,
    spec.centerX, spec.mattressTopY + 0.001, spec.bedMaxZ - 0.14,
  ];
  const midGeo = new THREE.BufferGeometry();
  midGeo.setAttribute('position', new THREE.Float32BufferAttribute(midPts, 3));
  const midLine = new THREE.Line(
    midGeo,
    new THREE.LineBasicMaterial({
      color: 0x4b6a96,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    })
  );
  midLine.name = 'Bed_CenterGuide';
  group.add(midLine);

  // 2. Bed frame platform & 4 slim corner legs reaching y = 0
  const frameTopY = spec.mattressTopY - mattressHeight;
  const frameGeo = new THREE.BoxGeometry(width + 0.04, frameHeight, length + 0.04);
  const frameMat = new THREE.MeshBasicMaterial({
    color: 0x101827,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const frameMesh = new THREE.Mesh(frameGeo, frameMat);
  frameMesh.name = 'Bed_FramePlatform';
  frameMesh.position.set(spec.centerX, frameTopY - frameHeight * 0.5, spec.centerZ);
  group.add(frameMesh);

  const legHeight = Math.max(0.04, frameTopY - frameHeight);
  const legGeo = new THREE.CylinderGeometry(0.016, 0.014, legHeight, 10);
  const legMat = new THREE.MeshBasicMaterial({
    color: 0x2a3f5c,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const legInset = 0.06;
  const legCorners = [
    [spec.bedMinX + legInset, spec.bedMinZ + legInset],
    [spec.bedMaxX - legInset, spec.bedMinZ + legInset],
    [spec.bedMinX + legInset, spec.bedMaxZ - legInset],
    [spec.bedMaxX - legInset, spec.bedMaxZ - legInset],
  ];
  for (let i = 0; i < legCorners.length; i++) {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.name = `Bed_Leg_${i}`;
    leg.position.set(legCorners[i][0], legHeight * 0.5, legCorners[i][1]);
    group.add(leg);
  }

  // 3. Minimal headboard frame + subtle pillow bolster contour at -Z
  const hbHeight = 0.72;
  const hbGeo = new THREE.BoxGeometry(width + 0.04, hbHeight, 0.045);
  const hbMat = new THREE.MeshBasicMaterial({
    color: 0x18253a,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });
  const hbMesh = new THREE.Mesh(hbGeo, hbMat);
  hbMesh.name = 'Bed_Headboard';
  hbMesh.position.set(spec.centerX, frameTopY - frameHeight + hbHeight * 0.5, spec.bedMinZ - 0.02);
  group.add(hbMesh);

  const pillowGeo = new THREE.BoxGeometry(width - 0.14, 0.045, 0.28);
  const pillowMat = new THREE.MeshBasicMaterial({
    color: 0x22334d,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const pillowMesh = new THREE.Mesh(pillowGeo, pillowMat);
  pillowMesh.name = 'Bed_PillowZone';
  pillowMesh.position.set(spec.centerX, spec.mattressTopY + 0.0225, spec.bedMinZ + 0.22);
  group.add(pillowMesh);

  // Near bed-edge sit guide strip
  const edgePts = [
    spec.bedMinX + 0.005, spec.mattressTopY + 0.0015, -0.34,
    spec.bedMinX + 0.005, spec.mattressTopY + 0.0015, 0.34,
  ];
  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(edgePts, 3));
  const edgeLine = new THREE.Line(
    edgeGeo,
    new THREE.LineBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    })
  );
  edgeLine.name = 'Bed_EdgeSitMarker';
  group.add(edgeLine);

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

const _proxyUp = new THREE.Vector3(0, 1, 0);
const _proxyDiff = new THREE.Vector3();
const _proxyMid = new THREE.Vector3();
const _proxyQuat = new THREE.Quaternion();

function placeLimbSegmentMesh(
  mesh: THREE.Mesh,
  a: THREE.Vector3,
  b: THREE.Vector3
): void {
  _proxyDiff.subVectors(b, a);
  const len = _proxyDiff.length();
  if (len < 1e-4) {
    mesh.visible = false;
    return;
  }
  mesh.visible = true;
  _proxyMid.addVectors(a, b).multiplyScalar(0.5);
  mesh.position.copy(_proxyMid);
  mesh.scale.set(1, len, 1);
  _proxyQuat.setFromUnitVectors(_proxyUp, _proxyDiff.divideScalar(len));
  mesh.quaternion.copy(_proxyQuat);
}

/**
 * Builds an articulated 3D translucent silhouette proxy representing the independent Player Reference
 * (torso chest/pelvis, head + facing chevron, and bent/kneeling/straddling thighs, calves, arms)
 * so two-person poses remain clearly legible from any camera angle without adding a full second mesh.
 */
export function createPlayerRefMarker(): BuiltPlayerMarker {
  const group = new THREE.Group();
  group.name = 'PlayerSpatialReferenceMarker';
  group.visible = false;

  const torsoShellMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const limbShellMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const wireMat = new THREE.MeshBasicMaterial({
    color: 0xfde68a,
    transparent: true,
    opacity: 0.56,
    wireframe: true,
    depthWrite: false,
  });

  // Torso segment (pelvis -> chest/shoulders)
  const torsoGeo = new THREE.CylinderGeometry(0.115, 0.105, 1, 12, 1);
  const torsoMesh = new THREE.Mesh(torsoGeo, torsoShellMat);
  torsoMesh.name = 'PlayerProxy_Torso';
  const torsoWire = new THREE.Mesh(torsoGeo, wireMat);
  torsoMesh.add(torsoWire);
  group.add(torsoMesh);

  // Pelvis hip contour ring/capsule
  const pelvisGeo = new THREE.SphereGeometry(0.112, 12, 8);
  pelvisGeo.scale(1.18, 0.72, 0.78);
  const pelvisMesh = new THREE.Mesh(pelvisGeo, torsoShellMat);
  pelvisMesh.name = 'PlayerProxy_Pelvis';
  group.add(pelvisMesh);

  // Head + clear front visor chevron so facing orientation is obvious
  const headGeo = new THREE.SphereGeometry(0.095, 12, 10);
  headGeo.scale(0.92, 1.12, 1.0);
  const headMesh = new THREE.Mesh(headGeo, torsoShellMat);
  headMesh.name = 'PlayerProxy_Head';
  const headWire = new THREE.Mesh(headGeo, wireMat);
  headMesh.add(headWire);
  const visorGeo = new THREE.ConeGeometry(0.036, 0.085, 8);
  visorGeo.rotateX(Math.PI / 2);
  const visorMesh = new THREE.Mesh(
    visorGeo,
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  visorMesh.position.set(0, 0, 0.11);
  headMesh.add(visorMesh);
  group.add(headMesh);

  // Articulated limb cylinders (length = 1, scaled by segment length)
  const thighGeo = new THREE.CylinderGeometry(0.056, 0.044, 1, 10, 1);
  const calfGeo = new THREE.CylinderGeometry(0.042, 0.030, 1, 10, 1);
  const armGeo = new THREE.CylinderGeometry(0.036, 0.026, 1, 8, 1);
  const jointGeo = new THREE.SphereGeometry(0.042, 8, 8);

  const thighL = new THREE.Mesh(thighGeo, limbShellMat);
  const thighR = new THREE.Mesh(thighGeo, limbShellMat);
  const calfL = new THREE.Mesh(calfGeo, limbShellMat);
  const calfR = new THREE.Mesh(calfGeo, limbShellMat);
  const upperArmL = new THREE.Mesh(armGeo, limbShellMat);
  const upperArmR = new THREE.Mesh(armGeo, limbShellMat);
  const foreArmL = new THREE.Mesh(armGeo, limbShellMat);
  const foreArmR = new THREE.Mesh(armGeo, limbShellMat);
  const kneeJointL = new THREE.Mesh(jointGeo, wireMat);
  const kneeJointR = new THREE.Mesh(jointGeo, wireMat);

  thighL.name = 'PlayerProxy_ThighL';
  thighR.name = 'PlayerProxy_ThighR';
  calfL.name = 'PlayerProxy_CalfL';
  calfR.name = 'PlayerProxy_CalfR';
  upperArmL.name = 'PlayerProxy_UpperArmL';
  upperArmR.name = 'PlayerProxy_UpperArmR';
  foreArmL.name = 'PlayerProxy_ForeArmL';
  foreArmR.name = 'PlayerProxy_ForeArmR';
  kneeJointL.name = 'PlayerProxy_KneeL';
  kneeJointR.name = 'PlayerProxy_KneeR';

  group.add(
    thighL,
    thighR,
    calfL,
    calfR,
    upperArmL,
    upperArmR,
    foreArmL,
    foreArmR,
    kneeJointL,
    kneeJointR
  );

  // Small reachable target dots shown ONLY while dragging TA's hand in dual-person mode
  const dotsGroup = new THREE.Group();
  dotsGroup.name = 'PlayerProxy_ContactDots';
  dotsGroup.visible = false;

  const dotGeo = new THREE.SphereGeometry(0.022, 10, 8);
  const dotIds: PlayerMarkerDotId[] = [
    'player_palm_l',
    'player_palm_r',
    'player_wrist_l',
    'player_wrist_r',
    'player_shoulder_l',
    'player_shoulder_r',
    'player_chest',
    'player_waist',
  ];
  const dotMeshes = new Map<PlayerMarkerDotId, { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }>();
  for (const id of dotIds) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xfde68a,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const dotMesh = new THREE.Mesh(dotGeo, mat);
    dotMesh.name = `PlayerProxy_Dot_${id}`;
    dotsGroup.add(dotMesh);
    dotMeshes.set(id, { mesh: dotMesh, mat });
  }

  const haloGeo = new THREE.SphereGeometry(0.042, 12, 10);
  const selectedHaloMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const selectedHalo = new THREE.Mesh(haloGeo, selectedHaloMat);
  selectedHalo.name = 'PlayerProxy_SelectedHalo';
  selectedHalo.visible = false;
  dotsGroup.add(selectedHalo);

  const activeHaloMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const activeHalo = new THREE.Mesh(haloGeo, activeHaloMat);
  activeHalo.name = 'PlayerProxy_ActiveContactHalo';
  activeHalo.visible = false;
  dotsGroup.add(activeHalo);

  group.add(dotsGroup);

  group.traverse((obj) => {
    obj.raycast = () => {};
  });

  let latestJoints: PlayerProxyJoints | null = null;
  let dotsOverlayVisible = false;
  let selectedPointId: PlayerMarkerDotId | null = null;
  let activeContactId: PlayerMarkerDotId | null = null;

  const syncDotsPositionsAndStyle = () => {
    const canShow = group.visible && dotsOverlayVisible && Boolean(latestJoints);
    dotsGroup.visible = canShow;
    if (!canShow || !latestJoints) return;

    const coords: Record<PlayerMarkerDotId, THREE.Vector3> = {
      player_palm_l: latestJoints.leftPalm,
      player_palm_r: latestJoints.rightPalm,
      player_wrist_l: latestJoints.leftWrist,
      player_wrist_r: latestJoints.rightWrist,
      player_shoulder_l: latestJoints.leftShoulder,
      player_shoulder_r: latestJoints.rightShoulder,
      player_chest: latestJoints.chestCenter,
      player_waist: latestJoints.waistCenter,
    };

    for (const id of dotIds) {
      const entry = dotMeshes.get(id);
      if (!entry) continue;
      entry.mesh.position.copy(coords[id]);
      if (activeContactId === id) {
        entry.mat.color.setHex(0x6ee7b7);
        entry.mesh.scale.setScalar(1.32);
      } else if (selectedPointId === id) {
        entry.mat.color.setHex(0x7dd3fc);
        entry.mesh.scale.setScalar(1.22);
      } else {
        entry.mat.color.setHex(0xfde68a);
        entry.mesh.scale.setScalar(1.0);
      }
    }

    if (selectedPointId && coords[selectedPointId]) {
      selectedHalo.visible = true;
      selectedHalo.position.copy(coords[selectedPointId]);
    } else {
      selectedHalo.visible = false;
    }

    if (activeContactId && coords[activeContactId]) {
      activeHalo.visible = true;
      activeHalo.position.copy(coords[activeContactId]);
    } else {
      activeHalo.visible = false;
    }
  };

  const update = (state: PlayerReferenceState, overrideJoints?: PlayerProxyJoints | null) => {
    group.visible = state.intimateModeActive;
    if (!state.intimateModeActive) {
      latestJoints = null;
      dotsGroup.visible = false;
      return;
    }

    const joints = overrideJoints ?? buildDefaultPlayerProxyJoints(state, STUDIO_BED_SPEC);
    latestJoints = joints;
    placeLimbSegmentMesh(torsoMesh, joints.pelvisPos, joints.torsoTop);
    // Preserve torso quaternion orientation around pelvis/chest front
    torsoMesh.quaternion.copy(joints.pelvisQuat);
    pelvisMesh.position.copy(joints.pelvisPos);
    pelvisMesh.quaternion.copy(joints.pelvisQuat);

    headMesh.position.copy(joints.headCenter);
    const hUp = joints.headCenter.clone().sub(joints.torsoTop);
    const headAxis = hUp.lengthSq() > 1e-6 ? hUp.normalize() : new THREE.Vector3(0, 1, 0);
    headMesh.quaternion.copy(buildPelvisQuaternionFromDirs(headAxis, joints.headFrontDir));

    placeLimbSegmentMesh(thighL, joints.leftHip, joints.leftKnee);
    placeLimbSegmentMesh(thighR, joints.rightHip, joints.rightKnee);
    placeLimbSegmentMesh(calfL, joints.leftKnee, joints.leftAnkle);
    placeLimbSegmentMesh(calfR, joints.rightKnee, joints.rightAnkle);
    kneeJointL.position.copy(joints.leftKnee);
    kneeJointR.position.copy(joints.rightKnee);

    placeLimbSegmentMesh(upperArmL, joints.leftShoulder, joints.leftElbow);
    placeLimbSegmentMesh(upperArmR, joints.rightShoulder, joints.rightElbow);
    placeLimbSegmentMesh(foreArmL, joints.leftElbow, joints.leftWrist);
    placeLimbSegmentMesh(foreArmR, joints.rightElbow, joints.rightWrist);

    syncDotsPositionsAndStyle();
  };

  const setContactDotsOverlay = (
    visible: boolean,
    opts?: {
      selectedPointId?: PlayerMarkerDotId | null;
      activeContactId?: PlayerMarkerDotId | null;
    }
  ) => {
    dotsOverlayVisible = visible;
    if (opts && 'selectedPointId' in opts) {
      selectedPointId = opts.selectedPointId ?? null;
    }
    if (opts && 'activeContactId' in opts) {
      activeContactId = opts.activeContactId ?? null;
    }
    syncDotsPositionsAndStyle();
  };

  return {
    group,
    update,
    setContactDotsOverlay,
    getLatestJoints: () => (group.visible ? latestJoints : null),
    dispose: () => {
      disposeObject3DTree(group);
    },
  };
}

export interface ResolvedFullBodyPosePlan {
  lowerPose: LowerBodyPose;
  upperOrientation: UpperBodyOrientation;
  /** Optional explicit normalized hand target relative to live posed shoulder */
  leftHand?: ReachTargetNormalized | null;
  rightHand?: ReachTargetNormalized | null;
  /** Optional explicit normalized elbow pole/target relative to live posed shoulder */
  leftElbow?: ReachTargetNormalized | null;
  rightElbow?: ReachTargetNormalized | null;
  /** Keep-out anchor & 3D torso segment for anti-clipping with player (Root space) */
  playerExclusionCenterRoot?: THREE.Vector3 | null;
  playerExclusionCapsuleA?: THREE.Vector3 | null;
  playerExclusionCapsuleB?: THREE.Vector3 | null;
  playerExclusionRadius?: number;
  /** Articulated player skeleton joints matched to this two-person pose */
  playerProxyJoints?: PlayerProxyJoints | null;
  statusMessage?: string;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Builds an orthonormal pelvis quaternion in Root space from desired:
 * - `headDir`: pelvis -> head axis (body up)
 * - `frontDir`: chest/belly facing direction (anatomical +Z)
 * At standing rest: headDir=(0,1,0), frontDir=(0,0,1) => Identity quaternion.
 */
export function buildPelvisQuaternionFromDirs(
  headDir: THREE.Vector3,
  frontDir: THREE.Vector3
): THREE.Quaternion {
  const yAxis = headDir.clone().normalize();
  const zAxis = frontDir.clone().addScaledVector(yAxis, -frontDir.dot(yAxis));
  if (zAxis.lengthSq() < 1e-6) {
    zAxis.set(0, 1, 0);
    zAxis.addScaledVector(yAxis, -zAxis.dot(yAxis));
  }
  zAxis.normalize();
  const xAxis = new THREE.Vector3().crossVectors(yAxis, zAxis).normalize();
  const mat = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  return new THREE.Quaternion().setFromRotationMatrix(mat);
}

/**
 * Converts a Root-space world look direction relative to an arbitrary pelvis orientation
 * into torsoYaw/Pitch + headRelYaw/Pitch within anatomical limits.
 */
function solveLocalHeadLookAngles(
  pelvisQuat: THREE.Quaternion,
  pelvisPos: THREE.Vector3,
  targetWorldLookAtRoot: THREE.Vector3 | null,
  maxHeadRelYaw: number,
  minHeadPitch: number,
  maxHeadPitch: number
): { relYaw: number; relPitch: number } {
  if (!targetWorldLookAtRoot) return { relYaw: 0, relPitch: 0 };
  const headApprox = pelvisPos.clone().add(new THREE.Vector3(0, 0.62, 0).applyQuaternion(pelvisQuat));
  const dirWorld = targetWorldLookAtRoot.clone().sub(headApprox);
  if (dirWorld.lengthSq() < 1e-6) return { relYaw: 0, relPitch: 0 };
  dirWorld.normalize();

  const invPelvis = pelvisQuat.clone().invert();
  const dirLocal = dirWorld.applyQuaternion(invPelvis).normalize();
  const rawYaw = Math.atan2(dirLocal.x, dirLocal.z);
  const horiz = Math.hypot(dirLocal.x, dirLocal.z);
  const rawPitch = -Math.atan2(dirLocal.y, Math.max(0.08, horiz));
  return {
    relYaw: clamp(rawYaw, -maxHeadRelYaw, maxHeadRelYaw),
    relPitch: clamp(rawPitch, minHeadPitch, maxHeadPitch),
  };
}

/**
 * Computes foot ground/mattress position and knee pole hint for one lying leg,
 * respecting mattress support bounds (`y >= bed.mattressTopY + radius`) and bend/flare modifiers.
 */
function solveLyingLegPlacement(
  side: ArmSide,
  pelvisPos: THREE.Vector3,
  pelvisQuat: THREE.Quaternion,
  profile: ModelProfileConfig,
  bed: SceneBedSpec,
  defaultBend: number,
  defaultFlare: number,
  kneeOpt?: KneePoseTarget | null
): { footTargetPos: THREE.Vector3; kneeHintPos: THREE.Vector3 } {
  const lb = profile.lowerBody;
  const hipOffset = (side === 'left' ? lb.leftThighRest : lb.rightThighRest)
    .clone()
    .sub(lb.hipsRest);
  const hipWorld = pelvisPos.clone().add(hipOffset.applyQuaternion(pelvisQuat));

  const bodyDownAxis = new THREE.Vector3(0, -1, 0).applyQuaternion(pelvisQuat).normalize();
  const bodyFrontAxis = new THREE.Vector3(0, 0, 1).applyQuaternion(pelvisQuat).normalize();
  const bodyLeftAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(pelvisQuat).normalize();
  const sideSign = side === 'left' ? 1 : -1;

  // Custom explicit knee target overrides bend/flare naturally
  let bend = kneeOpt && kneeOpt !== null && kneeOpt.bend !== undefined
    ? clamp(kneeOpt.bend, 0, 1)
    : defaultBend;
  const flare = kneeOpt && kneeOpt !== null && kneeOpt.flare !== undefined
    ? clamp(kneeOpt.flare, -1, 1)
    : defaultFlare;

  let customTargetWorld: THREE.Vector3 | null = null;
  if (kneeOpt && kneeOpt.target) {
    // AI coords relative to pelvis/bed: +X = right (-X Root), +Y = up, +Z = forward
    customTargetWorld = new THREE.Vector3(
      pelvisPos.x - kneeOpt.target.x,
      Math.max(bed.mattressTopY + 0.055, pelvisPos.y + kneeOpt.target.y),
      pelvisPos.z + kneeOpt.target.z
    );
    if (kneeOpt.bend === undefined) {
      bend = Math.max(bend, 0.55);
    }
  }

  const isProneOrientation = bodyFrontAxis.y < -0.35;
  const isFlatProne = isProneOrientation && hipWorld.y < bed.mattressTopY + 0.14;

  // Straight extension is 0.975 * totalLegLength; in flat prone, flexing the knee lifts the lower leg upward off the bed
  const legScale = isFlatProne
    ? bend <= 0.12
      ? 0.985 - bend * 0.15
      : 0.96 - bend * 0.28
    : 0.96 - bend * 0.36;
  const ankleDist = lb.totalLegLength * clamp(legScale, 0.52, 0.985);

  // Direction along mattress from hip toward ankle
  const legDir = bodyDownAxis
    .clone()
    .addScaledVector(bodyLeftAxis, sideSign * (0.04 + flare * 0.14))
    .addScaledVector(bodyFrontAxis, isFlatProne ? -bend * 0.22 : bend * 0.16)
    .normalize();

  const rawAnkle = hipWorld.clone().addScaledVector(legDir, ankleDist);
  if (isFlatProne && bend > 0.12) {
    rawAnkle.y = Math.max(rawAnkle.y, bed.mattressTopY + 0.05 + (bend - 0.12) * 0.36);
  }
  // Clamp ankle onto safe mattress height & bounds so heel/calf touches y=mattressTopY cleanly
  const minAnkleY = bed.mattressTopY + 0.044;
  if (
    rawAnkle.x >= bed.bedMinX - 0.02 &&
    rawAnkle.x <= bed.bedMaxX + 0.02 &&
    rawAnkle.z >= bed.bedMinZ - 0.02 &&
    rawAnkle.z <= bed.bedMaxZ + 0.04
  ) {
    rawAnkle.y = Math.max(rawAnkle.y, minAnkleY);
  }
  rawAnkle.x = clamp(rawAnkle.x, bed.bedMinX + 0.05, bed.bedMaxX - 0.05);
  rawAnkle.z = clamp(rawAnkle.z, bed.bedMinZ + 0.08, bed.bedMaxZ - 0.04);

  // Notice solveLegChain adds `soleOffsetY` to `footGroundPos.y`!
  const footTargetPos = new THREE.Vector3(
    rawAnkle.x,
    rawAnkle.y - lb.soleOffsetY,
    rawAnkle.z
  );

  let kneeHintPos: THREE.Vector3;
  if (customTargetWorld) {
    kneeHintPos = customTargetWorld;
  } else {
    const midLeg = hipWorld.clone().lerp(rawAnkle, 0.48);
    if (isFlatProne) {
      // Flat prone: knee rests on mattress surface and splays gently outward without diving below mattressTopY
      kneeHintPos = midLeg
        .clone()
        .addScaledVector(bodyLeftAxis, sideSign * (0.04 + flare * 0.24));
      kneeHintPos.y = Math.max(bed.mattressTopY + 0.068, midLeg.y + 0.015);
    } else {
      // Supine / side-lying / high-kneeling: knee pops toward anatomical anterior axis
      const poleDir = bodyFrontAxis
        .clone()
        .addScaledVector(bodyLeftAxis, sideSign * (0.10 + flare * 0.48))
        .normalize();
      const kneePop = 0.08 + bend * 0.24;
      kneeHintPos = midLeg.addScaledVector(poleDir, kneePop);
      kneeHintPos.y = Math.max(bed.mattressTopY + 0.055, kneeHintPos.y);
    }
  }

  return { footTargetPos, kneeHintPos };
}

/**
 * Evaluates a single-person bed posture (`bed_edge`, `supine`, `left_side`, `right_side`, `prone`, `half_recline`)
 * against current live posture & bed bounds. Refuses cleanly when standing too far away or seated on stool.
 */
export function evaluateLieOnBed(
  action: LieAction,
  bed: SceneBedSpec,
  profile: ModelProfileConfig,
  currentLowerPose: LowerBodyPose,
  currentPostureMode: 'standing' | 'seated' | 'bed_edge' | 'lying'
): { ok: true; plan: ResolvedFullBodyPosePlan } | { ok: false; reason: string } {
  const lb = profile.lowerBody;
  const ub = profile.upperBody;
  const isFemale = profile.bodyType === 'female';

  if (currentPostureMode === 'seated') {
    return {
      ok: false,
      reason: '当前正坐在凳子上，请先站起来再到床边',
    };
  }

  if (currentPostureMode === 'standing') {
    const midFootX = (currentLowerPose.leftFootPos.x + currentLowerPose.rightFootPos.x) * 0.5;
    const midFootZ = (currentLowerPose.leftFootPos.z + currentLowerPose.rightFootPos.z) * 0.5;
    if (midFootX < -0.09 || midFootX > bed.bedMinX + 0.16 || Math.abs(midFootZ) > 0.48) {
      return {
        ok: false,
        reason: '当前离床太远，够不到床沿，已保持站立（不瞬移）',
      };
    }
  }

  // Posture 1: Sit on the near bed edge (facing -X out into the room, feet resting on floor y=0)
  if (action.posture === 'bed_edge') {
    const pelvisY = bed.mattressTopY + lb.hipsSeatOffsetY;
    const pelvisPos = new THREE.Vector3(bed.bedMinX + 0.135, pelvisY, 0.0);
    const pelvisQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(THREE.MathUtils.degToRad(4.5), -Math.PI / 2, 0, 'YXZ')
    );

    const leftFootPos = new THREE.Vector3(bed.bedMinX - 0.145, 0, 0.088);
    const rightFootPos = new THREE.Vector3(bed.bedMinX - 0.145, 0, -0.088);

    const torsoYaw = 0;
    const torsoPitch = action.torsoPitchOffset ?? 0.03;
    let headRelYaw = 0;
    let headRelPitch = 0;
    if (action.headLookAt) {
      const targetWorld = new THREE.Vector3(
        pelvisPos.x - action.headLookAt.x,
        pelvisPos.y + 0.55 + action.headLookAt.y,
        pelvisPos.z + action.headLookAt.z
      );
      const solvedHead = solveLocalHeadLookAngles(
        pelvisQuat,
        pelvisPos,
        targetWorld,
        ub.maxHeadRelYawRad,
        ub.minHeadPitchRad,
        ub.maxHeadPitchRad
      );
      headRelYaw = solvedHead.relYaw;
      headRelPitch = solvedHead.relPitch;
    }

    return {
      ok: true,
      plan: {
        lowerPose: {
          pelvisPos,
          pelvisPitch: THREE.MathUtils.degToRad(4.5),
          pelvisQuat,
          leftFootPos,
          rightFootPos,
          postureMode: 'bed_edge',
        },
        upperOrientation: {
          torsoYaw,
          torsoPitch,
          torsoRoll: 0,
          headRelYaw,
          headRelPitch,
        },
        leftHand: action.leftHand,
        rightHand: action.rightHand,
        leftElbow: action.leftElbow,
        rightElbow: action.rightElbow,
      },
    };
  }

  // Lying postures on the mattress (`supine`, `left_side`, `right_side`, `prone`, `half_recline`)
  const defaultBedX = clamp(bed.bedMinX + 0.38, bed.bedMinX + 0.24, bed.bedMaxX - 0.24);
  const liePelvisZ = clamp(bed.centerZ + 0.08, bed.bedMinZ + 0.72, bed.bedMaxZ - 0.78);

  let pelvisPos = new THREE.Vector3(defaultBedX, bed.mattressTopY + 0.088, liePelvisZ);
  let headDir = new THREE.Vector3(0, 0, -1);
  let frontDir = new THREE.Vector3(0, 1, 0);
  let torsoYaw = 0;
  let torsoPitch = action.torsoPitchOffset ?? -0.03;
  let torsoRoll = 0;
  let headRelYaw = 0;
  let headRelPitch = 0;

  let defLeftBend = 0.06;
  let defRightBend = 0.06;
  let defLeftFlare = 0.14;
  let defRightFlare = 0.14;

  // Default relaxed arms in shoulder-relative AI coords (+X = charRight, +Y = charUp/head, +Z = charFront)
  let defLeftHand: ReachTargetNormalized | null | undefined = { x: -0.26, y: -0.78, z: 0.08 };
  let defRightHand: ReachTargetNormalized | null | undefined = { x: 0.26, y: -0.78, z: 0.08 };
  let defLeftElbow: ReachTargetNormalized | null | undefined = { x: -0.32, y: -0.38, z: -0.02 };
  let defRightElbow: ReachTargetNormalized | null | undefined = { x: 0.32, y: -0.38, z: -0.02 };

  if (action.posture === 'supine') {
    pelvisPos.set(defaultBedX, bed.mattressTopY + 0.088, liePelvisZ);
    headDir.set(0, 0, -1);
    frontDir.set(0, 1, 0);
    torsoPitch = action.torsoPitchOffset ?? -0.03;
    headRelPitch = 0.08;
    defLeftHand = { x: -0.26, y: -0.78, z: 0.06 };
    defRightHand = { x: 0.26, y: -0.78, z: 0.06 };
  } else if (action.posture === 'left_side') {
    const latH = isFemale ? 0.148 : 0.150;
    pelvisPos.set(defaultBedX, bed.mattressTopY + latH, liePelvisZ);
    headDir.set(0, 0.095, -0.995).normalize();
    frontDir.set(0.88, 0.475, 0).normalize(); // left hip & shoulder supported on mattress, chest turns comfortably open
    torsoPitch = action.torsoPitchOffset ?? 0.04;
    torsoRoll = 0.05;
    defLeftBend = 0.16;
    defRightBend = 0.58;
    defLeftFlare = 0.06;
    defRightFlare = 0.18;
    // Bottom (left) arm slides forward along pillow/mattress; top (right) arm drapes naturally onto flank/mattress
    defLeftHand = { x: -0.08, y: 0.22, z: 0.54 };
    defLeftElbow = { x: -0.04, y: 0.04, z: 0.36 };
    defRightHand = { x: -0.34, y: -0.44, z: 0.36 };
    defRightElbow = { x: -0.16, y: -0.22, z: 0.20 };
  } else if (action.posture === 'right_side') {
    const latH = isFemale ? 0.148 : 0.150;
    pelvisPos.set(defaultBedX, bed.mattressTopY + latH, liePelvisZ);
    headDir.set(0, 0.095, -0.995).normalize();
    frontDir.set(-0.88, 0.475, 0).normalize(); // right hip & shoulder supported on mattress, chest turns toward room
    torsoPitch = action.torsoPitchOffset ?? 0.04;
    torsoRoll = -0.05;
    defLeftBend = 0.58;
    defRightBend = 0.16;
    defLeftFlare = 0.18;
    defRightFlare = 0.06;
    defRightHand = { x: 0.08, y: 0.22, z: 0.54 };
    defRightElbow = { x: 0.04, y: 0.04, z: 0.36 };
    defLeftHand = { x: 0.34, y: -0.44, z: 0.36 };
    defLeftElbow = { x: 0.16, y: -0.22, z: 0.20 };
  } else if (action.posture === 'prone') {
    pelvisPos.set(defaultBedX, bed.mattressTopY + 0.095, liePelvisZ);
    headDir.set(0, 0.05, -0.998).normalize();
    frontDir.set(0, -1, 0);
    torsoPitch = action.torsoPitchOffset ?? -0.06;
    // Turn head softly to side so face rests comfortably on pillow rather than nose-down
    headRelYaw = THREE.MathUtils.degToRad(36);
    headRelPitch = -0.12;
    defLeftBend = 0.03;
    defRightBend = 0.03;
    defLeftFlare = 0.10;
    defRightFlare = 0.10;
    defLeftHand = { x: -0.34, y: 0.36, z: 0.08 };
    defLeftElbow = { x: -0.44, y: 0.02, z: -0.02 };
    defRightHand = { x: 0.34, y: 0.36, z: 0.08 };
    defRightElbow = { x: 0.44, y: 0.02, z: -0.02 };
  } else if (action.posture === 'half_recline') {
    const supportArm: ArmSide = action.supportArm ?? 'left';
    const propSign = supportArm === 'left' ? -1 : 1; // AI X: left = -, right = +
    pelvisPos.set(defaultBedX, bed.mattressTopY + 0.092, liePelvisZ + 0.06);
    headDir.set(0, 0.62, -0.78).normalize();
    frontDir.set(propSign * -0.10, 0.78, 0.62).normalize();
    torsoPitch = action.torsoPitchOffset ?? 0.12;
    torsoYaw = propSign * 0.10;
    headRelYaw = -propSign * 0.12;
    headRelPitch = 0.18;
    defLeftBend = supportArm === 'left' ? 0.18 : 0.48;
    defRightBend = supportArm === 'right' ? 0.18 : 0.48;
    defLeftFlare = 0.20;
    defRightFlare = 0.20;

    if (supportArm === 'left') {
      // Left arm props back onto mattress, right arm rests loosely forward on lap/mattress
      defLeftHand = { x: -0.36, y: -0.58, z: -0.46 };
      defLeftElbow = { x: -0.44, y: -0.34, z: -0.34 };
      defRightHand = { x: 0.24, y: -0.62, z: 0.36 };
      defRightElbow = { x: 0.30, y: -0.36, z: 0.08 };
    } else {
      // Right arm props back onto mattress, left arm rests forward
      defRightHand = { x: 0.36, y: -0.58, z: -0.46 };
      defRightElbow = { x: 0.44, y: -0.34, z: -0.34 };
      defLeftHand = { x: -0.24, y: -0.62, z: 0.36 };
      defLeftElbow = { x: -0.30, y: -0.36, z: 0.08 };
    }
  }

  const pelvisQuat = buildPelvisQuaternionFromDirs(headDir, frontDir);

  if (action.headLookAt) {
    const targetWorld = new THREE.Vector3(
      pelvisPos.x - action.headLookAt.x,
      Math.max(bed.mattressTopY + 0.08, pelvisPos.y + action.headLookAt.y),
      pelvisPos.z + action.headLookAt.z
    );
    const solvedHead = solveLocalHeadLookAngles(
      pelvisQuat,
      pelvisPos,
      targetWorld,
      ub.maxHeadRelYawRad,
      ub.minHeadPitchRad,
      ub.maxHeadPitchRad
    );
    headRelYaw = solvedHead.relYaw;
    headRelPitch = solvedHead.relPitch;
  }

  const leftLeg = solveLyingLegPlacement(
    'left',
    pelvisPos,
    pelvisQuat,
    profile,
    bed,
    defLeftBend,
    defLeftFlare,
    action.leftKnee
  );
  const rightLeg = solveLyingLegPlacement(
    'right',
    pelvisPos,
    pelvisQuat,
    profile,
    bed,
    defRightBend,
    defRightFlare,
    action.rightKnee
  );

  return {
    ok: true,
    plan: {
      lowerPose: {
        pelvisPos,
        pelvisPitch: 0,
        pelvisQuat,
        leftFootPos: leftLeg.footTargetPos,
        rightFootPos: rightLeg.footTargetPos,
        leftKneeHint: leftLeg.kneeHintPos,
        rightKneeHint: rightLeg.kneeHintPos,
        postureMode: 'lying',
      },
      upperOrientation: {
        torsoYaw,
        torsoPitch,
        torsoRoll,
        headRelYaw,
        headRelPitch,
      },
      leftHand: action.leftHand !== undefined ? action.leftHand : defLeftHand,
      rightHand: action.rightHand !== undefined ? action.rightHand : defRightHand,
      leftElbow: action.leftElbow !== undefined ? action.leftElbow : defLeftElbow,
      rightElbow: action.rightElbow !== undefined ? action.rightElbow : defRightElbow,
    },
  };
}

/**
 * Computes exact kneeling leg placement where the knee rests grounded on `bed.mattressTopY + 0.048`
 * and the shin/ankle trail along the mattress behind the knee without hyperextending or crossing legs.
 */
function solveKneelingLegPlacement(
  side: ArmSide,
  pelvisPos: THREE.Vector3,
  pelvisQuat: THREE.Quaternion,
  profile: ModelProfileConfig,
  bed: SceneBedSpec,
  kneeForwardHoriz: THREE.Vector3,
  shinBackHoriz: THREE.Vector3,
  kneeForwardReach: number,
  kneeSpreadFromCenter: number,
  kneeOpt?: KneePoseTarget | null
): {
  hipWorld: THREE.Vector3;
  kneeWorld: THREE.Vector3;
  ankleWorld: THREE.Vector3;
  footTargetPos: THREE.Vector3;
  kneeHintPos: THREE.Vector3;
} {
  const lb = profile.lowerBody;
  const hipOffset = (side === 'left' ? lb.leftThighRest : lb.rightThighRest)
    .clone()
    .sub(lb.hipsRest);
  const hipWorld = pelvisPos.clone().add(hipOffset.applyQuaternion(pelvisQuat));

  const bodyLeft = new THREE.Vector3(1, 0, 0).applyQuaternion(pelvisQuat);
  bodyLeft.y = 0;
  if (bodyLeft.lengthSq() < 1e-5) {
    bodyLeft.set(0, 1, 0).cross(kneeForwardHoriz).negate();
  }
  bodyLeft.normalize();

  const sideSign = side === 'left' ? 1 : -1;
  const extraFlare = kneeOpt?.flare !== undefined ? clamp(kneeOpt.flare, -0.5, 0.8) * 0.06 : 0;
  const extraBend = kneeOpt?.bend !== undefined ? clamp(kneeOpt.bend, 0, 1) * 0.04 : 0;

  const kneeY = bed.mattressTopY + 0.048;
  const L1 = lb.thighLength;
  const L2 = lb.calfLength;
  const vertDrop = Math.max(0.04, hipWorld.y - kneeY);
  const exactKneeHoriz = Math.sqrt(Math.max(0.004, L1 * L1 - vertDrop * vertDrop));

  // Target horizontal knee offset relative to pelvis center
  const desiredKneeWorld = pelvisPos
    .clone()
    .addScaledVector(kneeForwardHoriz, Math.max(0.02, kneeForwardReach - extraBend))
    .addScaledVector(bodyLeft, sideSign * (kneeSpreadFromCenter + extraFlare));
  desiredKneeWorld.y = kneeY;

  if (kneeOpt?.target) {
    desiredKneeWorld.set(
      pelvisPos.x - kneeOpt.target.x,
      Math.max(kneeY, pelvisPos.y + kneeOpt.target.y),
      pelvisPos.z + kneeOpt.target.z
    );
  }

  // Project horizontal knee offset onto the exact L1 sphere-intersection circle around live hip socket
  let hkHorizX = desiredKneeWorld.x - hipWorld.x;
  let hkHorizZ = desiredKneeWorld.z - hipWorld.z;
  let hkHorizLen = Math.hypot(hkHorizX, hkHorizZ);
  if (hkHorizLen < 1e-4) {
    hkHorizX = kneeForwardHoriz.x * 0.8 + bodyLeft.x * sideSign * 0.6;
    hkHorizZ = kneeForwardHoriz.z * 0.8 + bodyLeft.z * sideSign * 0.6;
    hkHorizLen = Math.hypot(hkHorizX, hkHorizZ);
  }
  if (hkHorizLen > 1e-5) {
    const sc = exactKneeHoriz / hkHorizLen;
    desiredKneeWorld.x = hipWorld.x + hkHorizX * sc;
    desiredKneeWorld.z = hipWorld.z + hkHorizZ * sc;
  }

  desiredKneeWorld.x = clamp(desiredKneeWorld.x, bed.bedMinX + 0.055, bed.bedMaxX - 0.055);
  desiredKneeWorld.z = clamp(desiredKneeWorld.z, bed.bedMinZ + 0.08, bed.bedMaxZ - 0.14);

  // Shin stretches along mattress toward ankle behind knee
  const rawAnkle = desiredKneeWorld
    .clone()
    .addScaledVector(shinBackHoriz, L2 * 0.96)
    .addScaledVector(bodyLeft, sideSign * -0.02);
  rawAnkle.y = bed.mattressTopY + 0.046;
  rawAnkle.x = clamp(rawAnkle.x, bed.bedMinX + 0.05, bed.bedMaxX - 0.05);
  rawAnkle.z = clamp(rawAnkle.z, bed.bedMinZ + 0.06, bed.bedMaxZ - 0.04);

  // Keep total hip->ankle distance cleanly within [0.44 * L, 0.985 * L]
  const minDist = lb.totalLegLength * 0.44;
  const curDist = hipWorld.distanceTo(rawAnkle);
  if (curDist < minDist) {
    rawAnkle.addScaledVector(shinBackHoriz, minDist - curDist);
    rawAnkle.x = clamp(rawAnkle.x, bed.bedMinX + 0.05, bed.bedMaxX - 0.05);
    rawAnkle.z = clamp(rawAnkle.z, bed.bedMinZ + 0.06, bed.bedMaxZ - 0.04);
  }

  // Orthogonalize knee pole vector away from hip->ankle chord so two-bone IK hits desiredKneeWorld cleanly
  const chord = rawAnkle.clone().sub(hipWorld);
  const chordLenSq = Math.max(1e-6, chord.lengthSq());
  const tProj = clamp(desiredKneeWorld.clone().sub(hipWorld).dot(chord) / chordLenSq, 0, 1);
  const closestOnChord = hipWorld.clone().addScaledVector(chord, tProj);
  const polePush = desiredKneeWorld.clone().sub(closestOnChord);
  const kneeHintPos =
    polePush.lengthSq() > 1e-5
      ? desiredKneeWorld.clone().addScaledVector(polePush.normalize(), 0.12)
      : desiredKneeWorld.clone();

  return {
    hipWorld,
    kneeWorld: desiredKneeWorld,
    ankleWorld: rawAnkle,
    footTargetPos: new THREE.Vector3(rawAnkle.x, rawAnkle.y - lb.soleOffsetY, rawAnkle.z),
    kneeHintPos,
  };
}

function buildPlayerProxyJointsFromSetup(opts: {
  pelvisPos: THREE.Vector3;
  headDir: THREE.Vector3;
  frontDir: THREE.Vector3;
  torsoPitch: number;
  leftHip?: THREE.Vector3;
  leftKnee: THREE.Vector3;
  leftAnkle: THREE.Vector3;
  rightHip?: THREE.Vector3;
  rightKnee: THREE.Vector3;
  rightAnkle: THREE.Vector3;
  leftHandWorld?: THREE.Vector3;
  rightHandWorld?: THREE.Vector3;
  leftElbowWorld?: THREE.Vector3;
  rightElbowWorld?: THREE.Vector3;
}): PlayerProxyJoints {
  const pelvisQuat = buildPelvisQuaternionFromDirs(opts.headDir, opts.frontDir);
  const pitchQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(opts.torsoPitch, 0, 0, 'YXZ'));
  const chestQuat = pelvisQuat.clone().multiply(pitchQ);

  const upChest = new THREE.Vector3(0, 1, 0).applyQuaternion(chestQuat).normalize();
  const frontChest = new THREE.Vector3(0, 0, 1).applyQuaternion(chestQuat).normalize();
  const leftChest = new THREE.Vector3(1, 0, 0).applyQuaternion(chestQuat).normalize();
  const leftPelvis = new THREE.Vector3(1, 0, 0).applyQuaternion(pelvisQuat).normalize();

  const torsoTop = opts.pelvisPos.clone().addScaledVector(upChest, 0.42);
  const headCenter = torsoTop.clone().addScaledVector(upChest, 0.23);

  const leftHip = opts.leftHip ?? opts.pelvisPos.clone().addScaledVector(leftPelvis, 0.085);
  const rightHip = opts.rightHip ?? opts.pelvisPos.clone().addScaledVector(leftPelvis, -0.085);

  const leftShoulder = torsoTop.clone().addScaledVector(leftChest, 0.16);
  const rightShoulder = torsoTop.clone().addScaledVector(leftChest, -0.16);

  const leftWrist =
    opts.leftHandWorld ??
    leftShoulder.clone().addScaledVector(upChest, -0.34).addScaledVector(frontChest, 0.10).addScaledVector(leftChest, 0.06);
  const rightWrist =
    opts.rightHandWorld ??
    rightShoulder.clone().addScaledVector(upChest, -0.34).addScaledVector(frontChest, 0.10).addScaledVector(leftChest, -0.06);

  const leftElbow =
    opts.leftElbowWorld ??
    leftShoulder.clone().lerp(leftWrist, 0.5).addScaledVector(leftChest, 0.06).addScaledVector(frontChest, -0.04);
  const rightElbow =
    opts.rightElbowWorld ??
    rightShoulder.clone().lerp(rightWrist, 0.5).addScaledVector(leftChest, -0.06).addScaledVector(frontChest, -0.04);

  const chestCenter = opts.pelvisPos
    .clone()
    .lerp(torsoTop, 0.72)
    .addScaledVector(frontChest, 0.068);
  const waistCenter = opts.pelvisPos
    .clone()
    .lerp(torsoTop, 0.28)
    .addScaledVector(frontChest, 0.058);

  const lForeDir = leftWrist.clone().sub(leftElbow);
  if (lForeDir.lengthSq() < 1e-6) lForeDir.copy(upChest).negate();
  else lForeDir.normalize();
  const leftPalm = leftWrist.clone().addScaledVector(lForeDir, 0.052);

  const rForeDir = rightWrist.clone().sub(rightElbow);
  if (rForeDir.lengthSq() < 1e-6) rForeDir.copy(upChest).negate();
  else rForeDir.normalize();
  const rightPalm = rightWrist.clone().addScaledVector(rForeDir, 0.052);

  return {
    pelvisPos: opts.pelvisPos.clone(),
    pelvisQuat: chestQuat,
    torsoTop,
    headCenter,
    headFrontDir: frontChest,
    chestCenter,
    waistCenter,
    leftHip,
    leftKnee: opts.leftKnee.clone(),
    leftAnkle: opts.leftAnkle.clone(),
    rightHip,
    rightKnee: opts.rightKnee.clone(),
    rightAnkle: opts.rightAnkle.clone(),
    leftShoulder,
    leftElbow,
    leftWrist,
    leftPalm,
    rightShoulder,
    rightElbow,
    rightWrist,
    rightPalm,
  };
}

/**
 * Computes default 3D silhouette joints from standalone `PlayerReferenceState`
 * whenever no active two-person pose override is driving the player proxy.
 */
export function buildDefaultPlayerProxyJoints(
  state: PlayerReferenceState,
  bed: SceneBedSpec = STUDIO_BED_SPEC
): PlayerProxyJoints {
  const pRoot = new THREE.Vector3(-state.position.x, state.position.y, state.position.z);
  const pHeadHoriz = new THREE.Vector3(0, 0, -1)
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), state.facingYawRad)
    .normalize();
  const pLatLeft = new THREE.Vector3(1, 0, 0)
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), state.facingYawRad)
    .normalize();

  let headDir = pHeadHoriz.clone();
  let frontDir = new THREE.Vector3(0, 1, 0);
  if (state.posture === 'lying_side_left') {
    headDir.add(new THREE.Vector3(0, 0.095, 0)).normalize();
    frontDir.copy(pLatLeft).multiplyScalar(0.88).add(new THREE.Vector3(0, 0.475, 0)).normalize();
  } else if (state.posture === 'lying_side_right') {
    headDir.add(new THREE.Vector3(0, 0.095, 0)).normalize();
    frontDir.copy(pLatLeft).multiplyScalar(-0.88).add(new THREE.Vector3(0, 0.475, 0)).normalize();
  } else if (state.posture === 'lying_prone') {
    frontDir.set(0, -1, 0);
  } else if (state.posture === 'standing') {
    headDir.set(0, 1, 0);
    frontDir.copy(pHeadHoriz);
  }

  const lHip = pRoot.clone().addScaledVector(pLatLeft, 0.08);
  const rHip = pRoot.clone().addScaledVector(pLatLeft, -0.08);
  const legDown =
    state.posture === 'standing'
      ? new THREE.Vector3(0, -1, 0)
      : pHeadHoriz.clone().negate();
  const kneeH = state.posture === 'standing' ? pRoot.y - 0.40 : Math.max(bed.mattressTopY + 0.05, pRoot.y);
  const ankH = state.posture === 'standing' ? 0.05 : Math.max(bed.mattressTopY + 0.048, pRoot.y);

  const lKnee = lHip.clone().addScaledVector(legDown, 0.39).addScaledVector(pLatLeft, 0.03);
  const rKnee = rHip.clone().addScaledVector(legDown, 0.39).addScaledVector(pLatLeft, -0.03);
  lKnee.y = kneeH;
  rKnee.y = kneeH;
  const lAnk = lKnee.clone().addScaledVector(legDown, 0.37);
  const rAnk = rKnee.clone().addScaledVector(legDown, 0.37);
  lAnk.y = ankH;
  rAnk.y = ankH;

  let leftHandWorld: THREE.Vector3 | undefined;
  let rightHandWorld: THREE.Vector3 | undefined;
  if (state.posture === 'standing') {
    const pelvQuat = buildPelvisQuaternionFromDirs(headDir, frontDir);
    const leftSide = new THREE.Vector3(1, 0, 0).applyQuaternion(pelvQuat).normalize();
    const fwdAxis = new THREE.Vector3(0, 0, 1).applyQuaternion(pelvQuat).normalize();
    const upAxis = new THREE.Vector3(0, 1, 0).applyQuaternion(pelvQuat).normalize();
    leftHandWorld = pRoot
      .clone()
      .addScaledVector(upAxis, 0.14)
      .addScaledVector(fwdAxis, 0.14)
      .addScaledVector(leftSide, 0.20);
    rightHandWorld = pRoot
      .clone()
      .addScaledVector(upAxis, 0.14)
      .addScaledVector(fwdAxis, 0.14)
      .addScaledVector(leftSide, -0.20);
  }

  return buildPlayerProxyJointsFromSetup({
    pelvisPos: pRoot,
    headDir,
    frontDir,
    torsoPitch: 0,
    leftHip: lHip,
    leftKnee: lKnee,
    leftAnkle: lAnk,
    rightHip: rHip,
    rightKnee: rKnee,
    rightAnkle: rAnk,
    leftHandWorld,
    rightHandWorld,
  });
}

/**
 * Evaluates a two-person relative intimate pose anchored around the independent `PlayerReferenceState`.
 * Supports all 5 explicit adult postures (`missionary`, `cowgirl`, `reverse_cowgirl`, `doggy`, `spooning`)
 * plus compatible base layouts, with bidirectional role switching (`ta_over`/`ta_under`, `ta_front`/`ta_back`)
 * and zero body-type hardcoding.
 */
export function evaluateIntimatePose(
  action: IntimateAction,
  playerState: PlayerReferenceState,
  bed: SceneBedSpec,
  profile: ModelProfileConfig,
  currentLowerPose: LowerBodyPose,
  currentPostureMode: 'standing' | 'seated' | 'bed_edge' | 'lying'
): { ok: true; plan: ResolvedFullBodyPosePlan } | { ok: false; reason: string } {
  if (!playerState.intimateModeActive) {
    return {
      ok: false,
      reason: '需先手动开启「进入双人亲密」模式后才能执行亲密摆位',
    };
  }

  if (currentPostureMode === 'seated') {
    return {
      ok: false,
      reason: '当前正坐在凳子上，请先站起并靠近床边',
    };
  }

  if (currentPostureMode === 'standing') {
    const midFootX = (currentLowerPose.leftFootPos.x + currentLowerPose.rightFootPos.x) * 0.5;
    const midFootZ = (currentLowerPose.leftFootPos.z + currentLowerPose.rightFootPos.z) * 0.5;
    if (midFootX < -0.09 || midFootX > bed.bedMinX + 0.16 || Math.abs(midFootZ) > 0.48) {
      return {
        ok: false,
        reason: '当前离床太远，请先回到床边再摆双人姿势（不瞬移）',
      };
    }
  }

  const effectivePos = action.playerRef?.position ?? playerState.position;
  const effectiveRelH =
    action.relativeHeight ?? action.playerRef?.relativeHeight ?? playerState.relativeHeight;
  const effectiveYaw = action.playerRef?.facingYawRad ?? playerState.facingYawRad;
  const isFemale = profile.bodyType === 'female';
  const ub = profile.upperBody;
  const lb = profile.lowerBody;

  // Convert player's AI position into Root space: Root X = -AI X
  const playerRoot = new THREE.Vector3(-effectivePos.x, effectivePos.y, effectivePos.z);

  // Verify player spatial reference lies within or adjacent to the bed
  if (
    playerRoot.x < bed.bedMinX - 0.08 ||
    playerRoot.x > bed.bedMaxX + 0.08 ||
    playerRoot.z < bed.bedMinZ - 0.10 ||
    playerRoot.z > bed.bedMaxZ + 0.10
  ) {
    return {
      ok: false,
      reason: '玩家参照位置超出床面范围，已保留原姿势（不穿床、不瞬移）',
    };
  }

  // Compute player's body axes in Root horizontal plane (yaw=0 -> head toward -Z, feet toward +Z)
  const pHeadHoriz = new THREE.Vector3(0, 0, -1)
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), effectiveYaw)
    .normalize();
  const pFootHoriz = pHeadHoriz.clone().negate();
  const pLatLeft = new THREE.Vector3(1, 0, 0)
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), effectiveYaw)
    .normalize();

  const safeMinX = bed.bedMinX + 0.15;
  const safeMaxX = bed.bedMaxX - 0.15;
  const safeMinZ = bed.bedMinZ + 0.56;
  const safeMaxZ = bed.bedMaxZ - 0.58;

  let pelvisPos = new THREE.Vector3();
  let headDir = pHeadHoriz.clone();
  let frontDir = new THREE.Vector3(0, 1, 0);
  let torsoYaw = 0;
  let torsoPitch = 0;
  let torsoRoll = 0;
  let defLeftBend = 0.12;
  let defRightBend = 0.12;
  let defLeftFlare = 0.14;
  let defRightFlare = 0.14;
  let defLeftHand: ReachTargetNormalized | null | undefined = { x: -0.26, y: -0.72, z: 0.10 };
  let defRightHand: ReachTargetNormalized | null | undefined = { x: 0.26, y: -0.72, z: 0.10 };
  let defLeftElbow: ReachTargetNormalized | null | undefined = { x: -0.32, y: -0.35, z: -0.02 };
  let defRightElbow: ReachTargetNormalized | null | undefined = { x: 0.32, y: -0.35, z: -0.02 };

  // Kneeling override parameters (for cowgirl, reverse_cowgirl, doggy)
  let useKneelingLegs = false;
  let kneelForwardDir = pHeadHoriz.clone();
  let kneelShinBackDir = pFootHoriz.clone();
  let kneelForwardReach = 0.20;
  let kneelSpread = 0.19;

  // Player proxy joints & 3D torso keep-out capsule
  let playerProxyJoints: PlayerProxyJoints | null = null;
  let exclusionRadius = 0.14;
  let exclusionCapsuleA: THREE.Vector3 | null = null;
  let exclusionCapsuleB: THREE.Vector3 | null = null;

  const pickLateralSide = (spacing: number, pref?: 'auto' | ArmSide): number => {
    const optNeg = playerRoot.clone().addScaledVector(pLatLeft, -spacing);
    const optPos = playerRoot.clone().addScaledVector(pLatLeft, spacing);
    const negIn = optNeg.x >= safeMinX && optNeg.x <= safeMaxX;
    const posIn = optPos.x >= safeMinX && optPos.x <= safeMaxX;
    if (pref === 'right' && negIn) return -1;
    if (pref === 'left' && posIn) return 1;
    if (negIn && posIn) {
      return Math.abs(optNeg.x - bed.centerX) <= Math.abs(optPos.x - bed.centerX) ? -1 : 1;
    }
    if (negIn) return -1;
    if (posIn) return 1;
    const availNeg = Math.max(0, playerRoot.x - safeMinX);
    const availPos = Math.max(0, safeMaxX - playerRoot.x);
    return availNeg >= availPos ? -1 : 1;
  };

  const normalizeOverUnderRole = (r?: IntimateRole): 'ta_over' | 'ta_under' => {
    if (r === 'ta_under' || r === 'ta_back') return 'ta_under';
    if (r === 'ta_over' || r === 'ta_front') return 'ta_over';
    return effectiveRelH > 0.14 ? 'ta_under' : 'ta_over';
  };

  const normalizeFrontBackRole = (r?: IntimateRole, def: 'ta_front' | 'ta_back' = 'ta_front'): 'ta_front' | 'ta_back' => {
    if (r === 'ta_front' || r === 'ta_under') return 'ta_front';
    if (r === 'ta_back' || r === 'ta_over') return 'ta_back';
    return def;
  };

  // Helper to build a kneeling partner proxy's legs/knees/ankles from pelvis + facing
  const buildProxyKneelLegs = (
    pPelv: THREE.Vector3,
    kFwd: THREE.Vector3,
    sBack: THREE.Vector3,
    pLat: THREE.Vector3,
    fwdReach: number,
    spread: number
  ) => {
    const kY = bed.mattressTopY + 0.048;
    const lK = pPelv.clone().addScaledVector(kFwd, fwdReach).addScaledVector(pLat, spread);
    const rK = pPelv.clone().addScaledVector(kFwd, fwdReach).addScaledVector(pLat, -spread);
    lK.y = kY;
    rK.y = kY;
    const lA = lK.clone().addScaledVector(sBack, 0.37);
    const rA = rK.clone().addScaledVector(sBack, 0.37);
    lA.y = bed.mattressTopY + 0.046;
    rA.y = bed.mattressTopY + 0.046;
    return { lK, rK, lA, rA };
  };

  // Helper to build a supine partner proxy with knees open/bent or extended
  const buildSupineProxy = (
    basePos: THREE.Vector3,
    kneeOpenFlare: number,
    kneeBendAmt: number
  ): PlayerProxyJoints => {
    const lH = basePos.clone().addScaledVector(pLatLeft, 0.085);
    const rH = basePos.clone().addScaledVector(pLatLeft, -0.085);
    const thighHoriz = 0.39 * (1 - kneeBendAmt * 0.42);
    const kneeRaise = kneeBendAmt * 0.14;
    const lK = lH
      .clone()
      .addScaledVector(pFootHoriz, thighHoriz)
      .addScaledVector(pLatLeft, 0.04 + kneeOpenFlare * 0.22);
    const rK = rH
      .clone()
      .addScaledVector(pFootHoriz, thighHoriz)
      .addScaledVector(pLatLeft, -(0.04 + kneeOpenFlare * 0.22));
    lK.y = bed.mattressTopY + 0.052 + kneeRaise;
    rK.y = bed.mattressTopY + 0.052 + kneeRaise;
    const lA = lK
      .clone()
      .addScaledVector(pFootHoriz, 0.36 * (1 - kneeBendAmt * 0.45))
      .addScaledVector(pLatLeft, -0.03);
    const rA = rK
      .clone()
      .addScaledVector(pFootHoriz, 0.36 * (1 - kneeBendAmt * 0.45))
      .addScaledVector(pLatLeft, 0.03);
    lA.y = bed.mattressTopY + 0.048;
    rA.y = bed.mattressTopY + 0.048;
    return buildPlayerProxyJointsFromSetup({
      pelvisPos: basePos,
      headDir: pHeadHoriz,
      frontDir: new THREE.Vector3(0, 1, 0),
      torsoPitch: -0.02,
      leftHip: lH,
      leftKnee: lK,
      leftAnkle: lA,
      rightHip: rH,
      rightKnee: rK,
      rightAnkle: rA,
      leftHandWorld: basePos.clone().addScaledVector(pHeadHoriz, 0.36).addScaledVector(pLatLeft, 0.24),
      rightHandWorld: basePos.clone().addScaledVector(pHeadHoriz, 0.36).addScaledVector(pLatLeft, -0.24),
    });
  };

  if (action.preset === 'missionary' || action.preset === 'over_under') {
    const resolvedRole = normalizeOverUnderRole(action.role);
    const baseZ = clamp(playerRoot.z, safeMinZ + 0.08, safeMaxZ - 0.04);
    const baseX = clamp(playerRoot.x, bed.bedMinX + 0.26, bed.bedMaxX - 0.26);
    if (Math.abs(baseX - playerRoot.x) > 0.14) {
      return {
        ok: false,
        reason: '玩家位置离床沿太近，肩肘外撑会探出床面，已保持原姿势',
      };
    }
    const spacingFwd = clamp(action.distance ?? 0.24, 0.16, 0.34);

    if (resolvedRole === 'ta_under') {
      const explicitLowPlayer =
        Boolean(action.playerRef?.position && action.playerRef.position.y < bed.mattressTopY + 0.15) &&
        (action.relativeHeight ?? action.playerRef?.relativeHeight ?? 0) <= 0.04;
      if (effectiveRelH < -0.04 || explicitLowPlayer) {
        return {
          ok: false,
          reason: '上方参照高度过低，下位仰躺会重叠穿模，请升高玩家参照或改选「TA在上」',
        };
      }
      const rawTopElev = Math.max(
        bed.mattressTopY + 0.255,
        effectivePos.y + 0.17 + Math.max(0, effectiveRelH) * 0.25
      );
      if (rawTopElev > bed.mattressTopY + 0.56) {
        return {
          ok: false,
          reason: '玩家参照高度过高，超出面对面上下位撑护范围，已保留原姿势',
        };
      }
      const topElev = clamp(rawTopElev, bed.mattressTopY + 0.255, bed.mattressTopY + 0.36);
      // TA supine underneath
      pelvisPos.set(baseX, bed.mattressTopY + 0.088, baseZ);
      headDir.copy(pHeadHoriz);
      frontDir.set(0, 1, 0);
      torsoPitch = action.torsoPitchOffset ?? -0.02;
      defLeftBend = 0.48;
      defRightBend = 0.48;
      defLeftFlare = 0.62;
      defRightFlare = 0.62;
      defLeftHand = { x: -0.24, y: 0.16, z: 0.56 };
      defRightHand = { x: 0.24, y: 0.16, z: 0.56 };
      defLeftElbow = { x: -0.44, y: -0.08, z: 0.18 };
      defRightElbow = { x: 0.44, y: -0.08, z: 0.18 };

      // Player proxy positioned on top facing down on forearms
      const pTopPos = new THREE.Vector3(baseX, topElev, baseZ + 0.06);
      const { lK, rK, lA, rA } = buildProxyKneelLegs(
        pTopPos,
        pFootHoriz,
        pFootHoriz,
        pLatLeft,
        0.04,
        0.18
      );
      const pTopHDir = pHeadHoriz.clone().add(new THREE.Vector3(0, 0.34, 0)).normalize();
      const pTopFDir = new THREE.Vector3(0, -0.94, 0.34).normalize();
      const shL = pTopPos.clone().addScaledVector(pTopHDir, 0.39).addScaledVector(pLatLeft, 0.16);
      const shR = pTopPos.clone().addScaledVector(pTopHDir, 0.39).addScaledVector(pLatLeft, -0.16);
      const hdL = pTopPos.clone().addScaledVector(pHeadHoriz, 0.44).addScaledVector(pLatLeft, 0.28);
      const hdR = pTopPos.clone().addScaledVector(pHeadHoriz, 0.44).addScaledVector(pLatLeft, -0.28);
      hdL.y = bed.mattressTopY + 0.03;
      hdR.y = bed.mattressTopY + 0.03;
      playerProxyJoints = buildPlayerProxyJointsFromSetup({
        pelvisPos: pTopPos,
        headDir: pTopHDir,
        frontDir: pTopFDir,
        torsoPitch: -0.16,
        leftKnee: lK,
        leftAnkle: lA,
        rightKnee: rK,
        rightAnkle: rA,
        leftHandWorld: hdL,
        rightHandWorld: hdR,
        leftElbowWorld: shL.clone().lerp(hdL, 0.55).addScaledVector(pLatLeft, 0.08),
        rightElbowWorld: shR.clone().lerp(hdR, 0.55).addScaledVector(pLatLeft, -0.08),
      });
      exclusionRadius = 0.12;
    } else {
      // TA on top (`ta_over`): forearm-propped above supine Player
      const playerSupinePos = new THREE.Vector3(baseX, Math.max(bed.mattressTopY + 0.088, playerRoot.y), baseZ);
      const minClearPelvisY = playerSupinePos.y + 0.165 + Math.max(0, spacingFwd - 0.24) * 0.25;
      if (minClearPelvisY > bed.mattressTopY + 0.38) {
        return {
          ok: false,
          reason: '玩家参照高度过高，上位撑床手臂会悬空，已保留原姿势',
        };
      }
      pelvisPos.set(baseX, Math.max(bed.mattressTopY + 0.255, minClearPelvisY), baseZ + 0.07);
      pelvisPos.addScaledVector(pFootHoriz, Math.max(0, (spacingFwd - 0.22) * 0.25));
      headDir.copy(pHeadHoriz).add(new THREE.Vector3(0, 0.35, 0)).normalize();
      frontDir.set(0, -1, 0.35).normalize();
      torsoPitch = action.torsoPitchOffset ?? -0.15;
      defLeftBend = 0.68;
      defRightBend = 0.68;
      defLeftFlare = 0.64;
      defRightFlare = 0.64;
      defLeftHand = { x: -0.44, y: 0.06, z: 0.78 };
      defLeftElbow = { x: -0.52, y: -0.08, z: 0.48 };
      defRightHand = { x: 0.44, y: 0.06, z: 0.78 };
      defRightElbow = { x: 0.52, y: -0.08, z: 0.48 };

      playerProxyJoints = buildSupineProxy(playerSupinePos, 0.60, 0.46);
      exclusionRadius = 0.135;
    }
  } else if (action.preset === 'cowgirl' || action.preset === 'reverse_cowgirl') {
    const isReverse = action.preset === 'reverse_cowgirl';
    const resolvedRole = normalizeOverUnderRole(action.role);
    const baseZ = clamp(playerRoot.z, safeMinZ + 0.04, safeMaxZ - 0.06);
    const baseX = clamp(playerRoot.x, bed.bedMinX + 0.26, bed.bedMaxX - 0.26);
    if (Math.abs(baseX - playerRoot.x) > 0.14) {
      return {
        ok: false,
        reason: '玩家离床侧过近，跨坐双膝无法落稳在床面上，已保持原姿势',
      };
    }

    const forwardLean = clamp(action.torsoPitchOffset ?? (isReverse ? 0.12 : 0.16), -0.05, 0.38);
    // Straddle seat spacing slightly adjusts seat Z along bottom partner's hips
    const seatShift = clamp((action.distance ?? 0.22) - 0.22, -0.08, 0.10);

    if (resolvedRole === 'ta_under') {
      const explicitLowPlayer =
        Boolean(action.playerRef?.position && action.playerRef.position.y < bed.mattressTopY + 0.15) &&
        (action.relativeHeight ?? action.playerRef?.relativeHeight ?? 0) <= 0.04;
      if (effectiveRelH < -0.04 || explicitLowPlayer) {
        return {
          ok: false,
          reason: '当前玩家高度与床面重合，下位仰躺会与骑乘上位穿模，请升高玩家或切「TA在上」',
        };
      }
      // TA supine underneath, legs naturally outstretched so straddling thighs clear comfortably
      pelvisPos.set(baseX, bed.mattressTopY + 0.088, baseZ);
      headDir.copy(pHeadHoriz);
      frontDir.set(0, 1, 0);
      torsoPitch = -0.02;
      defLeftBend = 0.14;
      defRightBend = 0.14;
      defLeftFlare = 0.22;
      defRightFlare = 0.22;
      defLeftHand = { x: -0.32, y: -0.62, z: 0.18 };
      defRightHand = { x: 0.32, y: -0.62, z: 0.18 };
      defLeftElbow = { x: -0.36, y: -0.34, z: 0.02 };
      defRightElbow = { x: 0.36, y: -0.34, z: 0.02 };

      // Player proxy straddling ON TOP facing either Head (cowgirl) or Feet (reverse_cowgirl)
      const straddleY = clamp(
        Math.max(bed.mattressTopY + 0.28, effectivePos.y + 0.18 + Math.max(0, effectiveRelH) * 0.2),
        bed.mattressTopY + 0.28,
        bed.mattressTopY + 0.44
      );
      const pStradPos = new THREE.Vector3(baseX, straddleY, baseZ + seatShift * 0.4);
      const riderFwdHoriz = isReverse ? pFootHoriz : pHeadHoriz;
      const riderBackHoriz = riderFwdHoriz.clone().negate();
      const riderLatLeft = isReverse ? pLatLeft.clone().negate() : pLatLeft.clone();
      const { lK, rK, lA, rA } = buildProxyKneelLegs(
        pStradPos,
        riderFwdHoriz,
        riderBackHoriz,
        riderLatLeft,
        0.19,
        0.20
      );
      const rHeadDir = new THREE.Vector3(0, 1, 0)
        .addScaledVector(riderFwdHoriz, forwardLean * 1.15)
        .normalize();
      const rFrontDir = riderFwdHoriz.clone().add(new THREE.Vector3(0, 0.18, 0)).normalize();
      playerProxyJoints = buildPlayerProxyJointsFromSetup({
        pelvisPos: pStradPos,
        headDir: rHeadDir,
        frontDir: rFrontDir,
        torsoPitch: forwardLean * 0.5,
        leftKnee: lK,
        leftAnkle: lA,
        rightKnee: rK,
        rightAnkle: rA,
      });
      exclusionRadius = 0.13;
    } else {
      // TA straddling ON TOP (`ta_over`)
      const bottomPelvisPos = new THREE.Vector3(baseX, Math.max(bed.mattressTopY + 0.088, playerRoot.y), baseZ);
      const seatY = bottomPelvisPos.y + 0.225 + Math.max(0, effectiveRelH) * 0.12;
      const maxStraddlePelvisY = bed.mattressTopY + 0.048 + lb.thighLength * 0.92;
      if (seatY > maxStraddlePelvisY) {
        return {
          ok: false,
          reason: '玩家参照高度过高，跨坐双膝无法落贴床面（不拉长双腿）',
        };
      }

      pelvisPos.copy(bottomPelvisPos);
      pelvisPos.y = clamp(seatY, bed.mattressTopY + 0.30, maxStraddlePelvisY);
      pelvisPos.addScaledVector(pHeadHoriz, -0.02 + seatShift);
      pelvisPos.z = clamp(pelvisPos.z, safeMinZ, safeMaxZ);

      // Full-body 180-degree rotation for reverse_cowgirl vs cowgirl (chest + hips + thighs + knees + calves!)
      const riderFwdHoriz = isReverse ? pFootHoriz : pHeadHoriz;
      const riderBackHoriz = riderFwdHoriz.clone().negate();

      headDir.set(0, 1, 0).addScaledVector(riderFwdHoriz, forwardLean * 1.1).normalize();
      frontDir.copy(riderFwdHoriz).add(new THREE.Vector3(0, forwardLean * 0.55, 0)).normalize();
      torsoPitch = forwardLean * 0.65;

      useKneelingLegs = true;
      kneelForwardDir = riderFwdHoriz.clone();
      kneelShinBackDir = riderBackHoriz.clone();
      kneelForwardReach = 0.23;
      kneelSpread = isFemale ? 0.205 : 0.215;

      // Hands reach downward along front facing direction onto partner's chest / thighs or hips
      defLeftHand = { x: -0.24, y: -0.52, z: 0.44 };
      defRightHand = { x: 0.24, y: -0.52, z: 0.44 };
      defLeftElbow = { x: -0.34, y: -0.26, z: 0.08 };
      defRightElbow = { x: 0.34, y: -0.26, z: 0.08 };

      playerProxyJoints = buildSupineProxy(bottomPelvisPos, 0.22, 0.14);
      exclusionRadius = 0.13;
    }
  } else if (action.preset === 'doggy') {
    const resolvedRole = normalizeFrontBackRole(action.role, 'ta_front');
    const spacing = clamp(action.distance ?? 0.29, 0.24, 0.40);
    const pitchTilt = clamp(action.torsoPitchOffset ?? 0.16, -0.05, 0.36);

    const anchorZ = clamp(playerRoot.z, bed.bedMinZ + 0.72, bed.bedMaxZ - 0.76);
    const anchorX = clamp(playerRoot.x, bed.bedMinX + 0.22, bed.bedMaxX - 0.22);
    const allFoursY = bed.mattressTopY + 0.048 + lb.thighLength * 0.90; // ~0.853m so thigh reaches knee at bed surface cleanly
    const uprightKneelY = bed.mattressTopY + 0.048 + lb.thighLength * 0.93; // ~0.865m

    if (resolvedRole === 'ta_front') {
      // TA in front on hands and knees; Player kneels behind TA along +pFootHoriz
      const backPlayerZ = anchorZ;
      const frontTaPos = new THREE.Vector3(anchorX, allFoursY, anchorZ).addScaledVector(
        pHeadHoriz,
        spacing
      );
      frontTaPos.x = clamp(frontTaPos.x, safeMinX, safeMaxX);
      if (frontTaPos.z < bed.bedMinZ + 0.56 || frontTaPos.z > bed.bedMaxZ - 0.62) {
        return {
          ok: false,
          reason: '前后跪姿后位纵向空间超出床面范围，已保持原姿势',
        };
      }

      pelvisPos.copy(frontTaPos);
      headDir.copy(pHeadHoriz).add(new THREE.Vector3(0, -0.04, 0)).normalize();
      frontDir.set(0, -1, 0);
      torsoPitch = -0.10 - pitchTilt * 0.25;

      useKneelingLegs = true;
      kneelForwardDir = pHeadHoriz.clone();
      kneelShinBackDir = pFootHoriz.clone();
      kneelForwardReach = 0.03;
      kneelSpread = 0.125;

      // Arms reach straight down onto mattress supporting chest cleanly
      defLeftHand = { x: -0.06, y: -0.04, z: 0.72 };
      defRightHand = { x: 0.06, y: -0.04, z: 0.72 };
      defLeftElbow = { x: -0.12, y: -0.10, z: 0.38 };
      defRightElbow = { x: 0.12, y: -0.10, z: 0.38 };

      // Player proxy kneels upright behind TA
      const pBackPos = new THREE.Vector3(anchorX, uprightKneelY + clamp(effectiveRelH, -0.05, 0.06), backPlayerZ);
      const { lK, rK, lA, rA } = buildProxyKneelLegs(
        pBackPos,
        pHeadHoriz,
        pFootHoriz,
        pLatLeft,
        0.10,
        0.17
      );
      const pHead = new THREE.Vector3(0, 1, 0).addScaledVector(pHeadHoriz, 0.24).normalize();
      const pFront = pHeadHoriz.clone().add(new THREE.Vector3(0, 0.22, 0)).normalize();
      playerProxyJoints = buildPlayerProxyJointsFromSetup({
        pelvisPos: pBackPos,
        headDir: pHead,
        frontDir: pFront,
        torsoPitch: 0.14,
        leftKnee: lK,
        leftAnkle: lA,
        rightKnee: rK,
        rightAnkle: rA,
        leftHandWorld: pelvisPos.clone().addScaledVector(pLatLeft, 0.17).add(new THREE.Vector3(0, -0.02, 0)),
        rightHandWorld: pelvisPos.clone().addScaledVector(pLatLeft, -0.17).add(new THREE.Vector3(0, -0.02, 0)),
      });
      exclusionRadius = 0.135;
    } else {
      // TA in back (`ta_back`) kneeling upright; Player in front on hands and knees
      const frontPlayerPos = new THREE.Vector3(
        anchorX,
        clamp(allFoursY + clamp(effectiveRelH, -0.06, 0.08), bed.mattressTopY + 0.28, bed.mattressTopY + 0.42),
        anchorZ
      );
      const backTaPos = frontPlayerPos.clone().addScaledVector(pFootHoriz, spacing);
      backTaPos.y = uprightKneelY;
      backTaPos.x = clamp(backTaPos.x, safeMinX, safeMaxX);
      if (backTaPos.z < bed.bedMinZ + 0.56 || backTaPos.z > bed.bedMaxZ - 0.52) {
        return {
          ok: false,
          reason: '后位跪撑纵向位置超出床尾边界，已保持原姿势',
        };
      }

      pelvisPos.copy(backTaPos);
      headDir.set(0, 1, 0).addScaledVector(pHeadHoriz, 0.22 + pitchTilt * 0.85).normalize();
      frontDir.copy(pHeadHoriz).add(new THREE.Vector3(0, 0.22 + pitchTilt * 0.4, 0)).normalize();
      torsoPitch = 0.10 + pitchTilt * 0.5;

      useKneelingLegs = true;
      kneelForwardDir = pHeadHoriz.clone();
      kneelShinBackDir = pFootHoriz.clone();
      kneelForwardReach = 0.10;
      kneelSpread = 0.175;

      // Hands reach forward beside front partner's waist/hips without piercing
      defLeftHand = { x: -0.24, y: -0.44, z: 0.58 };
      defRightHand = { x: 0.24, y: -0.44, z: 0.58 };
      defLeftElbow = { x: -0.28, y: -0.30, z: 0.10 };
      defRightElbow = { x: 0.28, y: -0.30, z: 0.10 };

      // Player proxy in front on all fours
      const { lK, rK, lA, rA } = buildProxyKneelLegs(
        frontPlayerPos,
        pHeadHoriz,
        pFootHoriz,
        pLatLeft,
        0.03,
        0.12
      );
      const shL = frontPlayerPos.clone().addScaledVector(pHeadHoriz, 0.40).addScaledVector(pLatLeft, 0.15);
      const shR = frontPlayerPos.clone().addScaledVector(pHeadHoriz, 0.40).addScaledVector(pLatLeft, -0.15);
      const hdL = shL.clone();
      const hdR = shR.clone();
      hdL.y = bed.mattressTopY + 0.03;
      hdR.y = bed.mattressTopY + 0.03;
      playerProxyJoints = buildPlayerProxyJointsFromSetup({
        pelvisPos: frontPlayerPos,
        headDir: pHeadHoriz.clone().add(new THREE.Vector3(0, -0.04, 0)).normalize(),
        frontDir: new THREE.Vector3(0, -1, 0),
        torsoPitch: -0.10,
        leftKnee: lK,
        leftAnkle: lA,
        rightKnee: rK,
        rightAnkle: rA,
        leftHandWorld: hdL,
        rightHandWorld: hdR,
        leftElbowWorld: shL.clone().lerp(hdL, 0.5),
        rightElbowWorld: shR.clone().lerp(hdR, 0.5),
      });
      exclusionRadius = 0.135;
    }
  } else if (action.preset === 'spooning') {
    const resolvedRole = normalizeFrontBackRole(action.role, 'ta_back');
    const spacing = clamp(action.distance ?? 0.30, 0.25, 0.42);

    // Side-lying orientation: playerFrontDir determines chest facing (+latLeft = lying on left side)
    const lyingOnRight =
      playerState.posture === 'lying_side_right' || action.side === 'right';
    const baseFrontLat = lyingOnRight ? pLatLeft.clone().negate() : pLatLeft.clone();
    // Place TA either BEHIND Player (`-baseFrontLat`) or IN FRONT of Player (`+baseFrontLat`)
    const offsetSign = resolvedRole === 'ta_back' ? -1 : 1;

    pelvisPos.copy(playerRoot).addScaledVector(baseFrontLat, offsetSign * spacing);
    pelvisPos.x = clamp(pelvisPos.x, safeMinX, safeMaxX);
    pelvisPos.z = clamp(pelvisPos.z, safeMinZ, safeMaxZ);
    const latH = isFemale ? 0.148 : 0.150;
    pelvisPos.y = bed.mattressTopY + latH;
    if (Math.hypot(pelvisPos.x - playerRoot.x, pelvisPos.z - playerRoot.z) < 0.21) {
      return {
        ok: false,
        reason: '侧卧同向床面横向剩余宽度不足，为防穿模已保持原姿势',
      };
    }

    headDir.copy(pHeadHoriz).add(new THREE.Vector3(0, 0.095, 0)).normalize();
    frontDir.copy(baseFrontLat).multiplyScalar(0.88).add(new THREE.Vector3(0, 0.475, 0)).normalize();

    const taFacingLeftSide = frontDir.dot(pLatLeft) > 0;
    defLeftBend = taFacingLeftSide ? 0.46 : 0.56;
    defRightBend = taFacingLeftSide ? 0.56 : 0.46;
    defLeftFlare = 0.12;
    defRightFlare = 0.12;
    torsoPitch = action.torsoPitchOffset ?? 0.05;

    if (taFacingLeftSide) {
      defLeftHand = { x: -0.06, y: 0.20, z: 0.44 };
      defLeftElbow = { x: -0.04, y: 0.02, z: 0.30 };
      defRightHand = { x: -0.24, y: -0.14, z: 0.54 };
      defRightElbow = { x: -0.08, y: -0.08, z: 0.28 };
    } else {
      defRightHand = { x: 0.06, y: 0.20, z: 0.44 };
      defRightElbow = { x: 0.04, y: 0.02, z: 0.30 };
      defLeftHand = { x: 0.24, y: -0.14, z: 0.54 };
      defLeftElbow = { x: 0.08, y: -0.08, z: 0.28 };
    }

    const pSidePos = new THREE.Vector3(
      clamp(playerRoot.x, safeMinX, safeMaxX),
      bed.mattressTopY + latH,
      clamp(playerRoot.z, safeMinZ, safeMaxZ)
    );
    const pLeftLat = baseFrontLat;
    const pKneeFwd = pFootHoriz.clone().addScaledVector(pLeftLat, 0.38).normalize();
    const pLHip = pSidePos.clone().add(new THREE.Vector3(0, taFacingLeftSide ? -0.08 : 0.08, 0));
    const pRHip = pSidePos.clone().add(new THREE.Vector3(0, taFacingLeftSide ? 0.08 : -0.08, 0));
    const pLK = pLHip.clone().addScaledVector(pKneeFwd, 0.34);
    const pRK = pRHip.clone().addScaledVector(pKneeFwd, 0.34);
    pLK.y = Math.max(bed.mattressTopY + 0.05, pLK.y);
    pRK.y = Math.max(bed.mattressTopY + 0.05, pRK.y);
    const pLA = pLK.clone().addScaledVector(pFootHoriz, 0.34);
    const pRA = pRK.clone().addScaledVector(pFootHoriz, 0.34);
    pLA.y = Math.max(bed.mattressTopY + 0.048, pLA.y);
    pRA.y = Math.max(bed.mattressTopY + 0.048, pRA.y);

    playerProxyJoints = buildPlayerProxyJointsFromSetup({
      pelvisPos: pSidePos,
      headDir,
      frontDir,
      torsoPitch: 0.05,
      leftHip: pLHip,
      leftKnee: pLK,
      leftAnkle: pLA,
      rightHip: pRHip,
      rightKnee: pRK,
      rightAnkle: pRA,
    });
    exclusionRadius = 0.135;
  } else if (action.preset === 'side_by_side') {
    const spacing = Math.max(0.34, action.distance ?? playerState.distance ?? 0.44);
    const dirSign = pickLateralSide(spacing, action.side);
    pelvisPos.copy(playerRoot).addScaledVector(pLatLeft, dirSign * spacing);
    pelvisPos.x = clamp(pelvisPos.x, safeMinX, safeMaxX);
    pelvisPos.z = clamp(pelvisPos.z, safeMinZ, safeMaxZ);
    pelvisPos.y = bed.mattressTopY + 0.088;
    if (Math.hypot(pelvisPos.x - playerRoot.x, pelvisPos.z - playerRoot.z) < 0.27) {
      return {
        ok: false,
        reason: '当前玩家位置靠床边过紧，同侧并排空间不足，避免穿模未执行',
      };
    }

    headDir.copy(pHeadHoriz);
    frontDir.set(0, 1, 0);
    torsoPitch = -0.02;

    if (dirSign < 0) {
      defLeftHand = { x: -0.42, y: -0.32, z: 0.16 };
      defLeftElbow = { x: -0.34, y: -0.18, z: 0.04 };
    } else {
      defRightHand = { x: 0.42, y: -0.32, z: 0.16 };
      defRightElbow = { x: 0.34, y: -0.18, z: 0.04 };
    }
    playerProxyJoints = buildSupineProxy(
      new THREE.Vector3(playerRoot.x, bed.mattressTopY + 0.088, clamp(playerRoot.z, safeMinZ, safeMaxZ)),
      0.10,
      0.08
    );
    exclusionRadius = 0.15;
  } else if (action.preset === 'face_to_face') {
    const spacing = Math.max(0.33, action.distance ?? playerState.distance ?? 0.40);
    const dirSign = pickLateralSide(spacing, action.side);
    pelvisPos.copy(playerRoot).addScaledVector(pLatLeft, dirSign * spacing);
    pelvisPos.x = clamp(pelvisPos.x, safeMinX, safeMaxX);
    pelvisPos.z = clamp(pelvisPos.z, safeMinZ, safeMaxZ);
    const latH = isFemale ? 0.148 : 0.150;
    pelvisPos.y = bed.mattressTopY + latH;
    if (Math.hypot(pelvisPos.x - playerRoot.x, pelvisPos.z - playerRoot.z) < 0.26) {
      return {
        ok: false,
        reason: '床面横向剩余宽度不足以面对面安全隔开，已保持原姿势',
      };
    }

    const toPlayerHoriz = new THREE.Vector3(
      playerRoot.x - pelvisPos.x,
      0,
      playerRoot.z - pelvisPos.z
    ).normalize();
    headDir.copy(pHeadHoriz).add(new THREE.Vector3(0, 0.095, 0)).normalize();
    frontDir.copy(toPlayerHoriz).multiplyScalar(0.88).add(new THREE.Vector3(0, 0.475, 0)).normalize();
    torsoPitch = 0.05;

    const taFacingLeftSide = frontDir.dot(pLatLeft) > 0;
    if (taFacingLeftSide) {
      torsoRoll = 0.05;
      defLeftBend = 0.18;
      defRightBend = 0.62;
      defLeftFlare = 0.05;
      defRightFlare = 0.20;
      defLeftHand = { x: -0.08, y: 0.22, z: 0.48 };
      defLeftElbow = { x: -0.04, y: 0.04, z: 0.32 };
      defRightHand = { x: -0.26, y: -0.14, z: 0.56 };
      defRightElbow = { x: -0.10, y: -0.10, z: 0.30 };
    } else {
      torsoRoll = -0.05;
      defLeftBend = 0.62;
      defRightBend = 0.18;
      defLeftFlare = 0.20;
      defRightFlare = 0.05;
      defRightHand = { x: 0.08, y: 0.22, z: 0.48 };
      defRightElbow = { x: 0.04, y: 0.04, z: 0.32 };
      defLeftHand = { x: 0.26, y: -0.14, z: 0.56 };
      defLeftElbow = { x: 0.10, y: -0.10, z: 0.30 };
    }

    const pFaceDir = toPlayerHoriz.clone().negate();
    playerProxyJoints = buildPlayerProxyJointsFromSetup({
      pelvisPos: new THREE.Vector3(playerRoot.x, bed.mattressTopY + latH, clamp(playerRoot.z, safeMinZ, safeMaxZ)),
      headDir: headDir.clone(),
      frontDir: pFaceDir.multiplyScalar(0.88).add(new THREE.Vector3(0, 0.475, 0)).normalize(),
      torsoPitch: 0.05,
      leftKnee: playerRoot.clone().addScaledVector(pFootHoriz, 0.34).addScaledVector(pFaceDir, 0.16),
      leftAnkle: playerRoot.clone().addScaledVector(pFootHoriz, 0.68),
      rightKnee: playerRoot.clone().addScaledVector(pFootHoriz, 0.34).addScaledVector(pFaceDir, 0.10),
      rightAnkle: playerRoot.clone().addScaledVector(pFootHoriz, 0.68),
    });
    exclusionRadius = 0.15;
  }

  if (playerProxyJoints) {
    exclusionCapsuleA = playerProxyJoints.pelvisPos.clone();
    exclusionCapsuleB = playerProxyJoints.torsoTop.clone();
  }

  const pelvisQuat = buildPelvisQuaternionFromDirs(headDir, frontDir);

  // Default head looks toward Player's head/eyes unless explicit headLookAt override provided
  const playerHeadWorld = playerProxyJoints
    ? playerProxyJoints.headCenter.clone()
    : playerRoot.clone().addScaledVector(pHeadHoriz, 0.60).add(new THREE.Vector3(0, 0.05, 0));
  const lookTargetWorld = action.headLookAt
    ? new THREE.Vector3(
        pelvisPos.x - action.headLookAt.x,
        Math.max(bed.mattressTopY + 0.08, pelvisPos.y + action.headLookAt.y),
        pelvisPos.z + action.headLookAt.z
      )
    : playerHeadWorld;

  const solvedHead = solveLocalHeadLookAngles(
    pelvisQuat,
    pelvisPos,
    lookTargetWorld,
    ub.maxHeadRelYawRad,
    ub.minHeadPitchRad,
    ub.maxHeadPitchRad
  );

  const leftLeg = useKneelingLegs
    ? solveKneelingLegPlacement(
        'left',
        pelvisPos,
        pelvisQuat,
        profile,
        bed,
        kneelForwardDir,
        kneelShinBackDir,
        kneelForwardReach,
        kneelSpread,
        action.leftKnee
      )
    : solveLyingLegPlacement(
        'left',
        pelvisPos,
        pelvisQuat,
        profile,
        bed,
        defLeftBend,
        defLeftFlare,
        action.leftKnee
      );
  const rightLeg = useKneelingLegs
    ? solveKneelingLegPlacement(
        'right',
        pelvisPos,
        pelvisQuat,
        profile,
        bed,
        kneelForwardDir,
        kneelShinBackDir,
        kneelForwardReach,
        kneelSpread,
        action.rightKnee
      )
    : solveLyingLegPlacement(
        'right',
        pelvisPos,
        pelvisQuat,
        profile,
        bed,
        defRightBend,
        defRightFlare,
        action.rightKnee
      );

  return {
    ok: true,
    plan: {
      lowerPose: {
        pelvisPos,
        pelvisPitch: 0,
        pelvisQuat,
        leftFootPos: leftLeg.footTargetPos,
        rightFootPos: rightLeg.footTargetPos,
        leftKneeHint: leftLeg.kneeHintPos,
        rightKneeHint: rightLeg.kneeHintPos,
        postureMode: 'lying',
      },
      upperOrientation: {
        torsoYaw,
        torsoPitch,
        torsoRoll,
        headRelYaw: solvedHead.relYaw,
        headRelPitch: solvedHead.relPitch,
      },
      leftHand: action.leftHand !== undefined ? action.leftHand : defLeftHand,
      rightHand: action.rightHand !== undefined ? action.rightHand : defRightHand,
      leftElbow: action.leftElbow !== undefined ? action.leftElbow : defLeftElbow,
      rightElbow: action.rightElbow !== undefined ? action.rightElbow : defRightElbow,
      playerExclusionCenterRoot: playerProxyJoints?.pelvisPos ?? playerRoot,
      playerExclusionCapsuleA: exclusionCapsuleA,
      playerExclusionCapsuleB: exclusionCapsuleB,
      playerExclusionRadius: exclusionRadius,
      playerProxyJoints,
    },
  };
}

/**
 * Detects whether direct linear/slerp interpolation between `fromPose` and `toPose`
 * would clip through the player's 3D torso/hips (e.g., 180-deg cowgirl -> reverse_cowgirl turn,
 * crossing over/under player, or flipping facing over player's body).
 * If so, computes a safe intermediate clearance waypoint inside bed bounds.
 */
export function buildClearanceWaypointPlan(
  fromPose: LowerBodyPose,
  toPose: LowerBodyPose,
  playerCapsuleA: THREE.Vector3 | null | undefined,
  playerCapsuleB: THREE.Vector3 | null | undefined,
  bed: SceneBedSpec,
  profile: ModelProfileConfig
): LowerBodyPose | null {
  if (!playerCapsuleA || !playerCapsuleB) return null;
  if (toPose.postureMode !== 'lying' || fromPose.postureMode !== 'lying') return null;

  const fromQ = fromPose.pelvisQuat ?? new THREE.Quaternion();
  const toQ = toPose.pelvisQuat ?? new THREE.Quaternion();
  const rotAngle = 2 * Math.acos(clamp(Math.abs(fromQ.dot(toQ)), 0, 1));

  // Distance from mid-point of transition to player's torso capsule
  const midP = fromPose.pelvisPos.clone().lerp(toPose.pelvisPos, 0.5);
  const seg = playerCapsuleB.clone().sub(playerCapsuleA);
  const segLenSq = Math.max(1e-6, seg.lengthSq());
  const tProj = clamp(midP.clone().sub(playerCapsuleA).dot(seg) / segLenSq, 0, 1);
  const closestOnPlayer = playerCapsuleA.clone().addScaledVector(seg, tProj);
  const midClearDist = midP.distanceTo(closestOnPlayer);

  // Check if horizontal trajectory crosses near player's body or performs large torso flip close to player
  const fromOffset = fromPose.pelvisPos.clone().sub(closestOnPlayer);
  const toOffset = toPose.pelvisPos.clone().sub(closestOnPlayer);
  const swappedSides =
    fromOffset.x * toOffset.x + fromOffset.z * toOffset.z < -0.02;
  const needsRetract =
    midClearDist < 0.25 ||
    swappedSides ||
    (rotAngle > 1.25 && midClearDist < 0.48);

  if (!needsRetract) return null;

  // Compute safe retracted pelvis position: lift above player's chest height AND step toward open bed room
  const playerTopY = Math.max(playerCapsuleA.y, playerCapsuleB.y);
  const awayDir = fromOffset.clone().add(toOffset);
  awayDir.y = 0;
  if (awayDir.lengthSq() < 1e-5) {
    // Directly vertical straddle turn: pull slightly toward near-side / elevated clearance
    awayDir.set(fromPose.pelvisPos.x <= bed.centerX ? -1 : 1, 0, 0.25);
  }
  awayDir.normalize();

  const clearPelvis = midP.clone();
  const targetClearY = Math.max(
    bed.mattressTopY + 0.34,
    playerTopY + 0.26,
    Math.max(fromPose.pelvisPos.y, toPose.pelvisPos.y) + 0.15
  );
  clearPelvis.y = clamp(targetClearY, bed.mattressTopY + 0.32, bed.mattressTopY + 0.44);

  // Shift horizontally outward if low enough to need lateral clearance
  if (clearPelvis.distanceTo(closestOnPlayer) < 0.29) {
    clearPelvis.addScaledVector(awayDir, 0.22);
  }
  clearPelvis.x = clamp(clearPelvis.x, bed.bedMinX + 0.16, bed.bedMaxX - 0.16);
  clearPelvis.z = clamp(clearPelvis.z, bed.bedMinZ + 0.56, bed.bedMaxZ - 0.54);

  // Intermediate upright-tilted quaternion so knees/chest clear cleanly during flip
  const midQuat = new THREE.Quaternion().slerpQuaternions(fromQ, toQ, 0.5).normalize();
  const upDir = new THREE.Vector3(0, 1, 0);
  const midUp = new THREE.Vector3(0, 1, 0).applyQuaternion(midQuat);
  if (midUp.y < 0.25) {
    const midFront = new THREE.Vector3(0, 0, 1).applyQuaternion(midQuat);
    const liftedHead = midUp.lerp(upDir, 0.55).normalize();
    midQuat.copy(buildPelvisQuaternionFromDirs(liftedHead, midFront));
  }

  // Lift feet smoothly above mattress during retract so shins don't drag across partner
  const lb = profile.lowerBody;
  const retractL = fromPose.leftFootPos.clone().lerp(toPose.leftFootPos, 0.5);
  const retractR = fromPose.rightFootPos.clone().lerp(toPose.rightFootPos, 0.5);
  const minAnkleY = bed.mattressTopY + 0.085 - lb.soleOffsetY;
  retractL.y = Math.max(retractL.y, minAnkleY);
  retractR.y = Math.max(retractR.y, minAnkleY);

  // Keep foot distances anatomically bounded from clearPelvis
  const clampFootToLeg = (fp: THREE.Vector3, sideSign: number) => {
    const hipOff = new THREE.Vector3(sideSign * 0.075, 0, 0).applyQuaternion(midQuat);
    const hipW = clearPelvis.clone().add(hipOff);
    const ank = new THREE.Vector3(fp.x, fp.y + lb.soleOffsetY, fp.z);
    const diff = ank.clone().sub(hipW);
    const maxD = lb.totalLegLength * 0.94;
    if (diff.length() > maxD) {
      ank.copy(hipW).addScaledVector(diff.normalize(), maxD);
      ank.y = Math.max(ank.y, bed.mattressTopY + 0.048);
      fp.set(ank.x, ank.y - lb.soleOffsetY, ank.z);
    }
  };
  clampFootToLeg(retractL, 1);
  clampFootToLeg(retractR, -1);

  return {
    pelvisPos: clearPelvis,
    pelvisPitch: 0,
    pelvisQuat: midQuat,
    leftFootPos: retractL,
    rightFootPos: retractR,
    leftKneeHint: fromPose.leftKneeHint && toPose.leftKneeHint
      ? fromPose.leftKneeHint.clone().lerp(toPose.leftKneeHint, 0.5).setY(bed.mattressTopY + 0.14)
      : null,
    rightKneeHint: fromPose.rightKneeHint && toPose.rightKneeHint
      ? fromPose.rightKneeHint.clone().lerp(toPose.rightKneeHint, 0.5).setY(bed.mattressTopY + 0.14)
      : null,
    postureMode: 'lying',
  };
}

