import * as THREE from 'three';

export type ArmSide = 'left' | 'right';

/**
 * Character-local normalized arm target coordinates:
 * - Origin: live posed shoulder joint of that side (after upper-body orientation is applied)
 * - +X: character's RIGHT side (-X in Three.js Root space)
 * - +Y: UP (+Y in Three.js Root space)
 * - +Z: character's FORWARD (+Z in Three.js Root space)
 * - Unit: normalized by that side's total arm length (upperArm + forearm)
 *
 * Independent of camera orbit angle: rotating the camera never swaps left/right or forward/back.
 */
export interface ReachTargetNormalized {
  x: number;
  y: number;
  z: number;
}

/**
 * Character-local facing target for upper body (`torsoLookAt`) and head (`headLookAt`):
 * - Origin: respective joint center (Chest for torsoLookAt, Head for headLookAt)
 * - +X: character's RIGHT side (-X in Three.js Root space)
 * - +Y: UP (+Y in Three.js Root space)
 * - +Z: character's FORWARD (+Z in Three.js Root space)
 * - Converted to yaw/pitch angles and clamped within natural human anatomical limits.
 */
export interface LookAtTarget {
  x: number;
  y: number;
  z: number;
}

export interface ReachAction {
  type: 'reach';
  hand: ArmSide;
  target: ReachTargetNormalized;
  durationMs?: number;
}

export interface RelaxArmAction {
  type: 'relax';
  hand: ArmSide | 'both';
  durationMs?: number;
}

export interface HeadLookAction {
  type: 'head';
  lookAt: LookAtTarget | null;
  durationMs?: number;
}

export interface TorsoTurnAction {
  type: 'torso';
  lookAt: LookAtTarget | null;
  durationMs?: number;
}

/**
 * Character-start-frame target for pelvis center (`pelvisTarget`):
 * - Origin: character standing ground center `(0, 0, 0)` (NEVER drifts with camera or moving pelvis)
 * - +X: character's RIGHT side (-X in Three.js Root space)
 * - +Y: UP above ground in meters (+Y in Three.js Root space)
 * - +Z: character's FORWARD in meters (+Z in Three.js Root space)
 */
export interface PelvisTarget {
  x: number;
  y: number;
  z: number;
  pitch?: number;
}

/**
 * Character-start-frame ground/sole placement for left/right foot (`leftFoot`, `rightFoot`):
 * - Origin: character standing ground center `(0, 0, 0)`
 * - +X: character's RIGHT side (-X in Three.js Root space)
 * - +Y: floor/sole height in meters (`0` = ground plane)
 * - +Z: character's FORWARD in meters
 */
export interface FootTarget {
  x: number;
  y: number;
  z: number;
}

/**
 * Coordinated full/upper-body pose action:
 * - `pelvisTarget`: optional pelvis target in character-start-frame (`null` returns pelvis to standing rest)
 * - `leftFoot` / `rightFoot`: optional foot sole targets in character-start-frame (`null` returns foot to standing rest)
 * - `torsoLookAt`: optional upper-body facing target (`null` resets torso to neutral front)
 * - `headLookAt`: optional head facing target (`null` aligns head neutrally with chest)
 * - `leftHand` / `rightHand`: optional wrist target relative to the LIVE posed shoulder (`null` relaxes that arm)
 */
export interface UpperBodyPoseAction {
  type: 'pose';
  pelvisTarget?: PelvisTarget | null;
  leftFoot?: FootTarget | null;
  rightFoot?: FootTarget | null;
  torsoLookAt?: LookAtTarget | null;
  headLookAt?: LookAtTarget | null;
  leftHand?: ReachTargetNormalized | null;
  rightHand?: ReachTargetNormalized | null;
  durationMs?: number;
}

/**
 * Character-start-frame ground landing offset for a single step (`step`):
 * - Origin: character's standing center `(stanceCenterX, 0, stanceCenterZ)` at the moment the step starts
 *   (NEVER drifts with camera orbit or moving pelvis after action starts)
 * - +X: character's RIGHT side in meters (-X in Three.js Root space)
 * - -X: character's LEFT side in meters (+X in Three.js Root space)
 * - +Z: character's FORWARD in meters (+Z in Three.js Root space)
 */
export interface StepTarget {
  x: number;
  z: number;
}

export interface StepAction {
  type: 'step';
  foot: ArmSide;
  target: StepTarget;
  durationMs?: number;
}

export type LiePosture =
  | 'bed_edge'
  | 'supine'
  | 'left_side'
  | 'right_side'
  | 'prone'
  | 'half_recline';

export interface KneePoseTarget {
  /** 0 = straight along bed, 1 = deep knee flexion */
  bend?: number;
  /** -1 = inward, 0 = neutral, +1 = outward knee flare */
  flare?: number;
  /** Optional explicit knee point offset in bed/pelvis reference frame */
  target?: { x: number; y: number; z: number };
}

export interface LieAction {
  type: 'lie';
  posture: LiePosture;
  bedRef?: string;
  supportArm?: ArmSide;
  torsoPitchOffset?: number;
  headLookAt?: LookAtTarget | null;
  leftHand?: ReachTargetNormalized | null;
  rightHand?: ReachTargetNormalized | null;
  leftElbow?: ReachTargetNormalized | null;
  rightElbow?: ReachTargetNormalized | null;
  leftKnee?: KneePoseTarget | null;
  rightKnee?: KneePoseTarget | null;
  durationMs?: number;
}

export type IntimatePreset =
  | 'side_by_side'
  | 'face_to_face'
  | 'spooning'
  | 'over_under'
  | 'missionary'
  | 'cowgirl'
  | 'reverse_cowgirl'
  | 'doggy';

