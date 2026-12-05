import * as THREE from 'three';
import {
  ActiveHandAction,
  ArmSide,
  CharacterAction,
  FootTarget,
  IntimateAction,
  LieAction,
  LookAtTarget,
  MAX_ACTION_SEQUENCE_LENGTH,
  PelvisTarget,
  resolveReachTargetInPoseFrame,
  resolveReachTargetToCharLocal,
  StepAction,
  StepTarget,
  UpperBodyPoseAction,
} from '../actions/characterActionParser';
import {
  buildClearanceWaypointPlan,
  evaluateIntimatePose,
  evaluateLieOnBed,
  PlayerProxyJoints,
  PlayerReferenceState,
  ResolvedFullBodyPosePlan,
  SceneBedSpec,
} from '../models/bedProp';
import type { ModelProfileConfig } from '../models/modelRegistry';

/**
 * Pure capability & target-solving boundary between GLB-agnostic interaction
 * and any underlying configured character rig implementation.
 * Contains ZERO GLB bone names, vertex indices, mesh references, or body-type rules.
 */
export interface ArmSideCapability {
  side: ArmSide;
  armLength: number;
  shoulderOriginLocal: THREE.Vector3;
  restWristLocal: THREE.Vector3;
  chestWorldQuat?: THREE.Quaternion;
}

export interface UpperBodyOrientation {
  torsoYaw: number;
  torsoPitch: number;
  torsoRoll?: number;
  headRelYaw: number;
  headRelPitch: number;
}

export interface UpperBodyCapability {
  hasTorso: boolean;
  hasHead: boolean;
  missingReason?: string;
}

export interface LowerBodyCapability {
  hasPelvis: boolean;
  hasLegs: boolean;
  missingReason?: string;
  restPelvis: THREE.Vector3;
  restLeftFoot: THREE.Vector3;
  restRightFoot: THREE.Vector3;
}

export type PostureMode = 'standing' | 'seated' | 'bed_edge' | 'lying';

export interface MattressConstraint {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
  exclusionCenterRoot?: THREE.Vector3 | null;
  exclusionCapsuleA?: THREE.Vector3 | null;
  exclusionCapsuleB?: THREE.Vector3 | null;
  exclusionRadius?: number;
}

export interface LowerBodyPose {
  pelvisPos: THREE.Vector3;
  pelvisPitch: number;
  pelvisQuat?: THREE.Quaternion;
  leftFootPos: THREE.Vector3;
  rightFootPos: THREE.Vector3;
  leftKneeHint?: THREE.Vector3 | null;
  rightKneeHint?: THREE.Vector3 | null;
  postureMode?: PostureMode;
}

export interface StepPlan {
  foot: ArmSide;
  fromPelvis: THREE.Vector3;
  fromPelvisPitch: number;
  weightShiftPelvis: THREE.Vector3;
  landingPelvis: THREE.Vector3;
  toPelvis: THREE.Vector3;
  toPelvisPitch: number;
  stanceFootPos: THREE.Vector3;
  fromSwingFootPos: THREE.Vector3;
  toSwingFootPos: THREE.Vector3;
  peakLiftY: number;
  peakTorsoRoll: number;
  wasClamped: boolean;
}

export interface ArmRigAdapter {
  modelId: string;
  readonly profile?: ModelProfileConfig;
  supportedHands: readonly ArmSide[];
  unavailableHands: ReadonlyArray<{ side: ArmSide; reason: string }>;
  upperBodyCapability: UpperBodyCapability;
  lowerBodyCapability: LowerBodyCapability;
  hasCapability: (side: ArmSide) => boolean;
  getCapability: (side: ArmSide) => ArmSideCapability | null;
  evaluateTorsoLookAt: (lookAt: LookAtTarget | null) => { yaw: number; pitch: number };
  evaluateHeadLookAt: (
    lookAt: LookAtTarget | null,
    torsoYaw: number,
    torsoPitch: number
  ) => { relYaw: number; relPitch: number };
  evaluateLowerBodyPose: (
    pelvisTarget: PelvisTarget | null | undefined,
    leftFootTarget: FootTarget | null | undefined,
    rightFootTarget: FootTarget | null | undefined,
    currentPose: LowerBodyPose
  ) => { ok: true; pose: LowerBodyPose } | { ok: false; reason: string };
  evaluateStepPose: (
    foot: ArmSide,
    target: StepTarget,
    currentPose: LowerBodyPose
  ) => { ok: true; plan: StepPlan } | { ok: false; reason: string };
  getPosedArmAnchor: (
    side: ArmSide,
    torsoYaw: number,
    torsoPitch: number,
    lowerPose?: LowerBodyPose,
    torsoRoll?: number
  ) => ArmSideCapability | null;
  applyUpperBodyPose: (pose: UpperBodyOrientation) => void;
  applyFullBodyPose?: (lower: LowerBodyPose, upper: UpperBodyOrientation) => void;
  setMattressConstraint?: (constraint: MattressConstraint | null) => void;
  getLiveWristLocal: (side: ArmSide) => THREE.Vector3 | null;
  getLiveHeadSegmentLocal?: () => { p0: THREE.Vector3; p1: THREE.Vector3 } | null;
  solveArmToTarget: (
    side: ArmSide,
    desiredWristCharLocal: THREE.Vector3,
    elbowHintCharLocal?: THREE.Vector3 | null
  ) => THREE.Vector3 | null;
}

export interface ArmMotionState {
  mode: 'idle_hold' | 'user_dragging' | 'animating';
  isAtRest: boolean;
  currentWrist: THREE.Vector3;
  dragTargetWrist: THREE.Vector3;
  animFrom: THREE.Vector3;
  animTo: THREE.Vector3;
  currentElbowHint: THREE.Vector3 | null;
  fromElbowHint: THREE.Vector3 | null;
  toElbowHint: THREE.Vector3 | null;
  animElapsed: number;
  animDuration: number;
}

export interface UpperBodyMotionState {
  torsoMode: 'idle' | 'animating';
  currentTorsoYaw: number;
  currentTorsoPitch: number;
  currentTorsoRoll: number;
  effectiveTorsoPitch: number;
  fromTorsoYaw: number;
  fromTorsoPitch: number;
  fromTorsoRoll: number;
  toTorsoYaw: number;
  toTorsoPitch: number;
  toTorsoRoll: number;
  torsoAnimElapsed: number;
  torsoAnimDuration: number;

  headMode: 'idle' | 'animating';
  currentHeadRelYaw: number;
  currentHeadRelPitch: number;
  fromHeadRelYaw: number;
  fromHeadRelPitch: number;
  toHeadRelYaw: number;
  toHeadRelPitch: number;
  headAnimElapsed: number;
  headAnimDuration: number;
}

export interface LowerBodyMotionState {
  mode: 'idle' | 'animating';
  motionKind: 'pose' | 'step';
  stepPlan: StepPlan | null;
  clearancePose: LowerBodyPose | null;
  currentPelvis: THREE.Vector3;
  currentPelvisPitch: number;
  currentPelvisQuat: THREE.Quaternion;
  currentLeftFoot: THREE.Vector3;
  currentRightFoot: THREE.Vector3;
  currentLeftKneeHint: THREE.Vector3 | null;
  currentRightKneeHint: THREE.Vector3 | null;
  currentPostureMode: PostureMode;
  fromPelvis: THREE.Vector3;
  fromPelvisPitch: number;
  fromPelvisQuat: THREE.Quaternion;
  fromLeftFoot: THREE.Vector3;
  fromRightFoot: THREE.Vector3;
  fromLeftKneeHint: THREE.Vector3 | null;
  fromRightKneeHint: THREE.Vector3 | null;
  fromPostureMode: PostureMode;
  toPelvis: THREE.Vector3;
  toPelvisPitch: number;
  toPelvisQuat: THREE.Quaternion;
  toLeftFoot: THREE.Vector3;
  toRightFoot: THREE.Vector3;
  toLeftKneeHint: THREE.Vector3 | null;
  toRightKneeHint: THREE.Vector3 | null;
  toPostureMode: PostureMode;
  animElapsed: number;
  animDuration: number;
}

export interface ActionDispatchResult {
  accepted: boolean;
  deferred?: boolean;
  unavailableHand?: ArmSide;
  statusMessage?: string;
}

export interface SequenceExecutionOptions {
  haltedInvalidAfterPrefix?: boolean;
}

export interface SequenceStateSnapshot {
  generation: number;
  remainingCount: number;
  waitingForHandRelease: boolean;
  waitingForStepSettle: boolean;
  hasPending: boolean;
}

interface PendingSequenceState {
  generation: number;
  remaining: CharacterAction[];
  waitingForHandRelease: boolean;
  waitingForStepSettle: boolean;
  waitingForAnimFinish: boolean;
  dwellRemainingSec: number;
  deferredNotified: boolean;
  haltedInvalidAfterPrefix: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpOptionalVec3(
  from: THREE.Vector3 | null,
  to: THREE.Vector3 | null,
  t: number
): THREE.Vector3 | null {
  if (!from && !to) return null;
  if (from && to) return from.clone().lerp(to, t);
  if (to) return to.clone();
  return t < 0.72 && from ? from.clone() : null;
}

function cloneOptVec(v: THREE.Vector3 | null | undefined): THREE.Vector3 | null {
  return v ? v.clone() : null;
}

function createArmState(restWrist?: THREE.Vector3 | null): ArmMotionState {
  const base = restWrist ? restWrist.clone() : new THREE.Vector3();
  return {
    mode: 'idle_hold',
    isAtRest: true,
    currentWrist: base.clone(),
    dragTargetWrist: base.clone(),
    animFrom: base.clone(),
    animTo: base.clone(),
    currentElbowHint: null,
    fromElbowHint: null,
    toElbowHint: null,
    animElapsed: 0,
    animDuration: 0.68,
  };
}

function createUpperBodyState(): UpperBodyMotionState {
  return {
    torsoMode: 'idle',
    currentTorsoYaw: 0,
    currentTorsoPitch: 0,
    currentTorsoRoll: 0,
    effectiveTorsoPitch: 0,
    fromTorsoYaw: 0,
    fromTorsoPitch: 0,
    fromTorsoRoll: 0,
    toTorsoYaw: 0,
    toTorsoPitch: 0,
    toTorsoRoll: 0,
    torsoAnimElapsed: 0,
    torsoAnimDuration: 0.72,

    headMode: 'idle',
    currentHeadRelYaw: 0,
    currentHeadRelPitch: 0,
    fromHeadRelYaw: 0,
    fromHeadRelPitch: 0,
    toHeadRelYaw: 0,
    toHeadRelPitch: 0,
    headAnimElapsed: 0,
    headAnimDuration: 0.62,
  };
}

function createLowerBodyState(cap?: LowerBodyCapability): LowerBodyMotionState {
  const pelvis = cap ? cap.restPelvis.clone() : new THREE.Vector3(0, 0.88, 0);
  const leftFoot = cap ? cap.restLeftFoot.clone() : new THREE.Vector3(0.08, 0, 0);
  const rightFoot = cap ? cap.restRightFoot.clone() : new THREE.Vector3(-0.08, 0, 0);
  return {
    mode: 'idle',
    motionKind: 'pose',
    stepPlan: null,
    clearancePose: null,
    currentPelvis: pelvis.clone(),
    currentPelvisPitch: 0,
    currentPelvisQuat: new THREE.Quaternion(),
    currentLeftFoot: leftFoot.clone(),
    currentRightFoot: rightFoot.clone(),
    currentLeftKneeHint: null,
    currentRightKneeHint: null,
    currentPostureMode: 'standing',
    fromPelvis: pelvis.clone(),
    fromPelvisPitch: 0,
    fromPelvisQuat: new THREE.Quaternion(),
    fromLeftFoot: leftFoot.clone(),
    fromRightFoot: rightFoot.clone(),
    fromLeftKneeHint: null,
    fromRightKneeHint: null,
    fromPostureMode: 'standing',
    toPelvis: pelvis.clone(),
    toPelvisPitch: 0,
    toPelvisQuat: new THREE.Quaternion(),
    toLeftFoot: leftFoot.clone(),
    toRightFoot: rightFoot.clone(),
    toLeftKneeHint: null,
    toRightKneeHint: null,
    toPostureMode: 'standing',
    animElapsed: 0,
    animDuration: 1.0,
  };
}

/**
 * Coordinates manual hand-holding, AI lower-body sit/stand weight transfer,
 * AI upper-body torso/head facing, and shoulder-relative arm IK without
 * depending on GLB bone names or vertex layout.
 */
export class HandActionCoordinator {
  private adapter: ArmRigAdapter | null = null;
  private states: Record<ArmSide, ArmMotionState> = {
    left: createArmState(),
    right: createArmState(),
  };
  private upper: UpperBodyMotionState = createUpperBodyState();
  private lower: LowerBodyMotionState = createLowerBodyState();
  private sequenceGeneration = 0;
  private activeSequence: PendingSequenceState | null = null;
  private deferredResultListener: ((res: ActionDispatchResult) => void) | null = null;
  private bedContext: {
    bed: SceneBedSpec;
    getPlayerState: () => PlayerReferenceState;
  } | null = null;
  private latestPlayerProxyJoints: PlayerProxyJoints | null = null;
  private lastActiveIntimateAction: IntimateAction | null = null;
  private activeExclusion: {
    center: THREE.Vector3 | null;
    capA: THREE.Vector3 | null;
    capB: THREE.Vector3 | null;
    radius?: number;
  } | null = null;
  private playerProxyChangeListener: ((joints: PlayerProxyJoints | null) => void) | null = null;

  constructor(initialAdapter?: ArmRigAdapter | null) {
    if (initialAdapter) {
      this.attachAdapter(initialAdapter);
    }
  }

  public setBedContext(
    bed: SceneBedSpec,
    getPlayerState: () => PlayerReferenceState
  ): void {
    this.bedContext = { bed, getPlayerState };
  }

  public setPlayerProxyChangeListener(
    cb: ((joints: PlayerProxyJoints | null) => void) | null
  ): void {
    this.playerProxyChangeListener = cb;
  }

  public getPlayerProxyJoints(): PlayerProxyJoints | null {
    return this.latestPlayerProxyJoints;
  }

  public hasActiveIntimatePose(): boolean {
    return Boolean(this.lastActiveIntimateAction && this.lower.toPostureMode === 'lying');
  }

  public getLastActiveIntimateAction(): IntimateAction | null {
    return this.lastActiveIntimateAction;
  }

  public getPostureMode(): PostureMode {
    return this.lower.currentPostureMode;
  }

  public getTargetPostureMode(): PostureMode {
    return this.lower.toPostureMode;
  }

  public getPelvisPositionRoot(): THREE.Vector3 {
    return this.lower.currentPelvis.clone();
  }

  /**
   * Immediately clears any queued or waiting two-person intimate actions when user exits Intimate Mode,
   * and strips player exclusion keep-out volume and articulated proxy override.
   */
  public clearPendingIntimateActions(): boolean {
    let cleared = false;
    const seq = this.activeSequence;
    if (seq) {
      const idx = seq.remaining.findIndex((item) => item.type === 'intimate');
      if (idx === 0) {
        this.sequenceGeneration++;
        this.activeSequence = null;
        cleared = true;
      } else if (idx > 0) {
        seq.remaining = seq.remaining.slice(0, idx);
        cleared = true;
      }
    }
    this.lastActiveIntimateAction = null;
    this.latestPlayerProxyJoints = null;
    this.activeExclusion = null;
    this.playerProxyChangeListener?.(null);
    if (
      this.adapter &&
      this.bedContext &&
      (this.lower.toPostureMode === 'lying' || this.lower.currentPostureMode === 'lying')
    ) {
      const bed = this.bedContext.bed;
      this.adapter.setMattressConstraint?.({
        minX: bed.bedMinX,
        maxX: bed.bedMaxX,
        minZ: bed.bedMinZ,
        maxZ: bed.bedMaxZ,
        topY: bed.mattressTopY,
        exclusionCenterRoot: null,
        exclusionCapsuleA: null,
        exclusionCapsuleB: null,
      });
    }
    return cleared;
  }

  /**
   * Re-evaluates the current active two-person intimate posture when the character body profile
   * or live PlayerReferenceState changes, preserving non-hardcoded anatomical adaptation.
   */
  public resyncIntimateForProfile(): ActionDispatchResult | null {
    if (!this.lastActiveIntimateAction || !this.bedContext?.getPlayerState().intimateModeActive) {
      return null;
    }
    if (this.lower.toPostureMode !== 'lying' && this.lower.currentPostureMode !== 'lying') {
      return null;
    }
    const res = this.dispatchIntimateAction(this.lastActiveIntimateAction);
    if (res.accepted && res.statusMessage) {
      this.deferredResultListener?.(res);
    }
    return res;
  }

  public setDeferredResultListener(cb: ((res: ActionDispatchResult) => void) | null): void {
    this.deferredResultListener = cb;
  }

  public getAdapter(): ArmRigAdapter | null {
    return this.adapter;
  }

  public getSupportedHands(): readonly ArmSide[] {
    return this.adapter?.supportedHands ?? [];
  }

  public canGrabHand(side: ArmSide): boolean {
    return Boolean(this.adapter?.hasCapability(side));
  }

  public getStateSnapshot(side: ArmSide): Readonly<ArmMotionState> {
    return this.states[side];
  }

  public getUpperBodySnapshot(): Readonly<UpperBodyMotionState> {
    return this.upper;
  }

  public getLowerBodySnapshot(): Readonly<LowerBodyMotionState> {
    return this.lower;
  }

  public getSequenceSnapshot(): SequenceStateSnapshot {
    const seq = this.activeSequence;
    return {
      generation: this.sequenceGeneration,
      remainingCount: seq ? seq.remaining.length : 0,
      waitingForHandRelease: Boolean(seq?.waitingForHandRelease),
      waitingForStepSettle: Boolean(seq?.waitingForStepSettle),
      hasPending: Boolean(seq),
    };
  }

  public isSeatedPose(): boolean {
    const adapter = this.adapter;
    if (!adapter) return false;
    if (
      this.lower.currentPostureMode === 'seated' ||
      this.lower.currentPostureMode === 'bed_edge' ||
      this.lower.currentPostureMode === 'lying'
    ) {
      return true;
    }
    return this.lower.currentPelvis.y < adapter.lowerBodyCapability.restPelvis.y - 0.12;
  }

  public isStepInProgress(): boolean {
    return this.lower.mode === 'animating' && this.lower.motionKind === 'step';
  }

  public isAnyAnimationRunning(): boolean {
    return (
      this.lower.mode === 'animating' ||
      this.upper.torsoMode === 'animating' ||
      this.upper.headMode === 'animating' ||
      this.states.left.mode === 'animating' ||
      this.states.right.mode === 'animating'
    );
  }

  private getCurrentLowerPose(): LowerBodyPose {
    return {
      pelvisPos: this.lower.currentPelvis.clone(),
      pelvisPitch: this.lower.currentPelvisPitch,
      pelvisQuat: this.lower.currentPelvisQuat.clone(),
      leftFootPos: this.lower.currentLeftFoot.clone(),
      rightFootPos: this.lower.currentRightFoot.clone(),
      leftKneeHint: cloneOptVec(this.lower.currentLeftKneeHint),
      rightKneeHint: cloneOptVec(this.lower.currentRightKneeHint),
      postureMode: this.lower.currentPostureMode,
    };
  }

  public getTargetLowerPose(): LowerBodyPose {
    return {
      pelvisPos: this.lower.toPelvis.clone(),
      pelvisPitch: this.lower.toPelvisPitch,
      pelvisQuat: this.lower.toPelvisQuat.clone(),
      leftFootPos: this.lower.toLeftFoot.clone(),
      rightFootPos: this.lower.toRightFoot.clone(),
      leftKneeHint: cloneOptVec(this.lower.toLeftKneeHint),
      rightKneeHint: cloneOptVec(this.lower.toRightKneeHint),
      postureMode: this.lower.toPostureMode,
    };
  }

  private applyPoseToAdapter(
    lower: LowerBodyPose,
    upper: UpperBodyOrientation
  ): void {
    if (!this.adapter) return;
    if (this.adapter.applyFullBodyPose) {
      this.adapter.applyFullBodyPose(lower, upper);
    } else {
      this.adapter.applyUpperBodyPose(upper);
    }
  }