export type IntimateRole = 'ta_over' | 'ta_under' | 'ta_front' | 'ta_back';

export type PlayerPostureKind =
  | 'lying_supine'
  | 'lying_side_left'
  | 'lying_side_right'
  | 'lying_prone'
  | 'kneeling_all_fours'
  | 'kneeling_upright'
  | 'straddle_face'
  | 'straddle_reverse'
  | 'standing';

export interface PlayerReferenceSpec {
  position?: { x: number; y: number; z: number };
  facingYawRad?: number;
  posture?: PlayerPostureKind;
  relativeHeight?: number;
}

export interface IntimateAction {
  type: 'intimate';
  preset: IntimatePreset;
  playerRef?: PlayerReferenceSpec;
  distance?: number;
  relativeHeight?: number;
  role?: IntimateRole;
  side?: 'auto' | ArmSide;
  torsoPitchOffset?: number;
  headLookAt?: LookAtTarget | null;
  leftHand?: ReachTargetNormalized | null;
  rightHand?: ReachTargetNormalized | null;
  leftElbow?: ReachTargetNormalized | null;
  rightElbow?: ReachTargetNormalized | null;
  leftKnee?: KneePoseTarget | null;
  rightKnee?: KneePoseTarget | null;
  durationMs?: number;
}

export type CharacterAction =
  | ReachAction
  | RelaxArmAction
  | HeadLookAction
  | TorsoTurnAction
  | UpperBodyPoseAction
  | StepAction
  | LieAction
  | IntimateAction;

export type ActiveHandAction = ReachAction | RelaxArmAction;

export const MAX_ACTION_SEQUENCE_LENGTH = 3;

export interface ParsedAssistantReply {
  /** Clean conversational reply text with any JSON action block stripped out */
  visibleText: string;
  /** First validated actionable command if present; null when chat-only or invalid */
  action: CharacterAction | null;
  /** Ordered sequence of 0..3 validated commands executed one-by-one from live pose */
  actions: CharacterAction[];
  /** True when the reply carried an unparseable or invalid action payload */
  hadInvalidAction?: boolean;
  /** True when a valid prefix in an action list was followed by an invalid item (halts there) */
  haltedInvalidAfterPrefix?: boolean;
}

export type RawAssistantReplyInput =
  | string
  | {
      text?: string;
      action?: unknown;
      actions?: unknown;
    };

function isFiniteVec3(obj: unknown): obj is ReachTargetNormalized {
  if (!obj || typeof obj !== 'object') return false;
  const v = obj as Record<string, unknown>;
  return (
    typeof v.x === 'number' &&
    Number.isFinite(v.x) &&
    typeof v.y === 'number' &&
    Number.isFinite(v.y) &&
    typeof v.z === 'number' &&
    Number.isFinite(v.z)
  );
}

function isNonZeroLookAt(obj: unknown): obj is LookAtTarget {
  if (!isFiniteVec3(obj)) return false;
  return obj.x * obj.x + obj.y * obj.y + obj.z * obj.z > 1e-6;
}

function parseOptionalDuration(obj: Record<string, unknown>): number | undefined {
  if (obj.durationMs === undefined) return undefined;
  return typeof obj.durationMs === 'number' &&
    Number.isFinite(obj.durationMs) &&
    obj.durationMs > 0
    ? obj.durationMs
    : undefined;
}

/**
 * Validates an optional lookAt field (`undefined` = omitted, `null` = reset, `{x,y,z}` = target).
 * Returns `{ ok: false }` if the caller passed a malformed non-null value.
 */
function parseOptionalLookAt(
  raw: unknown
): { ok: true; value: LookAtTarget | null | undefined } | { ok: false } {
  if (raw === undefined) return { ok: true, value: undefined };
  if (raw === null) return { ok: true, value: null };
  if (!isNonZeroLookAt(raw)) return { ok: false };
  return { ok: true, value: { x: raw.x, y: raw.y, z: raw.z } };
}

function parseOptionalHandTarget(
  raw: unknown
): { ok: true; value: ReachTargetNormalized | null | undefined } | { ok: false } {
  if (raw === undefined) return { ok: true, value: undefined };
  if (raw === null) return { ok: true, value: null };
  if (!isFiniteVec3(raw)) return { ok: false };
  return { ok: true, value: { x: raw.x, y: raw.y, z: raw.z } };
}

function parseOptionalPelvisTarget(
  raw: unknown
): { ok: true; value: PelvisTarget | null | undefined } | { ok: false } {
  if (raw === undefined) return { ok: true, value: undefined };
  if (raw === null) return { ok: true, value: null };
  if (!isFiniteVec3(raw)) return { ok: false };
  const pitchRaw = (raw as unknown as Record<string, unknown>).pitch;
  if (pitchRaw !== undefined && (typeof pitchRaw !== 'number' || !Number.isFinite(pitchRaw))) {
    return { ok: false };
  }
  return {
    ok: true,
    value: {
      x: raw.x,
      y: raw.y,
      z: raw.z,
      pitch: typeof pitchRaw === 'number' ? pitchRaw : undefined,
    },
  };
}

function parseOptionalFootTarget(
  raw: unknown
): { ok: true; value: FootTarget | null | undefined } | { ok: false } {
  if (raw === undefined) return { ok: true, value: undefined };
  if (raw === null) return { ok: true, value: null };
  if (!isFiniteVec3(raw)) return { ok: false };
  return { ok: true, value: { x: raw.x, y: raw.y, z: raw.z } };
}