  private updateMattressConstraintForPose(
    postureMode: PostureMode,
    exclusionCenterRoot?: THREE.Vector3 | null,
    exclusionRadius?: number,
    exclusionCapsuleA?: THREE.Vector3 | null,
    exclusionCapsuleB?: THREE.Vector3 | null
  ): void {
    if (!this.adapter) return;
    if ((postureMode === 'lying' || postureMode === 'bed_edge') && this.bedContext) {
      const bed = this.bedContext.bed;
      this.activeExclusion =
        exclusionCenterRoot || exclusionCapsuleA
          ? {
              center: exclusionCenterRoot?.clone() ?? null,
              capA: exclusionCapsuleA?.clone() ?? null,
              capB: exclusionCapsuleB?.clone() ?? null,
              radius: exclusionRadius,
            }
          : null;
      this.adapter.setMattressConstraint?.({
        minX: bed.bedMinX,
        maxX: bed.bedMaxX,
        minZ: bed.bedMinZ,
        maxZ: bed.bedMaxZ,
        topY: bed.mattressTopY,
        exclusionCenterRoot: exclusionCenterRoot ?? null,
        exclusionCapsuleA: exclusionCapsuleA ?? null,
        exclusionCapsuleB: exclusionCapsuleB ?? null,
        exclusionRadius,
      });
    } else {
      this.activeExclusion = null;
      this.adapter.setMattressConstraint?.(null);
    }
  }

  /**
   * Attaches a rigged model adapter, preserving seated/lying posture and
   * upper-body orientation while remapping arm targets cleanly across differing proportions.
   */
  public attachAdapter(nextAdapter: ArmRigAdapter): void {
    const prevAdapter = this.adapter;
    this.adapter = nextAdapter;

    if (!nextAdapter.upperBodyCapability.hasTorso) {
      this.upper.currentTorsoYaw = 0;
      this.upper.currentTorsoPitch = 0;
      this.upper.currentTorsoRoll = 0;
      this.upper.effectiveTorsoPitch = 0;
      this.upper.toTorsoYaw = 0;
      this.upper.toTorsoPitch = 0;
      this.upper.toTorsoRoll = 0;
      this.upper.torsoMode = 'idle';
    }
    if (!nextAdapter.upperBodyCapability.hasHead) {
      this.upper.currentHeadRelYaw = 0;
      this.upper.currentHeadRelPitch = 0;
      this.upper.toHeadRelYaw = 0;
      this.upper.toHeadRelPitch = 0;
      this.upper.headMode = 'idle';
    }

    const nextLowerCap = nextAdapter.lowerBodyCapability;
    if (!prevAdapter || !nextLowerCap.hasLegs) {
      this.lower = createLowerBodyState(nextLowerCap);
    } else if (
      this.lower.currentPostureMode === 'lying' ||
      this.lower.toPostureMode === 'lying' ||
      this.lower.currentPostureMode === 'bed_edge' ||
      this.lower.toPostureMode === 'bed_edge'
    ) {
      // On fixed world bed geometry, preserve exact bed-surface pelvis & feet height + keep-out capsule
      this.updateMattressConstraintForPose(
        this.lower.toPostureMode,
        this.activeExclusion?.center ?? null,
        this.activeExclusion?.radius,
        this.activeExclusion?.capA ?? null,
        this.activeExclusion?.capB ?? null
      );
    } else {
      const prevLowerCap = prevAdapter.lowerBodyCapability;
      const remapPelvis = (p: THREE.Vector3): THREE.Vector3 => {
        const yRatio = p.y / Math.max(0.2, prevLowerCap.restPelvis.y);
        return new THREE.Vector3(
          p.x,
          clamp(yRatio * nextLowerCap.restPelvis.y, 0.36, nextLowerCap.restPelvis.y + 0.03),
          p.z
        );
      };
      this.lower.currentPelvis.copy(remapPelvis(this.lower.currentPelvis));
      this.lower.fromPelvis.copy(remapPelvis(this.lower.fromPelvis));
      this.lower.toPelvis.copy(remapPelvis(this.lower.toPelvis));

      const footDeltaL = nextLowerCap.restLeftFoot.x - prevLowerCap.restLeftFoot.x;
      const footDeltaR = nextLowerCap.restRightFoot.x - prevLowerCap.restRightFoot.x;

      this.lower.currentLeftFoot.x += footDeltaL;
      this.lower.toLeftFoot.x += footDeltaL;
      this.lower.fromLeftFoot.x += footDeltaL;
      this.lower.currentRightFoot.x += footDeltaR;
      this.lower.toRightFoot.x += footDeltaR;
      this.lower.fromRightFoot.x += footDeltaR;
      if (this.lower.motionKind === 'step') {
        this.lower.currentPelvis.copy(this.lower.toPelvis);
        this.lower.currentPelvisPitch = this.lower.toPelvisPitch;
        this.lower.currentPelvisQuat.copy(this.lower.toPelvisQuat);
        this.lower.currentLeftFoot.copy(this.lower.toLeftFoot);
        this.lower.currentRightFoot.copy(this.lower.toRightFoot);
        this.lower.mode = 'idle';
        this.lower.motionKind = 'pose';
        this.lower.stepPlan = null;
      }
    }

    const curLowerPose = this.getCurrentLowerPose();
    this.applyPoseToAdapter(curLowerPose, {
      torsoYaw: this.upper.currentTorsoYaw,
      torsoPitch: this.upper.effectiveTorsoPitch,
      torsoRoll: this.upper.currentTorsoRoll,
      headRelYaw: this.upper.currentHeadRelYaw,
      headRelPitch: this.upper.currentHeadRelPitch,
    });

    for (const side of ['left', 'right'] as const) {
      const posedAnchor = nextAdapter.getPosedArmAnchor(
        side,
        this.upper.currentTorsoYaw,
        this.upper.effectiveTorsoPitch,
        curLowerPose,
        this.upper.currentTorsoRoll
      );
      const st = this.states[side];

      if (!posedAnchor) {
        st.mode = 'idle_hold';
        st.isAtRest = true;
        st.currentElbowHint = null;
        st.fromElbowHint = null;
        st.toElbowHint = null;
        continue;
      }

      if (!prevAdapter || !prevAdapter.hasCapability(side)) {
        const solved = nextAdapter.solveArmToTarget(
          side,
          posedAnchor.restWristLocal,
          st.currentElbowHint
        );
        const initPt = solved ?? posedAnchor.restWristLocal;
        st.mode = 'idle_hold';
        st.isAtRest = true;
        st.currentWrist.copy(initPt);
        st.dragTargetWrist.copy(initPt);
        st.animFrom.copy(initPt);
        st.animTo.copy(initPt);
        continue;
      }

      const prevAnchor =
        prevAdapter.getPosedArmAnchor(
          side,
          this.upper.currentTorsoYaw,
          this.upper.effectiveTorsoPitch,
          curLowerPose,
          this.upper.currentTorsoRoll
        ) ?? prevAdapter.getCapability(side)!;

      const mappedTarget = st.isAtRest
        ? posedAnchor.restWristLocal.clone()
        : st.currentWrist
            .clone()
            .sub(prevAnchor.shoulderOriginLocal)
            .multiplyScalar(posedAnchor.armLength / Math.max(0.1, prevAnchor.armLength))
            .add(posedAnchor.shoulderOriginLocal);

      if (st.currentElbowHint) {
        st.currentElbowHint = st.currentElbowHint
          .clone()
          .sub(prevAnchor.shoulderOriginLocal)
          .multiplyScalar(posedAnchor.armLength / Math.max(0.1, prevAnchor.armLength))
          .add(posedAnchor.shoulderOriginLocal);
      }

      const solved =
        nextAdapter.solveArmToTarget(side, mappedTarget, st.currentElbowHint) ?? mappedTarget;
      st.currentWrist.copy(solved);
      st.dragTargetWrist.copy(solved);
      if (st.mode === 'animating') {
        st.animFrom.copy(solved);
        const targetLower = this.getTargetLowerPose();
        const targetAnchor =
          nextAdapter.getPosedArmAnchor(
            side,
            this.upper.toTorsoYaw,
            this.upper.toTorsoPitch,
            targetLower,
            this.upper.toTorsoRoll
          ) ?? posedAnchor;
        const prevTargetAnchor =
          prevAdapter.getPosedArmAnchor(
            side,
            this.upper.toTorsoYaw,
            this.upper.toTorsoPitch,
            targetLower,
            this.upper.toTorsoRoll
          ) ?? prevAnchor;
        const mappedTo = st.animTo
          .clone()
          .sub(prevTargetAnchor.shoulderOriginLocal)
          .multiplyScalar(targetAnchor.armLength / Math.max(0.1, prevTargetAnchor.armLength))
          .add(targetAnchor.shoulderOriginLocal);
        st.animTo.copy(mappedTo);
      } else {
        st.mode = 'idle_hold';
      }
    }
  }

  public beginHandDrag(side: ArmSide): boolean {
    if (!this.canGrabHand(side)) return false;
    const st = this.states[side];
    st.mode = 'user_dragging';
    st.isAtRest = false;
    st.currentElbowHint = null;
    st.toElbowHint = null;
    st.fromElbowHint = null;
    st.dragTargetWrist.copy(st.currentWrist);
    return true;
  }

  public updateHandDragTarget(side: ArmSide, desiredWristLocal: THREE.Vector3): void {
    const st = this.states[side];
    if (st.mode !== 'user_dragging') return;
    st.dragTargetWrist.copy(desiredWristLocal);
  }

  /**
   * Releases the held hand right where it currently is (no reset snap, no pose lock).
   * If a conflicting sequence step was waiting on this hand, resumes cleanly from the live pose.
   */
  public endHandDrag(side: ArmSide, flushPendingAi: boolean): ActionDispatchResult | null {
    const st = this.states[side];
    if (st.mode !== 'user_dragging') return null;
    st.mode = 'idle_hold';
    st.isAtRest = false;

    const seq = this.activeSequence;
    const stillConflicting =
      seq && seq.remaining.length > 0
        ? this.doesActionConflictWithDraggedHands(seq.remaining[0], this.getDraggedSides())
        : this.getDraggedSides().length > 0;

    if (
      flushPendingAi &&
      !stillConflicting &&
      seq &&
      seq.generation === this.sequenceGeneration &&
      seq.waitingForHandRelease
    ) {
      seq.waitingForHandRelease = false;
      seq.deferredNotified = false;
      if (!this.isStepInProgress() && !this.isAnyAnimationRunning()) {
        return this.advanceSequenceStep(false);
      }
      seq.waitingForAnimFinish = true;
    }
    return null;
  }

  private getDraggedSides(): ArmSide[] {
    const out: ArmSide[] = [];
    if (this.states.left.mode === 'user_dragging') out.push('left');
    if (this.states.right.mode === 'user_dragging') out.push('right');
    return out;
  }

  private doesActionConflictWithDraggedHands(
    action: CharacterAction,
    draggedSides: ArmSide[]
  ): boolean {
    if (draggedSides.length === 0) return false;
    if (action.type === 'head') {
      return false;
    }
    if (
      action.type === 'torso' ||
      action.type === 'step' ||
      action.type === 'lie' ||
      action.type === 'intimate'
    ) {
      return true;
    }
    if (action.type === 'reach') {
      return draggedSides.includes(action.hand);
    }
    if (action.type === 'relax') {
      return action.hand === 'both' || draggedSides.includes(action.hand);
    }
    if (action.type === 'pose') {
      if (
        action.pelvisTarget !== undefined ||
        action.leftFoot !== undefined ||
        action.rightFoot !== undefined
      ) {
        return true;
      }
      if (action.torsoLookAt !== undefined) return true;
      if (action.leftHand !== undefined && draggedSides.includes('left')) return true;
      if (action.rightHand !== undefined && draggedSides.includes('right')) return true;
      return false;
    }
    return false;
  }

  private isActionRejectedBySeatedState(action: CharacterAction): boolean {
    if (action.type !== 'step' || !this.adapter) return false;
    const restPelvisY = this.adapter.lowerBodyCapability.restPelvis.y;
    return (
      this.lower.currentPostureMode !== 'standing' ||
      this.lower.toPostureMode !== 'standing' ||
      this.isSeatedPose() ||
      this.lower.toPelvis.y < restPelvisY - 0.12
    );
  }

  public dispatchCharacterAction(action: CharacterAction): ActionDispatchResult {
    return this.dispatchActionSequence([action]);
  }

  /**
   * Queues 1..3 actions to execute sequentially, evaluating each step against the
   * character's live posture at the moment that step starts.
   * Replaces any unexecuted tail from an older reply without stacking infinitely.
   */
  public dispatchActionSequence(
    actions: readonly CharacterAction[],
    options?: SequenceExecutionOptions
  ): ActionDispatchResult {
    const adapter = this.adapter;
    if (!adapter) {
      return { accepted: false, statusMessage: '模型尚未就绪' };
    }

    const capped = actions.slice(0, MAX_ACTION_SEQUENCE_LENGTH);
    if (capped.length === 0) {
      return { accepted: false, statusMessage: '未检测到有效动作指令，已保持当前姿势' };
    }

    // Opt-in gate check: never accept intimate commands when Intimate Mode is OFF
    if (capped.some((item) => item.type === 'intimate')) {
      const playerState = this.bedContext?.getPlayerState();
      if (!playerState?.intimateModeActive) {
        return {
          accepted: false,
          statusMessage: '需先手动开启「进入双人亲密」模式后才能执行亲密摆位',
        };
      }
    }

    // Never allow seated/bed step commands to replace an unrelated waiting sequence or steal hands
    if (!this.isStepInProgress() && this.isActionRejectedBySeatedState(capped[0])) {
      return {
        accepted: false,
        statusMessage:
          this.lower.currentPostureMode === 'lying' || this.lower.currentPostureMode === 'bed_edge'
            ? '当前在床上或床沿，请先站起来再迈步'
            : '当前正坐着，请先站起来再迈步',
      };
    }

    const generation = ++this.sequenceGeneration;
    this.activeSequence = {
      generation,
      remaining: [...capped],
      waitingForHandRelease: false,
      waitingForStepSettle: false,
      waitingForAnimFinish: false,
      dwellRemainingSec: 0,
      deferredNotified: false,
      haltedInvalidAfterPrefix: Boolean(options?.haltedInvalidAfterPrefix),
    };

    if (this.isStepInProgress()) {
      this.activeSequence.waitingForStepSettle = true;
      this.activeSequence.deferredNotified = true;
      return {
        accepted: true,
        deferred: true,
        statusMessage: '正在迈步，落脚站稳后再接最新动作',
      };
    }

    return (
      this.advanceSequenceStep(true) ?? {
        accepted: false,
        statusMessage: '已保持当前姿势',
      }
    );
  }

  private advanceSequenceStep(isInitialSyncCall: boolean): ActionDispatchResult | null {
    const seq = this.activeSequence;
    if (!seq || seq.generation !== this.sequenceGeneration || !this.adapter) {
      return null;
    }

    if (seq.remaining.length === 0) {
      const hadHaltedInvalid = seq.haltedInvalidAfterPrefix;
      this.activeSequence = null;
      if (hadHaltedInvalid) {
        return {
          accepted: false,
          statusMessage: '后续动作格式无效，已停止并保持当前姿势',
        };
      }
      return null;
    }

    const next = seq.remaining[0];

    // Re-check opt-in intimate mode right before executing any queued intimate step
    if (next.type === 'intimate') {
      const playerState = this.bedContext?.getPlayerState();
      if (!playerState?.intimateModeActive) {
        this.activeSequence = null;
        return {
          accepted: false,
          statusMessage: '已退出双人亲密模式，待执行的亲密动作已清空',
        };
      }
    }

    // Re-check seated/bed step constraint right before this step starts
    if (this.isActionRejectedBySeatedState(next)) {
      this.activeSequence = null;
      return {
        accepted: false,
        statusMessage:
          this.lower.currentPostureMode === 'lying' || this.lower.currentPostureMode === 'bed_edge'
            ? '当前在床上或床沿，请先站起来再迈步'
            : '当前正坐着，请先站起来再迈步',
      };
    }

    // If character is mid-stand/mid-sit lower-body transition and next step needs a clean stance
    if (next.type === 'step' && this.lower.mode === 'animating') {
      seq.waitingForStepSettle = true;
      if (!seq.deferredNotified) {
        seq.deferredNotified = true;
        return {
          accepted: true,
          deferred: true,
          statusMessage: '正在调整重心，站稳后再迈步',
        };
      }
      return null;
    }

    const draggedSides = this.getDraggedSides();
    if (this.doesActionConflictWithDraggedHands(next, draggedSides)) {
      seq.waitingForHandRelease = true;
      seq.waitingForAnimFinish = false;
      seq.waitingForStepSettle = false;
      if (!seq.deferredNotified || isInitialSyncCall) {
        seq.deferredNotified = true;
        return {
          accepted: true,
          deferred: true,
          statusMessage: '正牵着手，已保留最新指令，松手后继续执行',
        };
      }
      return null;
    }

    if (!isInitialSyncCall && this.isAnyAnimationRunning()) {
      seq.waitingForAnimFinish = true;
      return null;
    }

    seq.remaining.shift();
    const res = this.executeSingleAction(next);

    // A stale generation guard in case a listener inside executeSingleAction changed generation
    if (seq.generation !== this.sequenceGeneration) {
      return res;
    }

    if (!res.accepted) {
      // Failure on this step halts this step AND all remaining steps in the sequence
      this.activeSequence = null;
      return res;
    }

    if (seq.remaining.length > 0 || seq.haltedInvalidAfterPrefix) {
      seq.waitingForHandRelease = false;
      seq.waitingForStepSettle = false;
      seq.waitingForAnimFinish = true;
      seq.deferredNotified = false;
      seq.dwellRemainingSec =
        next.type === 'step' ? 0.08 : next.type === 'lie' || next.type === 'intimate' ? 0.16 : 0.22;
    } else {
      this.activeSequence = null;
    }

    return res;
  }

  private executeSingleAction(action: CharacterAction): ActionDispatchResult {
    const adapter = this.adapter;
    if (!adapter) {
      return { accepted: false, statusMessage: '模型尚未就绪' };
    }

    if (action.type === 'step') {
      return this.dispatchStepAction(action);
    }

    if (action.type === 'lie') {
      return this.dispatchLieAction(action);
    }

    if (action.type === 'intimate') {
      return this.dispatchIntimateAction(action);
    }

    if (action.type === 'reach' || action.type === 'relax') {
      return this.dispatchHandAction(action);
    }

    if (action.type === 'head') {
      if (!adapter.upperBodyCapability.hasHead) {
        return {
          accepted: false,
          statusMessage:
            adapter.upperBodyCapability.missingReason ?? '当前模型缺少可驱动的颈/头骨骼',
        };
      }
      const durationSec = Math.max(0.24, (action.durationMs ?? 560) / 1000);
      const { relYaw, relPitch } = adapter.evaluateHeadLookAt(
        action.lookAt,
        this.upper.toTorsoYaw,
        this.upper.toTorsoPitch
      );
      this.upper.fromHeadRelYaw = this.upper.currentHeadRelYaw;
      this.upper.fromHeadRelPitch = this.upper.currentHeadRelPitch;
      this.upper.toHeadRelYaw = relYaw;
      this.upper.toHeadRelPitch = relPitch;
      this.upper.headAnimElapsed = 0;
      this.upper.headAnimDuration = durationSec;
      this.upper.headMode = 'animating';
      return { accepted: true };
    }

    if (action.type === 'torso') {
      return this.dispatchPoseAction({
        type: 'pose',
        torsoLookAt: action.lookAt,
        durationMs: action.durationMs,
      });
    }

    if (action.type === 'pose') {
      return this.dispatchPoseAction(action);
    }

    return { accepted: false };
  }