function parseOptionalKneeTarget(
  raw: unknown
): { ok: true; value: KneePoseTarget | null | undefined } | { ok: false } {
  if (raw === undefined) return { ok: true, value: undefined };
  if (raw === null) return { ok: true, value: null };
  if (!raw || typeof raw !== 'object') return { ok: false };
  const obj = raw as Record<string, unknown>;
  const out: KneePoseTarget = {};
  if (obj.bend !== undefined) {
    if (typeof obj.bend !== 'number' || !Number.isFinite(obj.bend)) return { ok: false };
    out.bend = obj.bend;
  }
  if (obj.flare !== undefined) {
    if (typeof obj.flare !== 'number' || !Number.isFinite(obj.flare)) return { ok: false };
    out.flare = obj.flare;
  }
  if (obj.target !== undefined) {
    if (!isFiniteVec3(obj.target)) return { ok: false };
    out.target = { x: obj.target.x, y: obj.target.y, z: obj.target.z };
  }
  if (out.bend === undefined && out.flare === undefined && out.target === undefined) {
    return { ok: false };
  }
  return { ok: true, value: out };
}

function parseOptionalPlayerRefPatch(
  raw: unknown
): { ok: true; value: PlayerReferenceSpec | undefined } | { ok: false } {
  if (raw === undefined) return { ok: true, value: undefined };
  if (!raw || typeof raw !== 'object') return { ok: false };
  const obj = raw as Record<string, unknown>;
  const out: PlayerReferenceSpec = {};
  if (obj.position !== undefined) {
    if (!isFiniteVec3(obj.position)) return { ok: false };
    out.position = { x: obj.position.x, y: obj.position.y, z: obj.position.z };
  }
  if (obj.facingYawRad !== undefined) {
    if (typeof obj.facingYawRad !== 'number' || !Number.isFinite(obj.facingYawRad)) {
      return { ok: false };
    }
    out.facingYawRad = obj.facingYawRad;
  }
  if (obj.relativeHeight !== undefined) {
    if (typeof obj.relativeHeight !== 'number' || !Number.isFinite(obj.relativeHeight)) {
      return { ok: false };
    }
    out.relativeHeight = obj.relativeHeight;
  }
  if (obj.posture !== undefined) {
    if (
      obj.posture !== 'lying_supine' &&
      obj.posture !== 'lying_side_left' &&
      obj.posture !== 'lying_side_right' &&
      obj.posture !== 'lying_prone' &&
      obj.posture !== 'kneeling_all_fours' &&
      obj.posture !== 'kneeling_upright' &&
      obj.posture !== 'straddle_face' &&
      obj.posture !== 'straddle_reverse' &&
      obj.posture !== 'standing'
    ) {
      return { ok: false };
    }
    out.posture = obj.posture;
  }
  return { ok: true, value: out };
}

/**
 * Strictly validates an untrusted JSON object against the CharacterAction schema.
 * Returns null for malformed payloads instead of throwing.
 */