  private applyResolvedFullBodyPlan(
    plan: ResolvedFullBodyPosePlan,
    explicitDurationMs?: number
  ): ActionDispatchResult {
    const adapter = this.adapter!;
    const currentLower = this.getCurrentLowerPose();
    const targetLower = plan.lowerPose;
    const nextPosture = targetLower.postureMode ?? 'lying';

    this.updateMattressConstraintForPose(
      nextPosture,
      plan.playerExclusionCenterRoot,
      plan.playerExclusionRadius,
      plan.playerExclusionCapsuleA,
      plan.playerExclusionCapsuleB
    );

    this.latestPlayerProxyJoints = plan.playerProxyJoints ?? null;
    this.playerProxyChangeListener?.(this.latestPlayerProxyJoints);

    const clearancePose =
      this.bedContext && adapter.profile
        ? buildClearanceWaypointPlan(
            currentLower,
            targetLower,
            plan.playerExclusionCapsuleA ?? null,
            plan.playerExclusionCapsuleB ?? null,
            this.bedContext.bed,
            adapter.profile
          )
        : null;

    const pelvisDist = currentLower.pelvisPos.distanceTo(targetLower.pelvisPos);
    const quatDot = Math.abs(
      currentLower.pelvisQuat
        ? currentLower.pelvisQuat.dot(targetLower.pelvisQuat ?? new THREE.Quaternion())
        : 1
    );
    const rotRad = 2 * Math.acos(clamp(quatDot, 0, 1));
    const postureShift =
      this.lower.currentPostureMode !== nextPosture ? 0.25 : 0;
    const defaultDurationSec = clearancePose
      ? clamp(1.24 + pelvisDist * 0.35 + rotRad * 0.14, 1.32, 1.62)
      : clamp(0.72 + pelvisDist * 0.45 + rotRad * 0.22 + postureShift, 0.76, 1.26);
    const durationSec = Math.max(
      clearancePose ? 1.18 : 0.34,
      (explicitDurationMs ?? defaultDurationSec * 1000) / 1000
    );

    this.lower.motionKind = 'pose';
    this.lower.stepPlan = null;
    this.lower.clearancePose = clearancePose;
    this.lower.fromPelvis.copy(this.lower.currentPelvis);
    this.lower.fromPelvisPitch = this.lower.currentPelvisPitch;
    this.lower.fromPelvisQuat.copy(this.lower.currentPelvisQuat);
    this.lower.fromLeftFoot.copy(this.lower.currentLeftFoot);
    this.lower.fromRightFoot.copy(this.lower.currentRightFoot);
    this.lower.fromLeftKneeHint = cloneOptVec(this.lower.currentLeftKneeHint);
    this.lower.fromRightKneeHint = cloneOptVec(this.lower.currentRightKneeHint);
    this.lower.fromPostureMode = this.lower.currentPostureMode;

    this.lower.toPelvis.copy(targetLower.pelvisPos);
    this.lower.toPelvisPitch = targetLower.pelvisPitch;
    this.lower.toPelvisQuat.copy(targetLower.pelvisQuat ?? new THREE.Quaternion());
    this.lower.toLeftFoot.copy(targetLower.leftFootPos);
    this.lower.toRightFoot.copy(targetLower.rightFootPos);
    this.lower.toLeftKneeHint = cloneOptVec(targetLower.leftKneeHint);
    this.lower.toRightKneeHint = cloneOptVec(targetLower.rightKneeHint);
    this.lower.toPostureMode = nextPosture;

    this.lower.animElapsed = 0;
    this.lower.animDuration = durationSec;
    this.lower.mode = 'animating';

    const up = plan.upperOrientation;
    if (adapter.upperBodyCapability.hasTorso) {
      this.upper.fromTorsoYaw = this.upper.currentTorsoYaw;
      this.upper.fromTorsoPitch = this.upper.effectiveTorsoPitch;
      this.upper.fromTorsoRoll = this.upper.currentTorsoRoll;
      this.upper.currentTorsoPitch = this.upper.effectiveTorsoPitch;
      this.upper.toTorsoYaw = up.torsoYaw;
      this.upper.toTorsoPitch = up.torsoPitch;
      this.upper.toTorsoRoll = up.torsoRoll ?? 0;
      this.upper.torsoAnimElapsed = 0;
      this.upper.torsoAnimDuration = durationSec;
      this.upper.torsoMode = 'animating';
    }

    if (adapter.upperBodyCapability.hasHead) {
      this.upper.fromHeadRelYaw = this.upper.currentHeadRelYaw;
      this.upper.fromHeadRelPitch = this.upper.currentHeadRelPitch;
      this.upper.toHeadRelYaw = up.headRelYaw;
      this.upper.toHeadRelPitch = up.headRelPitch;
      this.upper.headAnimElapsed = 0;
      this.upper.headAnimDuration = Math.max(0.26, durationSec * 0.88);
      this.upper.headMode = 'animating';
    }

    const armSpecs: Array<{
      side: ArmSide;
      hand: ResolvedFullBodyPosePlan['leftHand'];
      elbow: ResolvedFullBodyPosePlan['leftElbow'];
    }> = [
      { side: 'left', hand: plan.leftHand, elbow: plan.leftElbow },
      { side: 'right', hand: plan.rightHand, elbow: plan.rightElbow },
    ];

    for (const { side, hand, elbow } of armSpecs) {
      const st = this.states[side];
      if (st.mode === 'user_dragging' || !adapter.hasCapability(side)) continue;

      const targetAnchor = adapter.getPosedArmAnchor(
        side,
        up.torsoYaw,
        up.torsoPitch,
        targetLower,
        up.torsoRoll ?? 0
      );
      if (!targetAnchor) continue;

      const nextElbowWorld =
        elbow && elbow !== null
          ? resolveReachTargetInPoseFrame(
              elbow,
              targetAnchor.shoulderOriginLocal,
              targetAnchor.armLength,
              targetAnchor.chestWorldQuat
            )
          : null;

      st.fromElbowHint = cloneOptVec(st.currentElbowHint);
      st.toElbowHint = nextElbowWorld;

      if (hand === undefined || hand === null) {
        st.isAtRest = nextPosture !== 'lying';
        st.animFrom.copy(st.currentWrist);
        st.animTo.copy(targetAnchor.restWristLocal);
        st.animElapsed = 0;
        st.animDuration = durationSec;
        st.mode = 'animating';
      } else {
        st.isAtRest = false;
        const wristLocal = resolveReachTargetInPoseFrame(
          hand,
          targetAnchor.shoulderOriginLocal,
          targetAnchor.armLength,
          targetAnchor.chestWorldQuat
        );
        st.animFrom.copy(st.currentWrist);
        st.animTo.copy(wristLocal);
        st.animElapsed = 0;
        st.animDuration = durationSec;
        st.mode = 'animating';
      }
    }

    return {
      accepted: true,
      statusMessage: plan.statusMessage,
    };
  }

  private dispatchLieAction(action: LieAction): ActionDispatchResult {
    const adapter = this.adapter;
    if (!adapter) {
      return { accepted: false, statusMessage: '模型尚未就绪' };
    }
    if (!this.bedContext || !adapter.profile) {
      return { accepted: false, statusMessage: '当前场景未配置床面参照' };
    }
    if (!adapter.lowerBodyCapability.hasPelvis || !adapter.lowerBodyCapability.hasLegs) {
      return {
        accepted: false,
        statusMessage:
          adapter.lowerBodyCapability.missingReason ?? '当前模型缺少骨盆或下肢骨骼，无法上床调整姿势',
      };
    }

    const res = evaluateLieOnBed(
      action,
      this.bedContext.bed,
      adapter.profile,
      this.getCurrentLowerPose(),
      this.lower.currentPostureMode
    );
    if (!res.ok) {
      return { accepted: false, statusMessage: res.reason };
    }
    this.lastActiveIntimateAction = null;
    return this.applyResolvedFullBodyPlan(res.plan, action.durationMs);
  }

  private dispatchIntimateAction(action: IntimateAction): ActionDispatchResult {
    const adapter = this.adapter;
    if (!adapter) {
      return { accepted: false, statusMessage: '模型尚未就绪' };
    }
    if (!this.bedContext || !adapter.profile) {
      return { accepted: false, statusMessage: '当前场景未配置床面或玩家参照' };
    }
    if (!adapter.lowerBodyCapability.hasPelvis || !adapter.lowerBodyCapability.hasLegs) {
      return {
        accepted: false,
        statusMessage:
          adapter.lowerBodyCapability.missingReason ?? '当前模型缺少骨盆或下肢骨骼，无法摆位',
      };
    }

    const playerState = this.bedContext.getPlayerState();
    const res = evaluateIntimatePose(
      action,
      playerState,
      this.bedContext.bed,
      adapter.profile,
      this.getCurrentLowerPose(),
      this.lower.currentPostureMode
    );
    if (!res.ok) {
      return { accepted: false, statusMessage: res.reason };
    }
    this.lastActiveIntimateAction = action;
    return this.applyResolvedFullBodyPlan(res.plan, action.durationMs);
  }

  private dispatchStepAction(action: StepAction): ActionDispatchResult {
    const adapter = this.adapter;
    if (!adapter) {
      return { accepted: false, statusMessage: '模型尚未就绪' };
    }
    if (!adapter.lowerBodyCapability.hasPelvis || !adapter.lowerBodyCapability.hasLegs) {
      return {
        accepted: false,
        statusMessage:
          adapter.lowerBodyCapability.missingReason ?? '当前模型缺少骨盆或下肢骨骼，无法迈步',
      };
    }

    const currentLower = this.getCurrentLowerPose();
    const evaluated = adapter.evaluateStepPose(action.foot, action.target, currentLower);
    if (!evaluated.ok) {
      return {
        accepted: false,
        statusMessage: evaluated.reason,
      };
    }

    this.updateMattressConstraintForPose('standing');
    const plan = evaluated.plan;
    const stepTravel = plan.fromSwingFootPos.distanceTo(plan.toSwingFootPos);
    const defaultDurationSec = clamp(0.94 + stepTravel * 0.9, 0.98, 1.32);
    const durationSec = Math.max(0.45, (action.durationMs ?? defaultDurationSec * 1000) / 1000);

    this.lower.motionKind = 'step';
    this.lower.stepPlan = plan;
    this.lower.fromPelvis.copy(plan.fromPelvis);
    this.lower.fromPelvisPitch = plan.fromPelvisPitch;
    this.lower.fromPelvisQuat.copy(this.lower.currentPelvisQuat);
    this.lower.fromLeftFoot.copy(currentLower.leftFootPos);
    this.lower.fromRightFoot.copy(currentLower.rightFootPos);
    this.lower.fromLeftKneeHint = null;
    this.lower.fromRightKneeHint = null;
    this.lower.fromPostureMode = 'standing';

    this.lower.toPelvis.copy(plan.toPelvis);
    this.lower.toPelvisPitch = plan.toPelvisPitch;
    this.lower.toPelvisQuat.identity();
    this.lower.toLeftFoot.copy(plan.foot === 'left' ? plan.toSwingFootPos : plan.stanceFootPos);
    this.lower.toRightFoot.copy(plan.foot === 'right' ? plan.toSwingFootPos : plan.stanceFootPos);
    this.lower.toLeftKneeHint = null;
    this.lower.toRightKneeHint = null;
    this.lower.toPostureMode = 'standing';

    this.lower.animElapsed = 0;
    this.lower.animDuration = durationSec;
    this.lower.mode = 'animating';

    return {
      accepted: true,
      statusMessage: plan.wasClamped ? '目标点位过远，已限制在自然可达步幅内' : undefined,
    };
  }

  private dispatchPoseAction(action: UpperBodyPoseAction): ActionDispatchResult {
    const adapter = this.adapter;
    if (!adapter) {
      return { accepted: false, statusMessage: '模型尚未就绪' };
    }

    const hasLowerCommand =
      action.pelvisTarget !== undefined ||
      action.leftFoot !== undefined ||
      action.rightFoot !== undefined;

    let targetLowerPose: LowerBodyPose = this.getTargetLowerPose();
    let defaultDurationSec = 0.76;

    // 1. Validate and solve lower-body stance FIRST (keep existing pose intact on unreachable/invalid target!)
    if (hasLowerCommand) {
      if (!adapter.lowerBodyCapability.hasPelvis || !adapter.lowerBodyCapability.hasLegs) {
        return {
          accepted: false,
          statusMessage:
            adapter.lowerBodyCapability.missingReason ?? '当前模型缺少骨盆或下肢骨骼，已保持原姿势',
        };
      }

      const currentLower = this.getCurrentLowerPose();
      // If returning cleanly to standing rest (`pelvisTarget: null` while lying/on-bed), reset quaternion & bed constraints
      const resettingFromBed =
        action.pelvisTarget === null &&
        (this.lower.currentPostureMode === 'lying' || this.lower.currentPostureMode === 'bed_edge');
      const lowerRes = adapter.evaluateLowerBodyPose(
        action.pelvisTarget,
        action.leftFoot,
        action.rightFoot,
        resettingFromBed
          ? {
              pelvisPos: currentLower.pelvisPos.clone(),
              pelvisPitch: 0,
              leftFootPos: adapter.lowerBodyCapability.restLeftFoot.clone(),
              rightFootPos: adapter.lowerBodyCapability.restRightFoot.clone(),
            }
          : currentLower
      );
      if (!lowerRes.ok) {
        return {
          accepted: false,
          statusMessage: lowerRes.reason,
        };
      }
      targetLowerPose = lowerRes.pose;
      const pelvisDelta = targetLowerPose.pelvisPos.distanceTo(currentLower.pelvisPos);
      defaultDurationSec = resettingFromBed ? 1.12 : pelvisDelta > 0.14 ? 1.02 : 0.72;
    }

    const durationSec = Math.max(0.28, (action.durationMs ?? defaultDurationSec * 1000) / 1000);
    const warnings: string[] = [];

    if (hasLowerCommand) {
      const nextPosture = targetLowerPose.postureMode ?? 'standing';
      this.lastActiveIntimateAction = null;
      this.latestPlayerProxyJoints = null;
      this.playerProxyChangeListener?.(null);
      this.updateMattressConstraintForPose(nextPosture);

      this.lower.motionKind = 'pose';
      this.lower.stepPlan = null;
      this.lower.clearancePose = null;
      this.lower.fromPelvis.copy(this.lower.currentPelvis);
      this.lower.fromPelvisPitch = this.lower.currentPelvisPitch;
      this.lower.fromPelvisQuat.copy(this.lower.currentPelvisQuat);
      this.lower.fromLeftFoot.copy(this.lower.currentLeftFoot);
      this.lower.fromRightFoot.copy(this.lower.currentRightFoot);
      this.lower.fromLeftKneeHint = cloneOptVec(this.lower.currentLeftKneeHint);
      this.lower.fromRightKneeHint = cloneOptVec(this.lower.currentRightKneeHint);
      this.lower.fromPostureMode = this.lower.currentPostureMode;

      this.lower.toPelvis.copy(targetLowerPose.pelvisPos);
      this.lower.toPelvisPitch = targetLowerPose.pelvisPitch;
      this.lower.toPelvisQuat.copy(targetLowerPose.pelvisQuat ?? new THREE.Quaternion());
      this.lower.toLeftFoot.copy(targetLowerPose.leftFootPos);
      this.lower.toRightFoot.copy(targetLowerPose.rightFootPos);
      this.lower.toLeftKneeHint = cloneOptVec(targetLowerPose.leftKneeHint);
      this.lower.toRightKneeHint = cloneOptVec(targetLowerPose.rightKneeHint);
      this.lower.toPostureMode = nextPosture;

      this.lower.animElapsed = 0;
      this.lower.animDuration = durationSec;
      this.lower.mode = 'animating';

      if (nextPosture === 'standing' || nextPosture === 'seated') {
        this.upper.fromTorsoRoll = this.upper.currentTorsoRoll;
        this.upper.toTorsoRoll = 0;
        this.upper.torsoAnimElapsed = 0;
        this.upper.torsoAnimDuration = durationSec;
        this.upper.torsoMode = 'animating';
      }
    }

    // 2. Resolve target torso orientation
    let targetTorsoYaw = this.upper.toTorsoYaw;
    let targetTorsoPitch = this.upper.toTorsoPitch;
    const targetTorsoRoll =
      hasLowerCommand &&
      (targetLowerPose.postureMode === 'standing' || targetLowerPose.postureMode === 'seated')
        ? 0
        : this.upper.toTorsoRoll;

    if (action.torsoLookAt !== undefined) {
      if (!adapter.upperBodyCapability.hasTorso) {
        warnings.push(
          adapter.upperBodyCapability.missingReason ?? '当前模型缺少可驱动的 Spine/Chest 骨骼'
        );
      } else {
        const evaluated = adapter.evaluateTorsoLookAt(action.torsoLookAt);
        targetTorsoYaw = evaluated.yaw;
        targetTorsoPitch = evaluated.pitch;
        this.upper.fromTorsoYaw = this.upper.currentTorsoYaw;
        this.upper.fromTorsoPitch = this.upper.effectiveTorsoPitch;
        this.upper.fromTorsoRoll = this.upper.currentTorsoRoll;
        this.upper.currentTorsoPitch = this.upper.effectiveTorsoPitch;
        this.upper.toTorsoYaw = targetTorsoYaw;
        this.upper.toTorsoPitch = targetTorsoPitch;
        this.upper.toTorsoRoll = targetTorsoRoll;
        this.upper.torsoAnimElapsed = 0;
        this.upper.torsoAnimDuration = durationSec;
        this.upper.torsoMode = 'animating';
      }
    }

    // 3. Resolve target head orientation relative to the NEW torso orientation
    if (action.headLookAt !== undefined) {
      if (!adapter.upperBodyCapability.hasHead) {
        warnings.push(
          adapter.upperBodyCapability.missingReason ?? '当前模型缺少可驱动的 Neck/Head 骨骼'
        );
      } else {
        const evaluatedHead = adapter.evaluateHeadLookAt(
          action.headLookAt,
          targetTorsoYaw,
          targetTorsoPitch
        );
        this.upper.fromHeadRelYaw = this.upper.currentHeadRelYaw;
        this.upper.fromHeadRelPitch = this.upper.currentHeadRelPitch;
        this.upper.toHeadRelYaw = evaluatedHead.relYaw;
        this.upper.toHeadRelPitch = evaluatedHead.relPitch;
        this.upper.headAnimElapsed = 0;
        this.upper.headAnimDuration = Math.max(0.24, durationSec * 0.88);
        this.upper.headMode = 'animating';
      }
    }

    // 4. Solve wrist targets using the LIVE target pelvis + torso shoulder anchor!
    const handMap: Array<{ side: ArmSide; target: UpperBodyPoseAction['leftHand'] }> = [
      { side: 'left', target: action.leftHand },
      { side: 'right', target: action.rightHand },
    ];
    const useChestFrame =
      targetLowerPose.postureMode === 'lying' || targetLowerPose.postureMode === 'bed_edge';

    for (const { side, target } of handMap) {
      const st = this.states[side];
      if (st.mode === 'user_dragging') continue;

      if (target !== undefined && !adapter.hasCapability(side)) {
        const sideLabel = side === 'left' ? '左手' : '右手';
        warnings.push(`当前模型未启用${sideLabel}骨骼`);
        continue;
      }

      const targetAnchor = adapter.getPosedArmAnchor(
        side,
        targetTorsoYaw,
        targetTorsoPitch,
        targetLowerPose,
        targetTorsoRoll
      );
      if (!targetAnchor) continue;

      if (target === undefined) {
        if (st.isAtRest && (action.torsoLookAt !== undefined || hasLowerCommand)) {
          st.fromElbowHint = cloneOptVec(st.currentElbowHint);
          st.toElbowHint = null;
          st.animFrom.copy(st.currentWrist);
          st.animTo.copy(targetAnchor.restWristLocal);
          st.animElapsed = 0;
          st.animDuration = durationSec;
          st.mode = 'animating';
        }
        continue;
      }

      if (target === null) {
        st.isAtRest = true;
        st.fromElbowHint = cloneOptVec(st.currentElbowHint);
        st.toElbowHint = null;
        st.animFrom.copy(st.currentWrist);
        st.animTo.copy(targetAnchor.restWristLocal);
        st.animElapsed = 0;
        st.animDuration = durationSec;
        st.mode = 'animating';
      } else {
        st.isAtRest = false;
        const targetLocal = useChestFrame
          ? resolveReachTargetInPoseFrame(
              target,
              targetAnchor.shoulderOriginLocal,
              targetAnchor.armLength,
              targetAnchor.chestWorldQuat
            )
          : resolveReachTargetToCharLocal(
              target,
              targetAnchor.shoulderOriginLocal,
              targetAnchor.armLength
            );
        st.fromElbowHint = cloneOptVec(st.currentElbowHint);
        st.toElbowHint = null;
        st.animFrom.copy(st.currentWrist);
        st.animTo.copy(targetLocal);
        st.animElapsed = 0;
        st.animDuration = durationSec;
        st.mode = 'animating';
      }
    }

    return {
      accepted: true,
      statusMessage: warnings.length > 0 ? warnings[0] : undefined,
    };
  }