export function validateCharacterAction(raw: unknown): CharacterAction | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const durationMs = parseOptionalDuration(obj);

  if (obj.type === 'reach') {
    if (obj.hand !== 'left' && obj.hand !== 'right') return null;
    if (!isFiniteVec3(obj.target)) return null;
    return {
      type: 'reach',
      hand: obj.hand,
      target: {
        x: obj.target.x,
        y: obj.target.y,
        z: obj.target.z,
      },
      durationMs,
    };
  }

  if (obj.type === 'relax') {
    if (obj.hand !== 'left' && obj.hand !== 'right' && obj.hand !== 'both') return null;
    return {
      type: 'relax',
      hand: obj.hand,
      durationMs,
    };
  }

  if (obj.type === 'head') {
    const parsed = parseOptionalLookAt(obj.lookAt);
    if (!parsed.ok || parsed.value === undefined) return null;
    return {
      type: 'head',
      lookAt: parsed.value,
      durationMs,
    };
  }

  if (obj.type === 'torso') {
    const parsed = parseOptionalLookAt(obj.lookAt);
    if (!parsed.ok || parsed.value === undefined) return null;
    return {
      type: 'torso',
      lookAt: parsed.value,
      durationMs,
    };
  }

  if (obj.type === 'pose') {
    const pelvis = parseOptionalPelvisTarget(obj.pelvisTarget);
    const leftFoot = parseOptionalFootTarget(obj.leftFoot);
    const rightFoot = parseOptionalFootTarget(obj.rightFoot);
    const torso = parseOptionalLookAt(obj.torsoLookAt);
    const head = parseOptionalLookAt(obj.headLookAt);
    const left = parseOptionalHandTarget(obj.leftHand);
    const right = parseOptionalHandTarget(obj.rightHand);
    if (
      !pelvis.ok ||
      !leftFoot.ok ||
      !rightFoot.ok ||
      !torso.ok ||
      !head.ok ||
      !left.ok ||
      !right.ok
    ) {
      return null;
    }

    if (
      pelvis.value === undefined &&
      leftFoot.value === undefined &&
      rightFoot.value === undefined &&
      torso.value === undefined &&
      head.value === undefined &&
      left.value === undefined &&
      right.value === undefined
    ) {
      return null;
    }

    return {
      type: 'pose',
      pelvisTarget: pelvis.value,
      leftFoot: leftFoot.value,
      rightFoot: rightFoot.value,
      torsoLookAt: torso.value,
      headLookAt: head.value,
      leftHand: left.value,
      rightHand: right.value,
      durationMs,
    };
  }

  if (obj.type === 'step') {
    if (obj.foot !== 'left' && obj.foot !== 'right') return null;
    if (!obj.target || typeof obj.target !== 'object') return null;
    const t = obj.target as Record<string, unknown>;
    if (
      typeof t.x !== 'number' ||
      !Number.isFinite(t.x) ||
      typeof t.z !== 'number' ||
      !Number.isFinite(t.z)
    ) {
      return null;
    }
    if (
      t.y !== undefined &&
      (typeof t.y !== 'number' || !Number.isFinite(t.y) || Math.abs(t.y) > 0.05)
    ) {
      return null;
    }
    return {
      type: 'step',
      foot: obj.foot,
      target: {
        x: t.x,
        z: t.z,
      },
      durationMs,
    };
  }

  if (obj.type === 'lie') {
    const validPostures: readonly LiePosture[] = [
      'bed_edge',
      'supine',
      'left_side',
      'right_side',
      'prone',
      'half_recline',
    ];
    if (typeof obj.posture !== 'string' || !validPostures.includes(obj.posture as LiePosture)) {
      return null;
    }
    if (
      obj.supportArm !== undefined &&
      obj.supportArm !== 'left' &&
      obj.supportArm !== 'right'
    ) {
      return null;
    }
    if (
      obj.torsoPitchOffset !== undefined &&
      (typeof obj.torsoPitchOffset !== 'number' || !Number.isFinite(obj.torsoPitchOffset))
    ) {
      return null;
    }
    const head = parseOptionalLookAt(obj.headLookAt);
    const leftHand = parseOptionalHandTarget(obj.leftHand);
    const rightHand = parseOptionalHandTarget(obj.rightHand);
    const leftElbow = parseOptionalHandTarget(obj.leftElbow);
    const rightElbow = parseOptionalHandTarget(obj.rightElbow);
    const leftKnee = parseOptionalKneeTarget(obj.leftKnee);
    const rightKnee = parseOptionalKneeTarget(obj.rightKnee);
    if (
      !head.ok ||
      !leftHand.ok ||
      !rightHand.ok ||
      !leftElbow.ok ||
      !rightElbow.ok ||
      !leftKnee.ok ||
      !rightKnee.ok
    ) {
      return null;
    }
    return {
      type: 'lie',
      posture: obj.posture as LiePosture,
      bedRef: typeof obj.bedRef === 'string' ? obj.bedRef : undefined,
      supportArm: obj.supportArm as ArmSide | undefined,
      torsoPitchOffset:
        typeof obj.torsoPitchOffset === 'number' ? obj.torsoPitchOffset : undefined,
      headLookAt: head.value,
      leftHand: leftHand.value,
      rightHand: rightHand.value,
      leftElbow: leftElbow.value,
      rightElbow: rightElbow.value,
      leftKnee: leftKnee.value,
      rightKnee: rightKnee.value,
      durationMs,
    };
  }

  if (obj.type === 'intimate') {
    const validPresets: readonly IntimatePreset[] = [
      'side_by_side',
      'face_to_face',
      'spooning',
      'over_under',
      'missionary',
      'cowgirl',
      'reverse_cowgirl',
      'doggy',
    ];
    if (typeof obj.preset !== 'string' || !validPresets.includes(obj.preset as IntimatePreset)) {
      return null;
    }
    if (
      obj.distance !== undefined &&
      (typeof obj.distance !== 'number' || !Number.isFinite(obj.distance))
    ) {
      return null;
    }
    if (
      obj.relativeHeight !== undefined &&
      (typeof obj.relativeHeight !== 'number' || !Number.isFinite(obj.relativeHeight))
    ) {
      return null;
    }
    if (
      obj.role !== undefined &&
      obj.role !== 'ta_over' &&
      obj.role !== 'ta_under' &&
      obj.role !== 'ta_front' &&
      obj.role !== 'ta_back'
    ) {
      return null;
    }
    if (obj.side !== undefined && obj.side !== 'auto' && obj.side !== 'left' && obj.side !== 'right') {
      return null;
    }
    if (
      obj.torsoPitchOffset !== undefined &&
      (typeof obj.torsoPitchOffset !== 'number' || !Number.isFinite(obj.torsoPitchOffset))
    ) {
      return null;
    }
    const playerRef = parseOptionalPlayerRefPatch(obj.playerRef);
    const head = parseOptionalLookAt(obj.headLookAt);
    const leftHand = parseOptionalHandTarget(obj.leftHand);
    const rightHand = parseOptionalHandTarget(obj.rightHand);
    const leftElbow = parseOptionalHandTarget(obj.leftElbow);
    const rightElbow = parseOptionalHandTarget(obj.rightElbow);
    const leftKnee = parseOptionalKneeTarget(obj.leftKnee);
    const rightKnee = parseOptionalKneeTarget(obj.rightKnee);
    if (
      !playerRef.ok ||
      !head.ok ||
      !leftHand.ok ||
      !rightHand.ok ||
      !leftElbow.ok ||
      !rightElbow.ok ||
      !leftKnee.ok ||
      !rightKnee.ok
    ) {
      return null;
    }
    return {
      type: 'intimate',
      preset: obj.preset as IntimatePreset,
      playerRef: playerRef.value,
      distance: typeof obj.distance === 'number' ? obj.distance : undefined,
      relativeHeight: typeof obj.relativeHeight === 'number' ? obj.relativeHeight : undefined,
      role: obj.role as IntimateRole | undefined,
      side: obj.side as 'auto' | ArmSide | undefined,
      torsoPitchOffset:
        typeof obj.torsoPitchOffset === 'number' ? obj.torsoPitchOffset : undefined,
      headLookAt: head.value,
      leftHand: leftHand.value,
      rightHand: rightHand.value,
      leftElbow: leftElbow.value,
      rightElbow: rightElbow.value,
      leftKnee: leftKnee.value,
      rightKnee: rightKnee.value,
      durationMs,
    };
  }

  return null;
}