  public dispatchHandAction(action: ActiveHandAction): ActionDispatchResult {
    const adapter = this.adapter;
    if (!adapter) {
      return { accepted: false, statusMessage: '模型尚未就绪' };
    }

    const sides: ArmSide[] =
      action.type === 'reach'
        ? [action.hand]
        : action.hand === 'both'
          ? ['left', 'right']
          : [action.hand];

    const validSides = sides.filter((s) => adapter.hasCapability(s));
    if (validSides.length === 0) {
      const missingSide = sides[0];
      const sideLabel = missingSide === 'left' ? '左手' : '右手';
      return {
        accepted: false,
        unavailableHand: missingSide,
        statusMessage: `当前模型未启用${sideLabel}骨骼，仅支持已配置手臂`,
      };
    }

    const activeTorsoYaw =
      this.upper.torsoMode === 'animating' ? this.upper.toTorsoYaw : this.upper.currentTorsoYaw;
    const activeTorsoPitch =
      this.upper.torsoMode === 'animating'
        ? this.upper.toTorsoPitch
        : this.upper.currentTorsoPitch;
    const activeTorsoRoll =
      this.upper.torsoMode === 'animating'
        ? this.upper.toTorsoRoll
        : this.upper.currentTorsoRoll;
    const activeLower = this.getTargetLowerPose();
    const useChestFrame =
      activeLower.postureMode === 'lying' || activeLower.postureMode === 'bed_edge';

    for (const side of validSides) {
      const st = this.states[side];
      if (st.mode === 'user_dragging') continue;

      const posedAnchor = adapter.getPosedArmAnchor(
        side,
        activeTorsoYaw,
        activeTorsoPitch,
        activeLower,
        activeTorsoRoll
      );
      if (!posedAnchor) continue;

      const durationSec = action.durationMs ? action.durationMs / 1000 : 0.68;
      st.fromElbowHint = cloneOptVec(st.currentElbowHint);
      st.toElbowHint = null;
      if (action.type === 'reach') {
        st.isAtRest = false;
        st.animFrom.copy(st.currentWrist);
        st.animTo.copy(
          useChestFrame
            ? resolveReachTargetInPoseFrame(
                action.target,
                posedAnchor.shoulderOriginLocal,
                posedAnchor.armLength,
                posedAnchor.chestWorldQuat
              )
            : resolveReachTargetToCharLocal(
                action.target,
                posedAnchor.shoulderOriginLocal,
                posedAnchor.armLength
              )
        );
      } else {
        st.isAtRest = activeLower.postureMode !== 'lying';
        st.animFrom.copy(st.currentWrist);
        st.animTo.copy(posedAnchor.restWristLocal);
      }
      st.animElapsed = 0;
      st.animDuration = Math.max(0.22, durationSec);
      st.mode = 'animating';
    }

    if (validSides.length < sides.length) {
      const activeLabel = validSides[0] === 'left' ? '左手' : '右手';
      return {
        accepted: true,
        statusMessage: `当前模型仅启用${activeLabel}响应`,
      };
    }

    return { accepted: true };
  }