interface ParsedActionPayloadResult {
  actions: CharacterAction[];
  hadInvalid: boolean;
  haltedInvalidAfterPrefix: boolean;
}

function validateActionList(rawList: unknown[]): ParsedActionPayloadResult {
  const capped = rawList.slice(0, MAX_ACTION_SEQUENCE_LENGTH);
  const actions: CharacterAction[] = [];
  for (const item of capped) {
    const validated = validateCharacterAction(item);
    if (!validated) {
      return {
        actions,
        hadInvalid: true,
        haltedInvalidAfterPrefix: actions.length > 0,
      };
    }
    actions.push(validated);
  }
  return {
    actions,
    hadInvalid: false,
    haltedInvalidAfterPrefix: false,
  };
}

/**
 * Validates either a single CharacterAction object or a sequence list wrapper:
 * - `[action1, action2, ...]` (max 3)
 * - `{ actions: [action1, ...] }`
 * - `{ type: 'sequence', actions: [...] }` / `{ type: 'sequence', steps: [...] }`
 */
export function validateCharacterActionPayload(raw: unknown): ParsedActionPayloadResult {
  if (raw === null || raw === undefined) {
    return { actions: [], hadInvalid: false, haltedInvalidAfterPrefix: false };
  }
  if (Array.isArray(raw)) {
    return validateActionList(raw);
  }
  if (typeof raw !== 'object') {
    return { actions: [], hadInvalid: true, haltedInvalidAfterPrefix: false };
  }

  const obj = raw as Record<string, unknown>;
  if (Array.isArray(obj.actions)) {
    return validateActionList(obj.actions);
  }
  if (obj.type === 'sequence') {
    const list = Array.isArray(obj.steps)
      ? obj.steps
      : Array.isArray(obj.actions)
        ? obj.actions
        : null;
    if (!list) {
      return { actions: [], hadInvalid: true, haltedInvalidAfterPrefix: false };
    }
    return validateActionList(list);
  }

  const single = validateCharacterAction(obj);
  if (!single) {
    return { actions: [], hadInvalid: true, haltedInvalidAfterPrefix: false };
  }
  return { actions: [single], hadInvalid: false, haltedInvalidAfterPrefix: false };
}

function findMatchingTrailingJsonRange(
  text: string,
  openChar: '{' | '[',
  closeChar: '}' | ']'
): number {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = text.length - 1; i >= 0; i--) {
    const ch = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === closeChar) depth++;
    else if (ch === openChar) {
      depth--;
      if (depth === 0) {
        return i;
      }
    }
  }
  return -1;
}

/**
 * Extracts visible reply text and optional action command/sequence (0..3 actions) from an AI reply.
 * Never lets raw action JSON leak into visibleText; safely ignores invalid JSON.
 *
 * Host integration note (闲人机接入点):
 * Pass the assistant's raw message string or `{ text, action, actions }` object into
 * `DotTouchPanelHandle.handleAssistantReply(rawReply)` right when a reply arrives
 * (stream end / message commit); it strips action JSON, returns `visibleText` for chat UI,
 * and drives or defers the coordinated pose/step/arm sequence cleanly.
 */
export function parseAssistantReply(input: RawAssistantReplyInput): ParsedAssistantReply {
  if (typeof input !== 'string') {
    const cleanText = typeof input.text === 'string' ? input.text.trim() : '';
    const rawPayload = input.actions !== undefined ? input.actions : input.action;
    const res = validateCharacterActionPayload(rawPayload);
    return {
      visibleText: cleanText,
      action: res.actions[0] ?? null,
      actions: res.actions,
      hadInvalidAction: res.hadInvalid || undefined,
      haltedInvalidAfterPrefix: res.haltedInvalidAfterPrefix || undefined,
    };
  }

  let text = input.trim();

  // 1. Explicit <action>...</action> or ```json ...``` block first
  const tagMatch = text.match(/<action>([\s\S]*?)<\/action>/i);
  if (tagMatch) {
    let res: ParsedActionPayloadResult = {
      actions: [],
      hadInvalid: true,
      haltedInvalidAfterPrefix: false,
    };
    try {
      res = validateCharacterActionPayload(JSON.parse(tagMatch[1].trim()));
    } catch {
      res = { actions: [], hadInvalid: true, haltedInvalidAfterPrefix: false };
    }
    text = text.replace(tagMatch[0], '').trim();
    return {
      visibleText: text,
      action: res.actions[0] ?? null,
      actions: res.actions,
      hadInvalidAction: res.hadInvalid || undefined,
      haltedInvalidAfterPrefix: res.haltedInvalidAfterPrefix || undefined,
    };
  }

  const fenceMatch = text.match(/```(?:json|action)?\s*(\{[\s\S]*?\}|\[[\s\S]*?\])\s*```/i);
  if (fenceMatch) {
    try {
      const candidate = JSON.parse(fenceMatch[1]);
      const looksLikeActionBlock =
        Array.isArray(candidate) ||
        (candidate &&
          typeof candidate === 'object' &&
          ('type' in candidate || 'actions' in candidate));
      if (looksLikeActionBlock) {
        const res = validateCharacterActionPayload(candidate);
        text = text.replace(fenceMatch[0], '').trim();
        return {
          visibleText: text,
          action: res.actions[0] ?? null,
          actions: res.actions,
          hadInvalidAction: res.hadInvalid || undefined,
          haltedInvalidAfterPrefix: res.haltedInvalidAfterPrefix || undefined,
        };
      }
    } catch {
      // Malformed JSON fence block: strip only if it explicitly declared action/type
      if (fenceMatch[1].includes('"type"') || fenceMatch[1].includes('"actions"')) {
        text = text.replace(fenceMatch[0], '').trim();
        return {
          visibleText: text,
          action: null,
          actions: [],
          hadInvalidAction: true,
        };
      }
    }
  }

  // 2. Standalone JSON object or array string
  if ((text.startsWith('{') && text.endsWith('}')) || (text.startsWith('[') && text.endsWith(']'))) {
    try {
      const obj = JSON.parse(text);
      const isActionJson =
        (Array.isArray(obj) && obj.every((it) => it && typeof it === 'object')) ||
        (obj && typeof obj === 'object' && ('type' in obj || 'actions' in obj));
      if (isActionJson) {
        const res = validateCharacterActionPayload(obj);
        return {
          visibleText: '',
          action: res.actions[0] ?? null,
          actions: res.actions,
          hadInvalidAction: res.hadInvalid || undefined,
          haltedInvalidAfterPrefix: res.haltedInvalidAfterPrefix || undefined,
        };
      }
    } catch {
      if (text.includes('"type"') || text.includes('"actions"')) {
        return { visibleText: '', action: null, actions: [], hadInvalidAction: true };
      }
    }
  }

  // 3. Optional trailing inline JSON object `{...}` or action array `[...]` at end of chat text
  if (text.endsWith('}') || text.endsWith(']')) {
    const isArray = text.endsWith(']');
    const outerStart = findMatchingTrailingJsonRange(
      text,
      isArray ? '[' : '{',
      isArray ? ']' : '}'
    );
    if (outerStart > 0) {
      const maybeJson = text.slice(outerStart);
      if (maybeJson.includes('"type"') || maybeJson.includes('"actions"')) {
        const before = text.slice(0, outerStart).trim();
        let res: ParsedActionPayloadResult = {
          actions: [],
          hadInvalid: true,
          haltedInvalidAfterPrefix: false,
        };
        try {
          res = validateCharacterActionPayload(JSON.parse(maybeJson));
        } catch {
          res = { actions: [], hadInvalid: true, haltedInvalidAfterPrefix: false };
        }
        return {
          visibleText: before,
          action: res.actions[0] ?? null,
          actions: res.actions,
          hadInvalidAction: res.hadInvalid || undefined,
          haltedInvalidAfterPrefix: res.haltedInvalidAfterPrefix || undefined,
        };
      }
    }
  }

  return { visibleText: text, action: null, actions: [] };
}

/**
 * Converts a shoulder-relative normalized AI reach target into characterRoot local coordinates.
 * AI coordinate frame: +X = character RIGHT (-X in Root), +Y = UP, +Z = FORWARD (+Z in Root).
 */
export function resolveReachTargetToCharLocal(
  target: ReachTargetNormalized,
  shoulderOriginCharLocal: THREE.Vector3,
  armLength: number
): THREE.Vector3 {
  return new THREE.Vector3(
    shoulderOriginCharLocal.x - target.x * armLength,
    shoulderOriginCharLocal.y + target.y * armLength,
    shoulderOriginCharLocal.z + target.z * armLength
  );
}

/**
 * Converts a shoulder-relative normalized AI target into characterRoot local space
 * taking the live 3D chest orientation (`chestWorldQuat`) into account for 3D postures
 * such as lying on a bed or sitting rotated on the bed edge.
 */
export function resolveReachTargetInPoseFrame(
  target: ReachTargetNormalized,
  shoulderOriginCharLocal: THREE.Vector3,
  armLength: number,
  chestWorldQuat?: THREE.Quaternion | null
): THREE.Vector3 {
  const offset = new THREE.Vector3(-target.x, target.y, target.z).multiplyScalar(armLength);
  if (chestWorldQuat) {
    offset.applyQuaternion(chestWorldQuat);
  }
  return shoulderOriginCharLocal.clone().add(offset);
}

/**
 * Built-in coordinate-driven JSON commands & 1..3-step sequences for standalone preview testing ("测试动作").
 */