  public step(deltaSec: number): void {
    const adapter = this.adapter;
    if (!adapter) return;

    const prevPelvisX = this.lower.currentPelvis.x;
    const prevPelvisY = this.lower.currentPelvis.y;
    const prevPelvisZ = this.lower.currentPelvis.z;

    // 1. Advance lower-body pelvis & feet with physical weight-transfer & mattress-clearance shaping
    let transientBalanceLean = 0;
    let transientBalanceRoll = 0;

    if (this.lower.mode === 'animating') {
      this.lower.animElapsed = Math.min(
        this.lower.animDuration,
        this.lower.animElapsed + deltaSec
      );
      const rawT = this.lower.animElapsed / Math.max(0.001, this.lower.animDuration);

      if (this.lower.motionKind === 'step' && this.lower.stepPlan) {
        const plan = this.lower.stepPlan;
        if (rawT <= 0.30) {
          const t1 = easeInOutCubic(clamp(rawT / 0.30, 0, 1));
          this.lower.currentPelvis.lerpVectors(plan.fromPelvis, plan.weightShiftPelvis, t1);
          this.lower.currentPelvisPitch = lerpNum(plan.fromPelvisPitch, 0, t1);
        } else if (rawT <= 0.72) {
          if (rawT <= 0.44) {
            this.lower.currentPelvis.copy(plan.weightShiftPelvis);
          } else {
            const t2 = easeInOutCubic(clamp((rawT - 0.44) / 0.28, 0, 1));
            this.lower.currentPelvis.lerpVectors(plan.weightShiftPelvis, plan.landingPelvis, t2);
          }
          this.lower.currentPelvisPitch = 0;
        } else {
          const p = clamp((rawT - 0.72) / 0.28, 0, 1);
          const t3 = easeInOutCubic(p);
          this.lower.currentPelvis.lerpVectors(plan.landingPelvis, plan.toPelvis, t3);
          this.lower.currentPelvis.y -= 0.005 * Math.sin(Math.PI * p);
          this.lower.currentPelvisPitch = plan.toPelvisPitch;
        }

        const swingTarget =
          plan.foot === 'left' ? this.lower.currentLeftFoot : this.lower.currentRightFoot;
        const stanceTarget =
          plan.foot === 'left' ? this.lower.currentRightFoot : this.lower.currentLeftFoot;

        stanceTarget.copy(plan.stanceFootPos);

        if (rawT <= 0.24) {
          swingTarget.copy(plan.fromSwingFootPos);
        } else if (rawT < 0.72) {
          const s = (rawT - 0.24) / 0.48;
          const hAlpha = easeInOutCubic(clamp((s - 0.05) / 0.90, 0, 1));
          const liftY = Math.pow(Math.sin(Math.PI * s), 0.82) * plan.peakLiftY;
          swingTarget.set(
            lerpNum(plan.fromSwingFootPos.x, plan.toSwingFootPos.x, hAlpha),
            liftY,
            lerpNum(plan.fromSwingFootPos.z, plan.toSwingFootPos.z, hAlpha)
          );
        } else {
          swingTarget.copy(plan.toSwingFootPos);
        }

        transientBalanceRoll =
          plan.peakTorsoRoll * Math.sin(Math.PI * clamp(rawT / 0.86, 0, 1));

        if (rawT >= 1) {
          this.lower.currentPelvis.copy(plan.toPelvis);
          this.lower.currentPelvisPitch = plan.toPelvisPitch;
          this.lower.currentPelvisQuat.copy(this.lower.toPelvisQuat);
          this.lower.currentLeftFoot.copy(this.lower.toLeftFoot);
          this.lower.currentRightFoot.copy(this.lower.toRightFoot);
          this.lower.currentPostureMode = this.lower.toPostureMode;
          this.lower.mode = 'idle';
          this.lower.motionKind = 'pose';
          this.lower.stepPlan = null;
          transientBalanceRoll = 0;
        }
      } else if (this.lower.clearancePose) {
        const cp = this.lower.clearancePose;
        const splitT = 0.48;
        if (rawT <= splitT) {
          const segT = easeInOutCubic(clamp(rawT / splitT, 0, 1));
          const cpQuat = cp.pelvisQuat ?? new THREE.Quaternion();
          this.lower.currentPelvis.lerpVectors(this.lower.fromPelvis, cp.pelvisPos, segT);
          this.lower.currentPelvisPitch = lerpNum(this.lower.fromPelvisPitch, cp.pelvisPitch, segT);
          this.lower.currentPelvisQuat.slerpQuaternions(this.lower.fromPelvisQuat, cpQuat, segT);
          this.lower.currentLeftFoot.lerpVectors(this.lower.fromLeftFoot, cp.leftFootPos, segT);
          this.lower.currentRightFoot.lerpVectors(this.lower.fromRightFoot, cp.rightFootPos, segT);
          this.lower.currentLeftKneeHint = lerpOptionalVec3(
            this.lower.fromLeftKneeHint,
            cp.leftKneeHint ?? null,
            segT
          );
          this.lower.currentRightKneeHint = lerpOptionalVec3(
            this.lower.fromRightKneeHint,
            cp.rightKneeHint ?? null,
            segT
          );
        } else {
          const segT = easeInOutCubic(clamp((rawT - splitT) / (1 - splitT), 0, 1));
          const cpQuat = cp.pelvisQuat ?? new THREE.Quaternion();
          this.lower.currentPelvis.lerpVectors(cp.pelvisPos, this.lower.toPelvis, segT);
          this.lower.currentPelvisPitch = lerpNum(cp.pelvisPitch, this.lower.toPelvisPitch, segT);
          this.lower.currentPelvisQuat.slerpQuaternions(cpQuat, this.lower.toPelvisQuat, segT);
          this.lower.currentLeftFoot.lerpVectors(cp.leftFootPos, this.lower.toLeftFoot, segT);
          this.lower.currentRightFoot.lerpVectors(cp.rightFootPos, this.lower.toRightFoot, segT);
          this.lower.currentLeftKneeHint = lerpOptionalVec3(
            cp.leftKneeHint ?? null,
            this.lower.toLeftKneeHint,
            segT
          );
          this.lower.currentRightKneeHint = lerpOptionalVec3(
            cp.rightKneeHint ?? null,
            this.lower.toRightKneeHint,
            segT
          );
        }
        this.lower.currentPostureMode = 'lying';
        if (rawT >= 1) {
          this.lower.currentPelvis.copy(this.lower.toPelvis);
          this.lower.currentPelvisPitch = this.lower.toPelvisPitch;
          this.lower.currentPelvisQuat.copy(this.lower.toPelvisQuat);
          this.lower.currentLeftFoot.copy(this.lower.toLeftFoot);
          this.lower.currentRightFoot.copy(this.lower.toRightFoot);
          this.lower.currentLeftKneeHint = cloneOptVec(this.lower.toLeftKneeHint);
          this.lower.currentRightKneeHint = cloneOptVec(this.lower.toRightKneeHint);
          this.lower.currentPostureMode = this.lower.toPostureMode;
          this.lower.clearancePose = null;
          this.lower.mode = 'idle';
          transientBalanceLean = 0;
        }
      } else {
        const enteringBed =
          this.lower.fromPostureMode !== 'lying' && this.lower.toPostureMode === 'lying';
        const leavingBed =
          this.lower.fromPostureMode === 'lying' && this.lower.toPostureMode !== 'lying';

        const eased = easeInOutCubic(rawT);
        let xAlpha = eased;
        let yAlpha = eased;
        let zAlpha = eased;
        let quatAlpha = eased;
        let footXAlpha = eased;
        let footYAlpha = eased;
        let footZAlpha = eased;
        let arcPelvisLift = 0;

        if (enteringBed) {
          // Lift ankles & knees clearly above mattressTopY early before swinging inward onto bed
          footYAlpha = easeInOutCubic(clamp(rawT / 0.48, 0, 1));
          footXAlpha = easeInOutCubic(clamp((rawT - 0.14) / 0.78, 0, 1));
          footZAlpha = easeInOutCubic(clamp((rawT - 0.12) / 0.82, 0, 1));
          quatAlpha = easeInOutCubic(clamp((rawT - 0.08) / 0.88, 0, 1));
          arcPelvisLift = 0.065 * Math.sin(Math.PI * rawT);
        } else if (leavingBed) {
          // Swing legs clear of bed edge first before dropping heels to floor
          footXAlpha = easeInOutCubic(clamp(rawT / 0.62, 0, 1));
          footZAlpha = easeInOutCubic(clamp(rawT / 0.72, 0, 1));
          footYAlpha = easeInOutCubic(clamp((rawT - 0.28) / 0.72, 0, 1));
          quatAlpha = easeInOutCubic(clamp(rawT / 0.85, 0, 1));
          arcPelvisLift = 0.075 * Math.sin(Math.PI * rawT);
        } else {
          const deltaY = this.lower.toPelvis.y - this.lower.fromPelvis.y;
          const verticalMag = Math.abs(deltaY);
          const transitionScale = clamp(verticalMag / 0.28, 0, 1);

          if (deltaY < -0.06) {
            zAlpha = easeInOutCubic(clamp(rawT / 0.86, 0, 1));
            transientBalanceLean = 0.21 * Math.sin(Math.PI * rawT) * transitionScale;
          } else if (deltaY > 0.06) {
            zAlpha = easeInOutCubic(clamp(rawT / 0.86, 0, 1));
            yAlpha = easeInOutCubic(Math.pow(rawT, 1.04));
            transientBalanceLean = 0.25 * Math.sin(Math.PI * rawT) * transitionScale;
          }
        }

        this.lower.currentPelvis.set(
          lerpNum(this.lower.fromPelvis.x, this.lower.toPelvis.x, xAlpha),
          lerpNum(this.lower.fromPelvis.y, this.lower.toPelvis.y, yAlpha) + arcPelvisLift,
          lerpNum(this.lower.fromPelvis.z, this.lower.toPelvis.z, zAlpha)
        );
        this.lower.currentPelvisPitch = lerpNum(
          this.lower.fromPelvisPitch,
          this.lower.toPelvisPitch,
          eased
        );
        this.lower.currentPelvisQuat.slerpQuaternions(
          this.lower.fromPelvisQuat,
          this.lower.toPelvisQuat,
          quatAlpha
        );

        this.lower.currentLeftFoot.set(
          lerpNum(this.lower.fromLeftFoot.x, this.lower.toLeftFoot.x, footXAlpha),
          lerpNum(this.lower.fromLeftFoot.y, this.lower.toLeftFoot.y, footYAlpha),
          lerpNum(this.lower.fromLeftFoot.z, this.lower.toLeftFoot.z, footZAlpha)
        );
        this.lower.currentRightFoot.set(
          lerpNum(this.lower.fromRightFoot.x, this.lower.toRightFoot.x, footXAlpha),
          lerpNum(this.lower.fromRightFoot.y, this.lower.toRightFoot.y, footYAlpha),
          lerpNum(this.lower.fromRightFoot.z, this.lower.toRightFoot.z, footZAlpha)
        );

        this.lower.currentLeftKneeHint = lerpOptionalVec3(
          this.lower.fromLeftKneeHint,
          this.lower.toLeftKneeHint,
          eased
        );
        this.lower.currentRightKneeHint = lerpOptionalVec3(
          this.lower.fromRightKneeHint,
          this.lower.toRightKneeHint,
          eased
        );

        this.lower.currentPostureMode =
          this.lower.toPostureMode === 'lying' || this.lower.fromPostureMode === 'lying'
            ? rawT >= 0.5 || this.lower.toPostureMode === 'lying'
              ? this.lower.toPostureMode
              : this.lower.fromPostureMode
            : this.lower.toPostureMode;

        if (rawT >= 1) {
          this.lower.currentPelvis.copy(this.lower.toPelvis);
          this.lower.currentPelvisPitch = this.lower.toPelvisPitch;
          this.lower.currentPelvisQuat.copy(this.lower.toPelvisQuat);
          this.lower.currentLeftFoot.copy(this.lower.toLeftFoot);
          this.lower.currentRightFoot.copy(this.lower.toRightFoot);
          this.lower.currentLeftKneeHint = cloneOptVec(this.lower.toLeftKneeHint);
          this.lower.currentRightKneeHint = cloneOptVec(this.lower.toRightKneeHint);
          this.lower.currentPostureMode = this.lower.toPostureMode;
          this.lower.clearancePose = null;
          this.lower.mode = 'idle';
          transientBalanceLean = 0;
        }
      }
    }

    const pelvisDeltaX = this.lower.currentPelvis.x - prevPelvisX;
    const pelvisDeltaY = this.lower.currentPelvis.y - prevPelvisY;
    const pelvisDeltaZ = this.lower.currentPelvis.z - prevPelvisZ;

    // 2. Advance upper-body torso & head interpolation
    if (this.upper.torsoMode === 'animating') {
      this.upper.torsoAnimElapsed = Math.min(
        this.upper.torsoAnimDuration,
        this.upper.torsoAnimElapsed + deltaSec
      );
      const rawT =
        this.upper.torsoAnimElapsed / Math.max(0.001, this.upper.torsoAnimDuration);
      const eased = easeInOutCubic(rawT);
      this.upper.currentTorsoYaw = lerpNum(
        this.upper.fromTorsoYaw,
        this.upper.toTorsoYaw,
        eased
      );
      this.upper.currentTorsoPitch = lerpNum(
        this.upper.fromTorsoPitch,
        this.upper.toTorsoPitch,
        eased
      );
      this.upper.currentTorsoRoll = lerpNum(
        this.upper.fromTorsoRoll,
        this.upper.toTorsoRoll,
        eased
      );
      if (rawT >= 1) {
        this.upper.currentTorsoYaw = this.upper.toTorsoYaw;
        this.upper.currentTorsoPitch = this.upper.toTorsoPitch;
        this.upper.currentTorsoRoll = this.upper.toTorsoRoll;
        this.upper.torsoMode = 'idle';
      }
    }

    if (this.upper.headMode === 'animating') {
      this.upper.headAnimElapsed = Math.min(
        this.upper.headAnimDuration,
        this.upper.headAnimElapsed + deltaSec
      );
      const rawT =
        this.upper.headAnimElapsed / Math.max(0.001, this.upper.headAnimDuration);
      const eased = easeInOutCubic(rawT);
      this.upper.currentHeadRelYaw = lerpNum(
        this.upper.fromHeadRelYaw,
        this.upper.toHeadRelYaw,
        eased
      );
      this.upper.currentHeadRelPitch = lerpNum(
        this.upper.fromHeadRelPitch,
        this.upper.toHeadRelPitch,
        eased
      );
      if (rawT >= 1) {
        this.upper.currentHeadRelYaw = this.upper.toHeadRelYaw;
        this.upper.currentHeadRelPitch = this.upper.toHeadRelPitch;
        this.upper.headMode = 'idle';
      }
    }

    const effectivePitch = this.upper.currentTorsoPitch + transientBalanceLean;
    const effectiveRoll = this.upper.currentTorsoRoll + transientBalanceRoll;
    this.upper.effectiveTorsoPitch = effectivePitch;

    const liveLowerPose = this.getCurrentLowerPose();
    this.applyPoseToAdapter(liveLowerPose, {
      torsoYaw: this.upper.currentTorsoYaw,
      torsoPitch: effectivePitch,
      torsoRoll: effectiveRoll,
      headRelYaw: this.upper.currentHeadRelYaw,
      headRelPitch: this.upper.currentHeadRelPitch,
    });

    // 3. Solve left & right arms from the LIVE posed shoulders (post-pelvis & post-torso!)
    const dragFollowAlpha = 1 - Math.exp(-26 * deltaSec);
    for (const side of adapter.supportedHands) {
      const st = this.states[side];
      if (st.mode === 'user_dragging') {
        st.currentWrist.lerp(st.dragTargetWrist, dragFollowAlpha);
        const solved = adapter.solveArmToTarget(side, st.currentWrist, st.currentElbowHint);
        if (solved) st.currentWrist.copy(solved);
      } else if (st.mode === 'animating') {
        st.animElapsed = Math.min(st.animDuration, st.animElapsed + deltaSec);
        const rawT = st.animElapsed / Math.max(0.001, st.animDuration);
        const eased = easeInOutCubic(rawT);
        st.currentWrist.lerpVectors(st.animFrom, st.animTo, eased);
        if (this.lower.mode === 'animating' && this.lower.clearancePose) {
          st.currentWrist.y += Math.sin(Math.PI * rawT) * 0.14;
        }
        st.currentElbowHint = lerpOptionalVec3(st.fromElbowHint, st.toElbowHint, eased);
        const solved = adapter.solveArmToTarget(side, st.currentWrist, st.currentElbowHint);
        if (rawT >= 1) {
          if (solved) st.currentWrist.copy(solved);
          st.currentElbowHint = cloneOptVec(st.toElbowHint);
          st.mode = 'idle_hold';
        }
      } else {
        if (st.isAtRest) {
          const liveAnchor = adapter.getPosedArmAnchor(
            side,
            this.upper.currentTorsoYaw,
            effectivePitch,
            liveLowerPose,
            effectiveRoll
          );
          if (liveAnchor) {
            st.currentWrist.copy(liveAnchor.restWristLocal);
          }
        } else if (
          pelvisDeltaX !== 0 ||
          pelvisDeltaY !== 0 ||
          pelvisDeltaZ !== 0
        ) {
          // Carry previously posed hands along with stepping pelvis so arms stay natural
          st.currentWrist.x += pelvisDeltaX;
          st.currentWrist.y += pelvisDeltaY;
          st.currentWrist.z += pelvisDeltaZ;
        }
        adapter.solveArmToTarget(side, st.currentWrist, st.currentElbowHint);
      }
    }

    // 4. Advance any queued sequential step only after current step/pose has settled
    const seq = this.activeSequence;
    if (
      seq &&
      seq.generation === this.sequenceGeneration &&
      !this.isStepInProgress() &&
      !this.isAnyAnimationRunning() &&
      !seq.waitingForHandRelease
    ) {
      if (seq.waitingForAnimFinish && seq.dwellRemainingSec > 0) {
        seq.dwellRemainingSec = Math.max(0, seq.dwellRemainingSec - deltaSec);
      } else {
        const res = this.advanceSequenceStep(false);
        if (res && res.statusMessage) {
          this.deferredResultListener?.(res);
        }
      }
    }
  }
}