export const PREVIEW_TEST_REPLIES = {
  seqBedEdgeSupineSide: {
    label: '坐床沿 → 仰躺 → 翻侧身',
    statusText: 'TA 先坐到床沿，接着仰躺下来，再稳稳翻到侧躺姿势',
    rawReply:
      '我先坐到床沿，躺下再翻个身。\n<action>{"actions":[{"type":"lie","posture":"bed_edge"},{"type":"lie","posture":"supine"},{"type":"lie","posture":"left_side","rightKnee":{"bend":0.72,"flare":0.28}}]}</action>',
  },
  bedEdge: {
    label: '坐床沿',
    statusText: 'TA 转身坐到了床沿边',
    rawReply:
      '我先在床沿坐一会儿。\n<action>{"type":"lie","posture":"bed_edge"}</action>',
  },
  lieSupine: {
    label: '仰躺',
    statusText: 'TA 舒展仰躺在了床上',
    rawReply:
      '这样仰躺着很放松。\n<action>{"type":"lie","posture":"supine"}</action>',
  },
  lieLeftSide: {
    label: '左侧躺',
    statusText: 'TA 转向左侧躺稳，上腿微屈放在床面',
    rawReply:
      '往左侧躺一下。\n<action>{"type":"lie","posture":"left_side","rightKnee":{"bend":0.66,"flare":0.22}}</action>',
  },
  lieRightSide: {
    label: '右侧躺',
    statusText: 'TA 转向右侧躺稳，面向这一侧',
    rawReply:
      '翻向右侧看着你这边。\n<action>{"type":"lie","posture":"right_side","leftKnee":{"bend":0.62,"flare":0.22}}</action>',
  },
  lieProne: {
    label: '俯躺',
    statusText: 'TA 俯趴在床上，偏过头舒服歇着',
    rawReply:
      '我趴一会儿。\n<action>{"type":"lie","posture":"prone"}</action>',
  },
  lieHalfRecline: {
    label: '半倚',
    statusText: 'TA 单手撑床半倚起身',
    rawReply:
      '我半撑起来跟你说话。\n<action>{"type":"lie","posture":"half_recline","supportArm":"left","rightKnee":{"bend":0.48,"flare":0.24}}</action>',
  },
  seqCowgirlToReverse: {
    label: '面对面骑乘 → 反向骑乘',
    statusText: 'TA 先面对你跨坐骑乘，再退开转身整副身体换向为反向骑乘',
    rawReply:
      '我先面对着你坐稳，再转身换到反向。\n<action>{"actions":[{"type":"intimate","preset":"cowgirl","role":"ta_over","distance":0.22},{"type":"intimate","preset":"reverse_cowgirl","role":"ta_over","distance":0.22}]}</action>',
  },
  seqDoggyToSpooning: {
    label: '跪姿后位 → 侧卧同向',
    statusText: 'TA 先摆好跪姿后位，再错开身位放平进入同向侧卧',
    rawReply:
      '先换到跪姿后位，再慢慢一起侧躺下来。\n<action>{"actions":[{"type":"intimate","preset":"doggy","role":"ta_front","distance":0.28},{"type":"intimate","preset":"spooning","role":"ta_front","distance":0.33}]}</action>',
  },
  intimateMissionary: {
    label: '面对面上下位',
    statusText: 'TA 调整为面对面上下位（传教士式），前臂稳稳撑在床面',
    rawReply:
      '我撑在你上方面对着你。\n<action>{"type":"intimate","preset":"missionary","role":"ta_over","distance":0.24}</action>',
  },
  intimateCowgirl: {
    label: '面对面骑乘',
    statusText: 'TA 跨坐于上方并面向你，双膝稳稳跪贴床面',
    rawReply:
      '我面对着你跨坐上来。\n<action>{"type":"intimate","preset":"cowgirl","role":"ta_over","distance":0.22}</action>',
  },
  intimateReverseCowgirl: {
    label: '反向骑乘',
    statusText: 'TA 保留跨坐并连同胸、髋、双腿整身换向背对你',
    rawReply:
      '我转过去背对着你坐。\n<action>{"type":"intimate","preset":"reverse_cowgirl","role":"ta_over","distance":0.22}</action>',
  },
  intimateDoggy: {
    label: '跪姿后位',
    statusText: 'TA 进入同向跪姿后位，手膝与另一方空间对齐',
    rawReply:
      '我在前方手膝撑稳。\n<action>{"type":"intimate","preset":"doggy","role":"ta_front","distance":0.28}</action>',
  },
  intimateSpooning: {
    label: '侧卧同向（勺式）',
    statusText: 'TA 与你同向侧卧一前一后贴近，肩髋与腿贴实床面',
    rawReply:
      '顺着同一个方向贴近侧躺。\n<action>{"type":"intimate","preset":"spooning","role":"ta_back","distance":0.33}</action>',
  },
  seqIntimateSideFace: {
    label: '并排 → 面对面',
    statusText: 'TA 先在你身侧并排躺好，再翻身面对面靠近',
    rawReply:
      '我先并排躺在你旁边，再转过来面对着你。\n<action>{"actions":[{"type":"intimate","preset":"side_by_side","distance":0.44},{"type":"intimate","preset":"face_to_face","distance":0.40}]}</action>',
  },
  intimateSideBySide: {
    label: '并排躺',
    statusText: 'TA 按你当前位置在身侧并排躺好',
    rawReply:
      '就这样并排挨着你躺一会儿。\n<action>{"type":"intimate","preset":"side_by_side","distance":0.44}</action>',
  },
  intimateFaceToFace: {
    label: '面对面侧躺',
    statusText: 'TA 翻向你的方位面对面侧躺',
    rawReply:
      '转过来面对着你。\n<action>{"type":"intimate","preset":"face_to_face","distance":0.40}</action>',
  },
  intimateOverUnder: {
    label: '上/下亲密摆位',
    statusText: 'TA 按你的位置与相对高度调整到上/下撑护姿态',
    rawReply:
      '我换个撑在你上方看你的姿势。\n<action>{"type":"intimate","preset":"over_under","distance":0.26}</action>',
  },
  seqStepRightReach: {
    label: '迈半步 → 伸手',
    statusText: 'TA 向右迈出半步站稳后，朝你伸出了右手',
    rawReply:
      '我过来一点。\n<action>{"actions":[{"type":"step","foot":"right","target":{"x":0.24,"z":0}},{"type":"reach","hand":"right","target":{"x":0.16,"y":-0.18,"z":0.58}}]}</action>',
  },
  seqSitReachStand: {
    label: '坐下 → 看我伸手 → 站起',
    statusText: 'TA 坐稳后转头伸手，随后稳稳站了起来',
    rawReply:
      '我先坐下歇一会儿。\n<action>{"actions":[{"type":"pose","pelvisTarget":{"x":0,"y":0.542,"z":-0.243},"durationMs":1040},{"type":"pose","torsoLookAt":{"x":0.42,"y":0.02,"z":0.88},"headLookAt":{"x":0.60,"y":0.08,"z":0.78},"rightHand":{"x":0.14,"y":-0.12,"z":0.60},"durationMs":760},{"type":"pose","pelvisTarget":null,"leftFoot":null,"rightFoot":null,"torsoLookAt":null,"headLookAt":null,"leftHand":null,"rightHand":null,"durationMs":980}]}</action>',
  },
  textOnlyChat: {
    label: '纯文字回复',
    statusText: '我就这样安静陪你待一会儿，不做什么动作。',
    rawReply: '我就这样安静陪你待一会儿，不做什么动作。',
  },
  invalidActionReply: {
    label: '无效动作回复',
    statusText: '这句话带了坏指令，但文字要照常显示。',
    rawReply:
      '这句话带了坏指令，但文字要照常显示。\n<action>{"actions":[{"type":"unknown_action","target":{"x":99,"z":99}},{"type":"reach","hand":"right","target":{"x":0.15,"y":-0.2,"z":0.55}}]}</action>',
  },
  delayedStepReachSeq: {
    label: '2秒后迈步伸手(测牵手)',
    statusText: 'TA 迈步站稳后朝你伸出了右手',
    rawReply:
      '等你松手，我再迈步把右手递给你。\n<action>{"actions":[{"type":"step","foot":"right","target":{"x":0.24,"z":0}},{"type":"reach","hand":"right","target":{"x":0.16,"y":-0.18,"z":0.58}}]}</action>',
  },
  seatedLookReach: {
    label: '坐着看我 · 伸手',
    statusText: 'TA 转头看着你，朝你伸出了手',
    rawReply:
      '我就这样坐着看看你。\n<action>{"type":"pose","torsoLookAt":{"x":0.42,"y":0.02,"z":0.88},"headLookAt":{"x":0.60,"y":0.08,"z":0.78},"rightHand":{"x":0.14,"y":-0.12,"z":0.60}}</action>',
  },
  standUp: {
    label: '站起来',
    statusText: 'TA 扶稳重心慢慢站了起来',
    rawReply:
      '好，我先站起来。\n<action>{"type":"pose","pelvisTarget":null,"leftFoot":null,"rightFoot":null,"torsoLookAt":null,"headLookAt":null,"leftHand":null,"rightHand":null,"durationMs":980}</action>',
  },
  poseTurnRightReach: {
    label: '侧身看我 · 伸右手',
    statusText: 'TA 侧身朝向你，伸出了右手',
    rawReply:
      '侧身朝向你，把手递给你。\n<action>{"type":"pose","torsoLookAt":{"x":0.48,"y":0.0,"z":0.85},"headLookAt":{"x":0.64,"y":0.06,"z":0.76},"rightHand":{"x":0.14,"y":-0.18,"z":0.62}}</action>',
  },
  poseTurnLeftReach: {
    label: '换左侧 · 伸左手',
    statusText: 'TA 转到另一侧，伸出了左手',
    rawReply:
      '换个方向看看你。\n<action>{"type":"pose","torsoLookAt":{"x":-0.52,"y":0.03,"z":0.84},"headLookAt":{"x":-0.70,"y":0.10,"z":0.70},"leftHand":{"x":-0.14,"y":-0.16,"z":0.60},"rightHand":null}</action>',
  },
  reachRight: {
    label: '只伸右手',
    statusText: 'TA 朝你伸出了右手',
    rawReply:
      '把手递给你。\n<action>{"type":"reach","hand":"right","target":{"x":0.15,"y":-0.25,"z":0.55}}</action>',
  },
  reachNewTarget: {
    label: '右手新点位',
    statusText: 'TA 把右手抬到了新位置',
    rawReply:
      '换一个舒服一点的位置。\n<action>{"type":"reach","hand":"right","target":{"x":0.28,"y":0.12,"z":0.48}}</action>',
  },
  delayedPoseTurn: {
    label: '2秒后发起身/侧身',
    statusText: 'TA 准备站起来并看向你',
    rawReply:
      '等你松手，我就起身。\n<action>{"type":"pose","pelvisTarget":null,"leftFoot":null,"rightFoot":null,"torsoLookAt":{"x":0.42,"y":0.02,"z":0.88},"headLookAt":{"x":0.58,"y":0.08,"z":0.80},"rightHand":{"x":0.22,"y":0.06,"z":0.52},"durationMs":980}</action>',
  },
  stepLeftHalf: {
    label: '向左迈半步',
    statusText: 'TA 重心先压向右脚，抬左脚向左迈了半步并站稳',
    rawReply:
      '我往左边迈一小步。\n<action>{"type":"step","foot":"left","target":{"x":-0.24,"z":0}}</action>',
  },
  stepRightHalf: {
    label: '向右迈半步',
    statusText: 'TA 重心先压向左脚，抬右脚向右迈了半步并站稳',
    rawReply:
      '我往右边迈一小步。\n<action>{"type":"step","foot":"right","target":{"x":0.24,"z":0}}</action>',
  },
  stepRightSmall: {
    label: '右脚小步(0.17)',
    statusText: 'TA 抬起右脚，轻迈了一小步站稳',
    rawReply:
      '往右轻轻挪一小步。\n<action>{"type":"step","foot":"right","target":{"x":0.17,"z":0}}</action>',
  },
  stepRightWide: {
    label: '右脚大步(0.33)',
    statusText: 'TA 抬起右脚，朝右前方迈出了较大一步并站稳',
    rawReply:
      '再往右前方迈开一点。\n<action>{"type":"step","foot":"right","target":{"x":0.33,"z":0.06}}</action>',
  },
  resetStandingPose: {
    label: '回正初始站位',
    statusText: 'TA 慢慢回正到了初始站姿',
    rawReply:
      '好，我先回到原来的站位。\n<action>{"type":"pose","pelvisTarget":null,"leftFoot":null,"rightFoot":null,"torsoLookAt":null,"headLookAt":null,"leftHand":null,"rightHand":null}</action>',
  },
} as const;
