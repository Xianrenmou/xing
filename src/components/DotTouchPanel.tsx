import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  History,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  BODY_TYPE_LIST,
  BodyType,
  HAIR_ACCESSORIES,
  HairAccessoryId,
  RIG_SPEC,
  TOP_ACCESSORIES,
  TopAccessoryId,
  TOUCH_ZONE_META,
  TouchZoneId,
} from '../three/spec/rigSpec';
import {
  getModelIdForBodyType,
  getModelProfile,
  ModelProfileConfig,
} from '../three/models/modelRegistry';
import {
  AppliedDotLayerHandle,
  applyDotMatrixRenderLayer,
  createDotMatrixSharedUniforms,
  DotMatrixSharedUniforms,
} from '../three/materials/dotMatrixMaterial';
import {
  disposeObject3DTree,
  loadHairAsset,
  loadModelAssetByProfile,
  loadTopAsset,
} from '../three/models/glbPipeline';
import {
  ArmSide,
  buildArmRigFromProfile,
  CharacterArmRig,
  transformHitToBindPose,
  UPPER_BODY_SLOTS,
} from '../three/kinematics/armRigAndIK';
import {
  ActionDispatchResult,
  HandActionCoordinator,
} from '../three/interaction/handActionCoordinator';
import {
  BuiltStoolProp,
  createStoolProp,
  evaluateSitOnStool,
  STOOL_PRESETS,
  StoolHeightPresetId,
} from '../three/models/stoolProp';
import {
  BuiltBedProp,
  BuiltPlayerMarker,
  createBedProp,
  createDefaultPlayerReference,
  createPlayerRefMarker,
  PLAYER_STANDING_TEST_STATE,
  PLAYER_TEST_PRESETS,
  PlayerReferenceState,
  STUDIO_BED_SPEC,
} from '../three/models/bedProp';
import {
  buildReleaseContactLogEntry,
  evaluateHandDragContact,
  HandContactLogEntry,
  HandDragContactResult,
  PLAYER_CONTACT_POINT_MAP,
  PLAYER_CONTACT_POINTS,
  PlayerContactPointId,
  PlayerCustomNameMap,
  resolvePlayerPointDisplayLabel,
} from '../three/interaction/handContactDetector';
import {
  CharacterAction,
  IntimateAction,
  IntimatePreset,
  IntimateRole,
  LiePosture,
  parseAssistantReply,
  PREVIEW_TEST_REPLIES,
  RawAssistantReplyInput,
} from '../three/actions/characterActionParser';
import {
  createCustomTapAction,
  DEFAULT_TAP_ACTION_ID,
  PRESET_TAP_ACTIONS,
  readStoredCustomTapActions,
  readStoredSelectedTapActionId,
  TapActionOption,
  writeStoredCustomTapActions,
  writeStoredSelectedTapActionId,
} from '../three/interaction/tapActions';

export interface CharacterProfile {
  id: string;
  name: string;
  roleLabel: string;
  /** Explicit registered model profile ID (falls back to initialBodyType mapping when omitted) */
  modelId?: string;
  initialBodyType?: BodyType;
  initialHairId?: HairAccessoryId;
  initialTopId?: TopAccessoryId;
}

export interface BodyTouchEvent {
  actionId: string;
  actionLabel: string;
  zone: TouchZoneId;
  zoneLabel: string;
  bodyType: BodyType;
  modelId: string;
  localPoint: { x: number; y: number; z: number };
  worldPoint: { x: number; y: number; z: number };
  hairId: HairAccessoryId;
  topId: TopAccessoryId;
  timestamp: number;
}

export interface DotTouchPanelProps {
  character: CharacterProfile;
  onBack: () => void;
  onBodyTap?: (event: BodyTouchEvent) => void;
  onBodyTypeChange?: (bodyType: BodyType) => void;
  onAccessoryChange?: (slot: 'hair' | 'top', id: HairAccessoryId | TopAccessoryId) => void;
  /** Optional callback receiving stripped visible text whenever an assistant reply is parsed */
  onAssistantVisibleText?: (visibleText: string) => void;
}

export interface DotTouchPanelHandle {
  /**
   * [闲人机接入点]
   * 当宿主聊天收到 AI 回复时，调用此方法传入原始文本或 `{ text, action, actions }` 对象。
   * 方法会自动剥离动作 JSON 并只返回可显示的纯文本，同时按顺序驱动或暂存 1~3 步动作串。
   */
  handleAssistantReply: (rawReply: RawAssistantReplyInput) => { visibleText: string };
  /** 直接派发单条已解析的动作指令 */
  applyCharacterAction: (action: CharacterAction) => void;
  /** 直接派发 1~3 步动作串 */
  applyActionSequence: (actions: CharacterAction[]) => void;
}

function detectWebGLSupport(): { supported: boolean; isSoftwareGl: boolean } {
  try {
    const probe = document.createElement('canvas');
    const gl =
      (probe.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (probe.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) {
      return { supported: false, isSoftwareGl: false };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return { supported: true, isSoftwareGl };
  } catch {
    return { supported: false, isSoftwareGl: false };
  }
}

function resolveSocketNode(
  characterRoot: THREE.Group,
  socketName: string | undefined,
  fallbackOffset: THREE.Vector3
): { node: THREE.Object3D | null; offsetInCharSpace: THREE.Vector3 } {
  const node = socketName ? characterRoot.getObjectByName(socketName) ?? null : null;
  if (!node) {
    return { node: null, offsetInCharSpace: fallbackOffset.clone() };
  }
  const savedRotY = characterRoot.rotation.y;
  characterRoot.rotation.y = 0;
  characterRoot.updateMatrixWorld(true);
  const worldPos = new THREE.Vector3().setFromMatrixPosition(node.matrixWorld);
  const offsetInCharSpace = characterRoot.worldToLocal(worldPos);
  characterRoot.rotation.y = savedRotY;
  characterRoot.updateMatrixWorld(true);
  return { node, offsetInCharSpace };
}

/**
 * Model-configured fallback ray-to-segment check using LIVE deformed arm joints.
 * Reads all segments and zone classification rules from `profile.touchConfig`.
 */
function findFallbackTouchHit(
  ray: THREE.Ray,
  cameraPos: THREE.Vector3,
  characterRoot: THREE.Group,
  profile: ModelProfileConfig,
  armRig: CharacterArmRig | null,
  boneMatrices: THREE.Matrix4[]
): { worldPoint: THREE.Vector3; restLocalPoint: THREE.Vector3; zone: TouchZoneId } | null {
  const localOrigin = characterRoot.worldToLocal(ray.origin.clone());
  const worldDirTarget = ray.origin.clone().add(ray.direction);
  const localDir = characterRoot.worldToLocal(worldDirTarget).sub(localOrigin).normalize();
  const localRay = new THREE.Ray(localOrigin, localDir);

  const liveL = armRig?.getLiveArmJointsLocal('left') ?? null;
  const liveR = armRig?.getLiveArmJointsLocal('right') ?? null;

  const targets: Array<{
    p0: THREE.Vector3;
    p1: THREE.Vector3;
    radius: number;
    boneSlot: number;
  }> = [];

  for (const seg of profile.touchConfig.fallbackSegments) {
    if (seg.kind === 'static' && seg.p0 && seg.p1) {
      if (seg.id === 'head' && armRig?.getLiveHeadSegmentLocal) {
        const liveHead = armRig.getLiveHeadSegmentLocal();
        if (liveHead) {
          targets.push({
            p0: liveHead.p0,
            p1: liveHead.p1,
            radius: seg.radius,
            boneSlot: UPPER_BODY_SLOTS.HEAD,
          });
          continue;
        }
      }
      targets.push({
        p0: seg.p0,
        p1: seg.p1,
        radius: seg.radius,
        boneSlot: armRig ? armRig.getBoneSlotForRole('torso') : 0,
      });
    } else if (seg.kind === 'arm_upper' && seg.side) {
      const live = seg.side === 'left' ? liveL : liveR;
      if (!live) continue;
      const role = seg.side === 'left' ? 'upper_arm_l' : 'upper_arm_r';
      targets.push({
        p0: live.shoulder,
        p1: live.shoulder.clone().lerp(live.elbow, 0.3),
        radius: seg.radius,
        boneSlot: armRig ? armRig.getBoneSlotForRole(role) : 0,
      });
    } else if (seg.kind === 'arm_hand' && seg.side) {
      const live = seg.side === 'left' ? liveL : liveR;
      if (!live) continue;
      const role = seg.side === 'left' ? 'hand_l' : 'hand_r';
      targets.push({
        p0: live.wrist,
        p1: live.handTip,
        radius: seg.radius,
        boneSlot: armRig ? armRig.getBoneSlotForRole(role) : 0,
      });
    }
  }

  const ptOnRay = new THREE.Vector3();
  const ptOnSeg = new THREE.Vector3();
  let bestDist = Infinity;
  let bestSegPt: THREE.Vector3 | null = null;
  let bestRayPt: THREE.Vector3 | null = null;
  let bestBoneSlot = 0;

  for (const t of targets) {
    const distSq = localRay.distanceSqToSegment(t.p0, t.p1, ptOnRay, ptOnSeg);
    const dist = Math.sqrt(distSq);
    if (dist <= t.radius && dist < bestDist) {
      bestDist = dist;
      bestSegPt = ptOnSeg.clone();
      bestRayPt = ptOnRay.clone();
      bestBoneSlot = t.boneSlot;
    }
  }

  if (!bestSegPt || !bestRayPt) return null;

  const boneMat = boneMatrices[bestBoneSlot];
  const invBone = boneMat ? boneMat.clone().invert() : new THREE.Matrix4();
  const restSegPt = bestSegPt.clone().applyMatrix4(invBone);
  const restRayPt = bestRayPt.clone().applyMatrix4(invBone);

  const surfaceRestLocal = profile.touchConfig.projectFallbackToSurface
    ? profile.touchConfig.projectFallbackToSurface(restSegPt, restRayPt)
    : restRayPt.clone();

  const localNormal = profile.touchConfig.computeFallbackNormal
    ? profile.touchConfig.computeFallbackNormal(surfaceRestLocal)
    : restRayPt.clone().sub(restSegPt).normalize();

  const camRestLocal = characterRoot.worldToLocal(cameraPos.clone()).applyMatrix4(invBone);
  const viewDirLocal = camRestLocal.sub(surfaceRestLocal).normalize();

  if (localNormal.dot(viewDirLocal) <= 0.0) {
    return null;
  }

  const zone = profile.touchConfig.classifyHit({
    restLocalPoint: surfaceRestLocal,
    restLocalNormal: localNormal,
    restViewDirLocal: viewDirLocal,
    accessorySlot: 'body',
  });

  const deformedSurfaceLocal = boneMat
    ? surfaceRestLocal.clone().applyMatrix4(boneMat)
    : surfaceRestLocal.clone();

  return {
    worldPoint: characterRoot.localToWorld(deformedSurfaceLocal),
    restLocalPoint: surfaceRestLocal,
    zone,
  };
}

function createFloorPlinth(): THREE.Group {
  const floorGroup = new THREE.Group();
  floorGroup.name = 'StudioFloorPlinth';

  const ringCount = 9;
  const positions: number[] = [];
  for (let r = 1; r <= ringCount; r++) {
    const radius = r * 0.072;
    const segments = 14 + r * 8;
    for (let s = 0; s < segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      positions.push(Math.cos(a) * radius, 0.001, Math.sin(a) * radius);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying float vDist;
      void main() {
        vDist = length(position.xz);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(4.2 / max(0.6, -mv.z), 1.4, 3.6);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vDist;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float alpha = smoothstep(0.5, 0.15, d) * smoothstep(0.7, 0.12, vDist) * 0.36;
        gl_FragColor = vec4(0.45, 0.62, 0.85, alpha);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.raycast = () => {};
  floorGroup.add(points);
  return floorGroup;
}

export const DotTouchPanel = forwardRef<DotTouchPanelHandle, DotTouchPanelProps>(
  (
    {
      character,
      onBack,
      onBodyTap,
      onBodyTypeChange,
      onAccessoryChange,
      onAssistantVisibleText,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement | null>(null);

    const initialProfile =
      (character.modelId ? getModelProfile(character.modelId) : null) ??
      getModelProfile(getModelIdForBodyType(character.initialBodyType ?? 'male'));

    const [bodyType, setBodyType] = useState<BodyType>(
      initialProfile?.bodyType ?? character.initialBodyType ?? 'male'
    );
    const [modelId, setModelId] = useState<string>(
      initialProfile?.modelId ?? getModelIdForBodyType(character.initialBodyType ?? 'male')
    );
    const [hairId, setHairId] = useState<HairAccessoryId>(character.initialHairId ?? 'none');
    const [topId, setTopId] = useState<TopAccessoryId>(character.initialTopId ?? 'none');
    const [activeTab, setActiveTab] = useState<'hair' | 'top' | 'action'>('hair');
    const [dockCollapsed, setDockCollapsed] = useState(false);

    const [customTapActions, setCustomTapActions] = useState<TapActionOption[]>(
      readStoredCustomTapActions
    );
    const [selectedTapActionId, setSelectedTapActionId] = useState<string>(() =>
      readStoredSelectedTapActionId(readStoredCustomTapActions())
    );
    const [tapPickerOpen, setTapPickerOpen] = useState(false);
    const [addingCustomAction, setAddingCustomAction] = useState(false);
    const [newActionDraft, setNewActionDraft] = useState('');
    const [editingActionId, setEditingActionId] = useState<string | null>(null);
    const [editActionDraft, setEditActionDraft] = useState('');
    const [lastTapRecord, setLastTapRecord] = useState<{
      actionId: string;
      actionLabel: string;
      zone: TouchZoneId;
      zoneLabel: string;
    } | null>(null);

    const allTapActions: TapActionOption[] = [
      ...PRESET_TAP_ACTIONS,
      ...customTapActions,
    ];
    const selectedTapAction =
      allTapActions.find((item) => item.id === selectedTapActionId) ??
      PRESET_TAP_ACTIONS[0];

    const [isLoadingModel, setIsLoadingModel] = useState(true);
    const [webglError, setWebglError] = useState<string | null>(null);
    const [lastTouchZone, setLastTouchZone] = useState<TouchZoneId | null>(null);
    const [statusNote, setStatusNote] = useState<string | null>(null);
    const [delayedTimerActive, setDelayedTimerActive] = useState(false);
    const [stoolPresetId, setStoolPresetId] = useState<StoolHeightPresetId>('standard');
    const [playerRefState, setPlayerRefState] = useState<PlayerReferenceState>(
      createDefaultPlayerReference
    );
    const [playerPresetIdx, setPlayerPresetIdx] = useState(0);
    const [activeIntimatePreset, setActiveIntimatePreset] =
      useState<IntimatePreset>('cowgirl');
    const [intimateRoleChoice, setIntimateRoleChoice] = useState<'primary' | 'secondary'>(
      'primary'
    );
    const [intimateLeanMode, setIntimateLeanMode] = useState<'upright' | 'leaned'>('upright');
    const [intimateDistanceMode, setIntimateDistanceMode] = useState<'compact' | 'relaxed'>(
      'compact'
    );
    const [halfReclineArm, setHalfReclineArm] = useState<ArmSide>('left');
    const [limbVariantIdx, setLimbVariantIdx] = useState(0);
    const [lastLiePosture, setLastLiePosture] = useState<LiePosture>('left_side');

    // Hand-drag contact detection, release records, and dual-person custom naming state
    const [liveDragContact, setLiveDragContact] = useState<HandDragContactResult | null>(null);
    const [handContactLogs, setHandContactLogs] = useState<HandContactLogEntry[]>([]);
    const [contactLogOpen, setContactLogOpen] = useState(false);
    const [selectedPlayerPointId, setSelectedPlayerPointId] =
      useState<PlayerContactPointId | null>(null);
    const [playerPointCustomNames, setPlayerPointCustomNames] = useState<PlayerCustomNameMap>({});
    const [playerUnboundNote, setPlayerUnboundNote] = useState('');

    const bodyTypeRef = useRef(bodyType);
    const modelIdRef = useRef(modelId);
    const hairIdRef = useRef(hairId);
    const topIdRef = useRef(topId);
    const stoolPresetIdRef = useRef<StoolHeightPresetId>(stoolPresetId);
    const selectedTapActionRef = useRef(selectedTapAction);
    const playerRefStateRef = useRef<PlayerReferenceState>(playerRefState);
    const liveDragContactRef = useRef<HandDragContactResult | null>(null);
    const selectedPlayerPointIdRef = useRef<PlayerContactPointId | null>(selectedPlayerPointId);
    const playerPointCustomNamesRef = useRef<PlayerCustomNameMap>(playerPointCustomNames);
    bodyTypeRef.current = bodyType;
    modelIdRef.current = modelId;
    hairIdRef.current = hairId;
    topIdRef.current = topId;
    stoolPresetIdRef.current = stoolPresetId;
    selectedTapActionRef.current = selectedTapAction;
    playerRefStateRef.current = playerRefState;
    selectedPlayerPointIdRef.current = selectedPlayerPointId;
    playerPointCustomNamesRef.current = playerPointCustomNames;

    const onBodyTapRef = useRef(onBodyTap);
    onBodyTapRef.current = onBodyTap;
    const onAssistantVisibleTextRef = useRef(onAssistantVisibleText);
    onAssistantVisibleTextRef.current = onAssistantVisibleText;

    const touchLabelTimerRef = useRef<number | null>(null);
    const statusTimerRef = useRef<number | null>(null);
    const delayedActionTimerRef = useRef<number | null>(null);
    const delayedActionTokenRef = useRef<number>(0);

    const cancelDelayedActionTimer = useCallback(() => {
      delayedActionTokenRef.current++;
      if (delayedActionTimerRef.current !== null) {
        window.clearTimeout(delayedActionTimerRef.current);
        delayedActionTimerRef.current = null;
      }
      setDelayedTimerActive(false);
    }, []);

    const showTransientStatus = useCallback((msg: string, ms = 2600) => {
      setStatusNote(msg);
      if (statusTimerRef.current !== null) {
        window.clearTimeout(statusTimerRef.current);
      }
      statusTimerRef.current = window.setTimeout(() => {
        setStatusNote(null);
      }, ms);
    }, []);

    const coordinatorRef = useRef<HandActionCoordinator>(new HandActionCoordinator());

    const sceneHandlesRef = useRef<{
      scene: THREE.Scene;
      profile: ModelProfileConfig;
      characterRoot: THREE.Group;
      armRig: CharacterArmRig | null;
      baseDotHandle: AppliedDotLayerHandle | null;
      sharedUniforms: DotMatrixSharedUniforms;
      hairSocket: THREE.Object3D | null;
      hairOffset: THREE.Vector3;
      topSocket: THREE.Object3D | null;
      topOffset: THREE.Vector3;
      hairGroup: THREE.Group | null;
      hairDotHandle: AppliedDotLayerHandle | null;
      topGroup: THREE.Group | null;
      topDotHandle: AppliedDotLayerHandle | null;
      stoolProp: BuiltStoolProp | null;
      bedProp: BuiltBedProp | null;
      playerMarker: BuiltPlayerMarker | null;
      camera: THREE.PerspectiveCamera;
      controls: OrbitControls;
      bodyToken: number;
      hairToken: number;
      topToken: number;
      resetCameraAnim: { active: boolean };
      autoPanFocus: { active: boolean };
    } | null>(null);

    const dispatchCharacterActionWithResult = useCallback(
      (action: CharacterAction): ActionDispatchResult => {
        const res = coordinatorRef.current.dispatchCharacterAction(action);
        if (res.accepted && sceneHandlesRef.current) {
          sceneHandlesRef.current.autoPanFocus.active = true;
        }
        if (res.statusMessage) {
          showTransientStatus(res.statusMessage, 2600);
        }
        return res;
      },
      [showTransientStatus]
    );

    const dispatchActionSequenceWithResult = useCallback(
      (
        actions: readonly CharacterAction[],
        haltedInvalidAfterPrefix?: boolean
      ): ActionDispatchResult => {
        const res = coordinatorRef.current.dispatchActionSequence(actions, {
          haltedInvalidAfterPrefix,
        });
        if (res.accepted && sceneHandlesRef.current) {
          sceneHandlesRef.current.autoPanFocus.active = true;
        }
        if (res.statusMessage) {
          showTransientStatus(res.statusMessage, 2600);
        }
        return res;
      },
      [showTransientStatus]
    );

    const applyCharacterAction = useCallback(
      (action: CharacterAction) => {
        cancelDelayedActionTimer();
        dispatchCharacterActionWithResult(action);
      },
      [cancelDelayedActionTimer, dispatchCharacterActionWithResult]
    );

    const applyActionSequence = useCallback(
      (actions: CharacterAction[]) => {
        cancelDelayedActionTimer();
        dispatchActionSequenceWithResult(actions);
      },
      [cancelDelayedActionTimer, dispatchActionSequenceWithResult]
    );

    const dispatchAssistantReplyWithResult = useCallback(
      (
        rawReply: RawAssistantReplyInput,
        options?: { fromDelayedTimer?: boolean }
      ): { visibleText: string; actionResult: ActionDispatchResult | null } => {
        if (!options?.fromDelayedTimer) {
          cancelDelayedActionTimer();
        }
        const { visibleText, actions, haltedInvalidAfterPrefix } = parseAssistantReply(rawReply);
        if (visibleText) {
          onAssistantVisibleTextRef.current?.(visibleText);
        }
        const actionResult =
          actions.length > 0
            ? dispatchActionSequenceWithResult(actions, haltedInvalidAfterPrefix)
            : null;
        return { visibleText, actionResult };
      },
      [cancelDelayedActionTimer, dispatchActionSequenceWithResult]
    );

    const handleAssistantReply = useCallback(
      (rawReply: RawAssistantReplyInput): { visibleText: string } => {
        const { visibleText } = dispatchAssistantReplyWithResult(rawReply);
        return { visibleText };
      },
      [dispatchAssistantReplyWithResult]
    );

    useImperativeHandle(
      ref,
      () => ({
        handleAssistantReply,
        applyCharacterAction,
        applyActionSequence,
      }),
      [handleAssistantReply, applyCharacterAction, applyActionSequence]
    );

    const applyHairToScene = useCallback(async (nextHairId: HairAccessoryId) => {
      const runtime = sceneHandlesRef.current;
      if (!runtime || !runtime.hairSocket) return;

      const token = ++runtime.hairToken;
      const { group } = await loadHairAsset(nextHairId);

      if (!sceneHandlesRef.current || sceneHandlesRef.current.hairToken !== token) {
        if (group) disposeObject3DTree(group);
        return;
      }

      if (runtime.hairDotHandle) {
        runtime.hairDotHandle.dispose();
        runtime.hairDotHandle = null;
      }
      if (runtime.hairGroup) {
        runtime.hairSocket.remove(runtime.hairGroup);
        disposeObject3DTree(runtime.hairGroup);
        runtime.hairGroup = null;
      }

      if (group) {
        const mountedOnLiveHead = Boolean(
          runtime.armRig?.headBone &&
            runtime.hairSocket &&
            runtime.armRig.headBone.getObjectById(runtime.hairSocket.id)
        );
        if (runtime.armRig && !mountedOnLiveHead) {
          const hairMeshes: THREE.Mesh[] = [];
          group.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh && obj.name !== 'DotMatrixOverlay') {
              hairMeshes.push(obj as THREE.Mesh);
            }
          });
          for (const m of hairMeshes) {
            runtime.armRig.bindHairMesh(m, runtime.hairOffset);
          }
        }
        const handle = applyDotMatrixRenderLayer(group, runtime.sharedUniforms, {
          spacing: 0.0115,
          tintColor: '#b4c9e4',
          dotSize: 7.2,
          bindOffsetInCharSpace: runtime.hairOffset,
          boneIndexRemap: mountedOnLiveHead ? undefined : runtime.armRig?.boneToUniformSlot,
        });
        runtime.hairSocket.add(group);
        runtime.hairGroup = group;
        runtime.hairDotHandle = handle;
      }

      runtime.characterRoot.updateMatrixWorld(true);
    }, []);

    const applyTopToScene = useCallback(
      async (nextTopId: TopAccessoryId, targetBodyType: BodyType = bodyTypeRef.current) => {
        const runtime = sceneHandlesRef.current;
        if (!runtime || !runtime.topSocket) return;

        const token = ++runtime.topToken;
        const { group } = await loadTopAsset(nextTopId, targetBodyType);

        if (!sceneHandlesRef.current || sceneHandlesRef.current.topToken !== token) {
          if (group) disposeObject3DTree(group);
          return;
        }

        if (runtime.topDotHandle) {
          runtime.topDotHandle.dispose();
          runtime.topDotHandle = null;
        }
        if (runtime.topGroup) {
          runtime.topSocket.remove(runtime.topGroup);
          disposeObject3DTree(runtime.topGroup);
          runtime.topGroup = null;
        }

        if (group) {
          if (runtime.armRig) {
            const topMeshes: THREE.Mesh[] = [];
            group.traverse((obj) => {
              if ((obj as THREE.Mesh).isMesh && obj.name !== 'DotMatrixOverlay') {
                topMeshes.push(obj as THREE.Mesh);
              }
            });
            for (const m of topMeshes) {
              runtime.armRig.bindGarmentMesh(m, runtime.topOffset);
            }
          }
          const handle = applyDotMatrixRenderLayer(group, runtime.sharedUniforms, {
            spacing: 0.012,
            tintColor: '#bfd2ea',
            dotSize: 7.3,
            bindOffsetInCharSpace: runtime.topOffset,
            boneIndexRemap: runtime.armRig?.boneToUniformSlot,
          });
          runtime.topSocket.add(group);
          runtime.topGroup = group;
          runtime.topDotHandle = handle;
        }

        runtime.characterRoot.updateMatrixWorld(true);
      },
      []
    );

    const applyModelProfileToScene = useCallback(
      async (nextProfile: ModelProfileConfig) => {
        const runtime = sceneHandlesRef.current;
        if (!runtime) return;

        const token = ++runtime.bodyToken;
        const { group: nextBody } = await loadModelAssetByProfile(nextProfile);

        if (!sceneHandlesRef.current || sceneHandlesRef.current.bodyToken !== token) {
          disposeObject3DTree(nextBody);
          return;
        }

        if (runtime.hairDotHandle) {
          runtime.hairDotHandle.dispose();
          runtime.hairDotHandle = null;
        }
        if (runtime.hairGroup && runtime.hairSocket) {
          runtime.hairSocket.remove(runtime.hairGroup);
          disposeObject3DTree(runtime.hairGroup);
          runtime.hairGroup = null;
        }
        if (runtime.topDotHandle) {
          runtime.topDotHandle.dispose();
          runtime.topDotHandle = null;
        }
        if (runtime.topGroup && runtime.topSocket) {
          runtime.topSocket.remove(runtime.topGroup);
          disposeObject3DTree(runtime.topGroup);
          runtime.topGroup = null;
        }

        const oldRoot = runtime.characterRoot;
        const prevRotY = oldRoot.rotation.y;
        runtime.baseDotHandle?.dispose();
        runtime.scene.remove(oldRoot);
        disposeObject3DTree(oldRoot);

        // Bind skeletal rig strictly from this model's ModelProfileConfig
        const nextArmRig = buildArmRigFromProfile(nextBody, nextProfile);
        coordinatorRef.current.attachAdapter(nextArmRig);
        nextArmRig.syncSkeletonUniforms(runtime.sharedUniforms.uBoneMatrices.value);

        const nextBaseHandle = applyDotMatrixRenderLayer(nextBody, runtime.sharedUniforms, {
          spacing: 0.0112,
          maxPointsPerMesh: 18000,
          tintColor: '#cfdcf0',
          dotSize: 7.2,
          boneIndexRemap: nextArmRig.boneToUniformSlot,
        });
        nextBody.rotation.y = prevRotY;
        runtime.scene.add(nextBody);

        const hairSocketRes = resolveSocketNode(
          nextBody,
          nextProfile.boneMap.hairSocket,
          nextProfile.sockets.hairOffsetInCharSpace
        );
        const topSocketRes = resolveSocketNode(
          nextBody,
          nextProfile.boneMap.topSocket,
          nextProfile.sockets.topOffsetInCharSpace
        );

        runtime.profile = nextProfile;
        runtime.characterRoot = nextBody;
        runtime.armRig = nextArmRig;
        runtime.baseDotHandle = nextBaseHandle;
        runtime.hairSocket = hairSocketRes.node;
        runtime.hairOffset = hairSocketRes.offsetInCharSpace;
        runtime.topSocket = topSocketRes.node;
        runtime.topOffset = topSocketRes.offsetInCharSpace;

        if (nextArmRig.lowerBodyCapability.missingReason) {
          showTransientStatus(nextArmRig.lowerBodyCapability.missingReason, 2800);
        } else if (nextArmRig.upperBodyCapability.missingReason) {
          showTransientStatus(nextArmRig.upperBodyCapability.missingReason, 2800);
        } else if (nextArmRig.supportedHands.length === 1) {
          const onlySide = nextArmRig.supportedHands[0] === 'left' ? '左手' : '右手';
          showTransientStatus(`当前模型缺另侧骨骼，已切换为${onlySide}单手小样`, 2400);
        }

        await Promise.all([
          applyHairToScene(hairIdRef.current),
          applyTopToScene(topIdRef.current, nextProfile.bodyType),
        ]);
        if (!sceneHandlesRef.current || sceneHandlesRef.current.bodyToken !== token) return;

        nextBody.updateMatrixWorld(true);
        runtime.sharedUniforms.uCharRootInvMatrix.value.copy(nextBody.matrixWorld).invert();

        if (
          coordinatorRef.current.hasActiveIntimatePose() &&
          playerRefStateRef.current.intimateModeActive
        ) {
          coordinatorRef.current.resyncIntimateForProfile();
        }
      },
      [applyHairToScene, applyTopToScene, showTransientStatus]
    );

    const handleSelectBodyType = useCallback(
      (nextType: BodyType) => {
        if (nextType === bodyTypeRef.current) return;
        const nextProfile = getModelProfile(getModelIdForBodyType(nextType));
        if (!nextProfile) return;

        setBodyType(nextType);
        setModelId(nextProfile.modelId);
        setLastTouchZone(null);
        try {
          window.localStorage.setItem('stardust_body_type_v1', nextType);
        } catch {
          // Ignore storage errors
        }
        onBodyTypeChange?.(nextType);
        void applyModelProfileToScene(nextProfile);
      },
      [applyModelProfileToScene, onBodyTypeChange]
    );

    const handleSelectHair = useCallback(
      (id: HairAccessoryId) => {
        setHairId(id);
        onAccessoryChange?.('hair', id);
        void applyHairToScene(id);
      },
      [applyHairToScene, onAccessoryChange]
    );

    const handleSelectTop = useCallback(
      (id: TopAccessoryId) => {
        setTopId(id);
        onAccessoryChange?.('top', id);
        void applyTopToScene(id, bodyTypeRef.current);
      },
      [applyTopToScene, onAccessoryChange]
    );

    const handleResetCamera = useCallback(() => {
      const runtime = sceneHandlesRef.current;
      if (!runtime) return;
      runtime.resetCameraAnim.active = true;
    }, []);

    const handleSelectStoolHeight = useCallback(
      (nextId: StoolHeightPresetId) => {
        setStoolPresetId(nextId);
        stoolPresetIdRef.current = nextId;
        const runtime = sceneHandlesRef.current;
        if (!runtime) return;

        const nextSpec = STOOL_PRESETS[nextId];
        if (runtime.stoolProp) {
          runtime.scene.remove(runtime.stoolProp.group);
          runtime.stoolProp.dispose();
          runtime.stoolProp = null;
        }
        const rebuilt = createStoolProp(nextSpec, runtime.sharedUniforms);
        runtime.scene.add(rebuilt.group);
        runtime.stoolProp = rebuilt;

        const lowerSnap = coordinatorRef.current.getLowerBodySnapshot();
        const restPelvisY = runtime.armRig?.lowerBodyCapability.restPelvis.y ?? 0.88;
        const isSeatedOrSitting =
          coordinatorRef.current.isSeatedPose() || lowerSnap.toPelvis.y < restPelvisY - 0.12;

        if (isSeatedOrSitting) {
          const evalSit = evaluateSitOnStool(
            nextSpec,
            runtime.profile,
            coordinatorRef.current.getTargetLowerPose(),
            { durationMs: 520 }
          );
          if (evalSit.ok) {
            const res = dispatchCharacterActionWithResult(evalSit.action);
            if (res.accepted && !res.deferred && !res.statusMessage) {
              showTransientStatus(`已按${nextSpec.label}重新调整坐姿`, 2400);
            }
          }
        } else {
          showTransientStatus(`测试凳已切换为 ${nextSpec.label}`, 2000);
        }
      },
      [dispatchCharacterActionWithResult, showTransientStatus]
    );

    const handleSitOnStool = useCallback(() => {
      const runtime = sceneHandlesRef.current;
      if (!runtime) return;
      const spec = STOOL_PRESETS[stoolPresetIdRef.current];
      const evalSit = evaluateSitOnStool(
        spec,
        runtime.profile,
        coordinatorRef.current.getTargetLowerPose()
      );
      if (!evalSit.ok) {
        showTransientStatus(evalSit.reason, 2600);
        return;
      }
      const { visibleText, actionResult } = dispatchAssistantReplyWithResult({
        text: '我先坐下歇一会儿。',
        action: evalSit.action,
      });
      if (actionResult && (!actionResult.accepted || actionResult.deferred || actionResult.statusMessage)) {
        return;
      }
      showTransientStatus(visibleText || 'TA 稳稳坐到了凳子上', 2600);
    }, [dispatchAssistantReplyWithResult, showTransientStatus]);

    const triggerPreviewAction = useCallback(
      (presetKey: keyof typeof PREVIEW_TEST_REPLIES) => {
        const preset = PREVIEW_TEST_REPLIES[presetKey];
        if (presetKey === 'standUp') {
          const mode = coordinatorRef.current.getPostureMode();
          const targetMode = coordinatorRef.current.getTargetPostureMode();
          const restY =
            sceneHandlesRef.current?.armRig?.lowerBodyCapability.restPelvis.y ?? 0.88;
          const targetLower = coordinatorRef.current.getTargetLowerPose();
          const isNotStanding =
            mode !== 'standing' ||
            targetMode !== 'standing' ||
            coordinatorRef.current.isSeatedPose() ||
            targetLower.pelvisPos.y < restY - 0.12;
          if (!isNotStanding) {
            showTransientStatus('当前已经是站立状态', 2200);
            return;
          }
        }
        if (
          presetKey === 'lieSupine' ||
          presetKey === 'lieLeftSide' ||
          presetKey === 'lieRightSide' ||
          presetKey === 'lieProne'
        ) {
          const pMap: Record<string, LiePosture> = {
            lieSupine: 'supine',
            lieLeftSide: 'left_side',
            lieRightSide: 'right_side',
            lieProne: 'prone',
          };
          setLastLiePosture(pMap[presetKey]);
        }
        if (presetKey === 'lieHalfRecline') {
          const nextArm: ArmSide = halfReclineArm === 'left' ? 'right' : 'left';
          setHalfReclineArm(halfReclineArm === 'left' ? 'right' : 'left');
          setLastLiePosture('half_recline');
          const { visibleText, actionResult } = dispatchAssistantReplyWithResult({
            text: `换用${halfReclineArm === 'left' ? '左' : '右'}手撑床半倚起来。`,
            action: {
              type: 'lie',
              posture: 'half_recline',
              supportArm: halfReclineArm,
              rightKnee: { bend: halfReclineArm === 'left' ? 0.52 : 0.18, flare: 0.24 },
              leftKnee: { bend: halfReclineArm === 'right' ? 0.52 : 0.18, flare: 0.24 },
            },
          });
          if (
            actionResult &&
            (!actionResult.accepted || actionResult.deferred || actionResult.statusMessage)
          ) {
            return;
          }
          showTransientStatus(
            visibleText || `半倚姿势（${halfReclineArm === 'left' ? '左' : '右'}手撑床，再点可换另一只手）`,
            2600
          );
          void nextArm;
          return;
        }
        if (presetKey === 'seqSitReachStand') {
          const runtime = sceneHandlesRef.current;
          if (!runtime) return;
          const spec = STOOL_PRESETS[stoolPresetIdRef.current];
          const evalSit = evaluateSitOnStool(
            spec,
            runtime.profile,
            coordinatorRef.current.getTargetLowerPose()
          );
          if (!evalSit.ok) {
            showTransientStatus(evalSit.reason, 2600);
            return;
          }
          const reachCmd = parseAssistantReply(PREVIEW_TEST_REPLIES.seatedLookReach.rawReply).action;
          const standCmd = parseAssistantReply(PREVIEW_TEST_REPLIES.standUp.rawReply).action;
          const actionsPayload = [evalSit.action, reachCmd, standCmd].filter(Boolean);
          const dynamicReply = `我先坐下歇一会儿。\n<action>${JSON.stringify({
            actions: actionsPayload,
          })}</action>`;
          const { visibleText, actionResult } = dispatchAssistantReplyWithResult(dynamicReply);
          if (
            actionResult &&
            (!actionResult.accepted || actionResult.deferred || actionResult.statusMessage)
          ) {
            return;
          }
          showTransientStatus(visibleText || preset.statusText, 2800);
          return;
        }
        if (presetKey === 'delayedPoseTurn' || presetKey === 'delayedStepReachSeq') {
          cancelDelayedActionTimer();
          const token = delayedActionTokenRef.current;
          setDelayedTimerActive(true);
          showTransientStatus(
            presetKey === 'delayedStepReachSeq'
              ? '已预约 2.2 秒后发「迈半步→伸手」，现在快按住手拖动'
              : '已预约 2.2 秒后发起身/侧身指令，现在可按住手拖动测试',
            2300
          );
          delayedActionTimerRef.current = window.setTimeout(() => {
            delayedActionTimerRef.current = null;
            if (delayedActionTokenRef.current !== token) return;
            setDelayedTimerActive(false);
            const { visibleText, actionResult } = dispatchAssistantReplyWithResult(
              preset.rawReply,
              { fromDelayedTimer: true }
            );
            if (
              actionResult &&
              (!actionResult.accepted || actionResult.deferred || actionResult.statusMessage)
            ) {
              return;
            }
            if (visibleText) {
              showTransientStatus(visibleText, 2800);
            }
          }, 2200);
          return;
        }
        const { visibleText, actionResult } = dispatchAssistantReplyWithResult(preset.rawReply);
        if (
          actionResult &&
          (!actionResult.accepted || actionResult.deferred || actionResult.statusMessage)
        ) {
          return;
        }
        showTransientStatus(visibleText || preset.statusText, 2600);
      },
      [cancelDelayedActionTimer, dispatchAssistantReplyWithResult, halfReclineArm, showTransientStatus]
    );

    const handleModifyLieLimbPoints = useCallback(() => {
      const nextVar = (limbVariantIdx + 1) % 2;
      setLimbVariantIdx(nextVar);
      const posture: LiePosture =
        lastLiePosture === 'bed_edge' ? 'left_side' : lastLiePosture;
      const action: CharacterAction =
        nextVar === 1
          ? {
              type: 'lie',
              posture,
              supportArm: halfReclineArm,
              leftKnee: { bend: 0.88, flare: 0.42 },
              rightKnee: { bend: 0.86, flare: 0.44 },
              leftHand: { x: -0.18, y: 0.42, z: 0.36 },
              leftElbow: { x: -0.26, y: 0.08, z: 0.20 },
              rightHand: { x: 0.14, y: 0.42, z: 0.38 },
              rightElbow: { x: 0.24, y: 0.08, z: 0.20 },
              headLookAt: { x: 0.35, y: 0.12, z: 0.65 },
            }
          : {
              type: 'lie',
              posture,
              supportArm: halfReclineArm,
              leftKnee: { bend: 0.10, flare: 0.04 },
              rightKnee: { bend: 0.12, flare: 0.06 },
              leftHand: { x: -0.46, y: -0.52, z: 0.14 },
              leftElbow: { x: -0.38, y: -0.22, z: 0.04 },
              rightHand: { x: 0.46, y: -0.52, z: 0.14 },
              rightElbow: { x: 0.38, y: -0.22, z: 0.04 },
              headLookAt: null,
            };
      const { actionResult } = dispatchAssistantReplyWithResult({
        text: nextVar === 1 ? '把膝盖屈起并把手抬到头枕边。' : '把腿伸直、双手自然放开到身侧。',
        action,
      });
      if (actionResult && !actionResult.accepted) return;
      showTransientStatus(
        nextVar === 1 ? '已修改点位：深屈膝 + 双手抬向枕边' : '已修改点位：双腿伸展 + 双手放宽至身侧',
        2600
      );
    }, [dispatchAssistantReplyWithResult, halfReclineArm, lastLiePosture, limbVariantIdx, showTransientStatus]);

    const updatePlayerRefAndMarker = useCallback((nextState: PlayerReferenceState) => {
      playerRefStateRef.current = nextState;
      setPlayerRefState(nextState);
      sceneHandlesRef.current?.playerMarker?.update(
        nextState,
        coordinatorRef.current.getPlayerProxyJoints()
      );
    }, []);

    const resolveRoleForPreset = useCallback(
      (preset: IntimatePreset, choice: 'primary' | 'secondary'): IntimateRole => {
        if (preset === 'doggy' || preset === 'spooning') {
          return choice === 'primary' ? 'ta_front' : 'ta_back';
        }
        return choice === 'primary' ? 'ta_over' : 'ta_under';
      },
      []
    );

    const buildIntimateActionWithTuning = useCallback(
      (
        preset: IntimatePreset,
        roleOverride?: 'primary' | 'secondary',
        leanOverride?: 'upright' | 'leaned',
        distOverride?: 'compact' | 'relaxed'
      ): IntimateAction => {
        const rChoice = roleOverride ?? intimateRoleChoice;
        const lMode = leanOverride ?? intimateLeanMode;
        const dMode = distOverride ?? intimateDistanceMode;

        const baseDistMap: Record<IntimatePreset, [number, number]> = {
          missionary: [0.22, 0.30],
          over_under: [0.22, 0.30],
          cowgirl: [0.20, 0.28],
          reverse_cowgirl: [0.20, 0.28],
          doggy: [0.26, 0.35],
          spooning: [0.29, 0.37],
          side_by_side: [0.40, 0.48],
          face_to_face: [0.36, 0.44],
        };
        const [dCompact, dRelaxed] = baseDistMap[preset];
        const distance = dMode === 'compact' ? dCompact : dRelaxed;

        let torsoPitchOffset: number | undefined;
        if (preset === 'cowgirl' || preset === 'reverse_cowgirl') {
          torsoPitchOffset = lMode === 'upright' ? 0.04 : 0.26;
        } else if (preset === 'doggy') {
          torsoPitchOffset = lMode === 'upright' ? 0.06 : 0.26;
        } else if (preset === 'missionary' || preset === 'over_under') {
          torsoPitchOffset = lMode === 'upright' ? -0.06 : -0.20;
        } else if (preset === 'spooning') {
          torsoPitchOffset = lMode === 'upright' ? 0.02 : 0.14;
        }

        return {
          type: 'intimate',
          preset,
          role: resolveRoleForPreset(preset, rChoice),
          distance,
          torsoPitchOffset,
        };
      },
      [intimateDistanceMode, intimateLeanMode, intimateRoleChoice, resolveRoleForPreset]
    );

    const dispatchIntimatePresetAction = useCallback(
      (
        preset: IntimatePreset,
        roleOverride?: 'primary' | 'secondary',
        leanOverride?: 'upright' | 'leaned',
        distOverride?: 'compact' | 'relaxed'
      ) => {
        setActiveIntimatePreset(preset);
        const action = buildIntimateActionWithTuning(
          preset,
          roleOverride,
          leanOverride,
          distOverride
        );
        const roleLabel =
          action.role === 'ta_over'
            ? 'TA在上'
            : action.role === 'ta_under'
              ? 'TA在下'
              : action.role === 'ta_front'
                ? 'TA在前'
                : 'TA在后';
        const presetLabelMap: Record<IntimatePreset, string> = {
          missionary: '面对面上下位',
          cowgirl: '面对面骑乘',
          reverse_cowgirl: '反向骑乘',
          doggy: '跪姿后位',
          spooning: '侧卧同向(勺式)',
          side_by_side: '并排躺',
          face_to_face: '面对面侧躺',
          over_under: '上/下亲密摆位',
        };
        const { actionResult } = dispatchAssistantReplyWithResult({
          text: `调整为${presetLabelMap[preset]}（${roleLabel}）。`,
          action,
        });
        if (
          actionResult &&
          (!actionResult.accepted || actionResult.deferred || actionResult.statusMessage)
        ) {
          return;
        }
        showTransientStatus(`已摆位：${presetLabelMap[preset]} · ${roleLabel}`, 2600);
      },
      [buildIntimateActionWithTuning, dispatchAssistantReplyWithResult, showTransientStatus]
    );

    const dispatchIntimateSequencePair = useCallback(
      (firstPreset: IntimatePreset, secondPreset: IntimatePreset, text: string, doneMsg: string) => {
        setActiveIntimatePreset(secondPreset);
        const firstAct = buildIntimateActionWithTuning(firstPreset);
        const secondAct = buildIntimateActionWithTuning(secondPreset);
        const { visibleText, actionResult } = dispatchAssistantReplyWithResult({
          text,
          actions: [firstAct, secondAct],
        });
        if (
          actionResult &&
          (!actionResult.accepted || actionResult.deferred || actionResult.statusMessage)
        ) {
          return;
        }
        showTransientStatus(visibleText || doneMsg, 2800);
      },
      [buildIntimateActionWithTuning, dispatchAssistantReplyWithResult, showTransientStatus]
    );

    const handleSelectIntimateRole = useCallback(
      (nextChoice: 'primary' | 'secondary') => {
        setIntimateRoleChoice(nextChoice);
        if (
          playerRefStateRef.current.intimateModeActive &&
          coordinatorRef.current.hasActiveIntimatePose()
        ) {
          dispatchIntimatePresetAction(activeIntimatePreset, nextChoice);
        } else {
          const roleName =
            activeIntimatePreset === 'doggy' || activeIntimatePreset === 'spooning'
              ? nextChoice === 'primary'
                ? 'TA在前'
                : 'TA在后'
              : nextChoice === 'primary'
                ? 'TA在上'
                : 'TA在下';
          showTransientStatus(`已切换角色分工：${roleName}`, 2000);
        }
      },
      [activeIntimatePreset, dispatchIntimatePresetAction, showTransientStatus]
    );

    const handleToggleIntimateLean = useCallback(() => {
      const nextLean = intimateLeanMode === 'upright' ? 'leaned' : 'upright';
      setIntimateLeanMode(nextLean);
      if (
        playerRefStateRef.current.intimateModeActive &&
        coordinatorRef.current.hasActiveIntimatePose()
      ) {
        dispatchIntimatePresetAction(activeIntimatePreset, undefined, nextLean);
      } else {
        showTransientStatus(`身体倾角已切换：${nextLean === 'upright' ? '直身/舒展' : '前倾/加深'}`, 2000);
      }
    }, [activeIntimatePreset, dispatchIntimatePresetAction, intimateLeanMode, showTransientStatus]);

    const handleToggleIntimateDistance = useCallback(() => {
      const nextDist = intimateDistanceMode === 'compact' ? 'relaxed' : 'compact';
      setIntimateDistanceMode(nextDist);
      if (
        playerRefStateRef.current.intimateModeActive &&
        coordinatorRef.current.hasActiveIntimatePose()
      ) {
        dispatchIntimatePresetAction(activeIntimatePreset, undefined, undefined, nextDist);
      } else {
        showTransientStatus(`两人间距已切换：${nextDist === 'compact' ? '贴近' : '舒展'}`, 2000);
      }
    }, [activeIntimatePreset, dispatchIntimatePresetAction, intimateDistanceMode, showTransientStatus]);

    const handleToggleIntimateMode = useCallback(() => {
      const prev = playerRefStateRef.current;
      const nextActive = !prev.intimateModeActive;
      const nextState: PlayerReferenceState = {
        ...prev,
        position: { ...prev.position },
        intimateModeActive: nextActive,
      };
      if (!nextActive) {
        const hadPending = coordinatorRef.current.clearPendingIntimateActions();
        setSelectedPlayerPointId(null);
        selectedPlayerPointIdRef.current = null;
        if (liveDragContactRef.current?.owner === 'player') {
          liveDragContactRef.current = null;
          setLiveDragContact(null);
        }
        sceneHandlesRef.current?.playerMarker?.setContactDotsOverlay(false, {
          selectedPointId: null,
          activeContactId: null,
        });
        updatePlayerRefAndMarker(nextState);
        showTransientStatus(
          hadPending
            ? '已退出双人亲密模式，并清空了待执行的亲密动作'
            : '已退出双人亲密模式（不再响应亲密摆位指令）',
          2600
        );
      } else {
        updatePlayerRefAndMarker(nextState);
        showTransientStatus('已开启双人亲密模式，半透明骨架轮廓为玩家空间参照', 2600);
      }
    }, [showTransientStatus, updatePlayerRefAndMarker]);

    const handleToggleStandingFrontPlayer = useCallback(() => {
      const prev = playerRefStateRef.current;
      const switchToStanding = prev.posture !== 'standing';
      const basePreset = switchToStanding
        ? PLAYER_STANDING_TEST_STATE
        : PLAYER_TEST_PRESETS[playerPresetIdx].state;
      const nextState: PlayerReferenceState = {
        intimateModeActive: prev.intimateModeActive,
        ...basePreset,
        position: { ...basePreset.position },
      };
      playerRefStateRef.current = nextState;
      setPlayerRefState(nextState);
      if (
        !switchToStanding &&
        nextState.intimateModeActive &&
        coordinatorRef.current.hasActiveIntimatePose()
      ) {
        coordinatorRef.current.resyncIntimateForProfile();
        sceneHandlesRef.current?.playerMarker?.update(
          nextState,
          coordinatorRef.current.getPlayerProxyJoints()
        );
        showTransientStatus(`玩家已回到床位：${PLAYER_TEST_PRESETS[playerPresetIdx].label}`, 2400);
      } else {
        sceneHandlesRef.current?.playerMarker?.update(nextState, null);
        showTransientStatus(
          switchToStanding
            ? '玩家已站到 TA 身前，可拖手触碰玩家手心/肩膀'
            : `玩家已回到床位：${PLAYER_TEST_PRESETS[playerPresetIdx].label}`,
          2600
        );
      }
    }, [playerPresetIdx, showTransientStatus]);

    const handleCyclePlayerPreset = useCallback(() => {
      const nextIdx = (playerPresetIdx + 1) % PLAYER_TEST_PRESETS.length;
      setPlayerPresetIdx(nextIdx);
      const chosen = PLAYER_TEST_PRESETS[nextIdx];
      const nextState: PlayerReferenceState = {
        intimateModeActive: playerRefStateRef.current.intimateModeActive,
        ...chosen.state,
        position: { ...chosen.state.position },
      };
      playerRefStateRef.current = nextState;
      setPlayerRefState(nextState);
      if (
        nextState.intimateModeActive &&
        coordinatorRef.current.hasActiveIntimatePose()
      ) {
        const res = coordinatorRef.current.resyncIntimateForProfile();
        if (res && !res.accepted) {
          sceneHandlesRef.current?.playerMarker?.update(
            nextState,
            coordinatorRef.current.getPlayerProxyJoints()
          );
          if (res.statusMessage) showTransientStatus(res.statusMessage, 2800);
          return;
        }
        sceneHandlesRef.current?.playerMarker?.update(
          nextState,
          coordinatorRef.current.getPlayerProxyJoints()
        );
        showTransientStatus(`玩家参照已移至：${chosen.label}，TA 已按新参照重新解算`, 2800);
      } else {
        sceneHandlesRef.current?.playerMarker?.update(nextState, null);
        showTransientStatus(`玩家参照已移至：${chosen.label}（点击体位即按此位置解算）`, 2800);
      }
    }, [playerPresetIdx, showTransientStatus]);

    const handleRotatePlayerYaw = useCallback(() => {
      const prev = playerRefStateRef.current;
      const yawOptions = [0, 0.36, -0.36];
      const curIdx = yawOptions.findIndex((y) => Math.abs(y - prev.facingYawRad) < 0.08);
      const nextYaw = yawOptions[(curIdx + 1) % yawOptions.length];
      const nextState: PlayerReferenceState = {
        ...prev,
        position: { ...prev.position },
        facingYawRad: nextYaw,
      };
      playerRefStateRef.current = nextState;
      setPlayerRefState(nextState);
      const deg = Math.round(THREE.MathUtils.radToDeg(nextYaw));
      if (
        nextState.intimateModeActive &&
        coordinatorRef.current.hasActiveIntimatePose()
      ) {
        const res = coordinatorRef.current.resyncIntimateForProfile();
        sceneHandlesRef.current?.playerMarker?.update(
          nextState,
          coordinatorRef.current.getPlayerProxyJoints()
        );
        if (res && !res.accepted && res.statusMessage) {
          showTransientStatus(res.statusMessage, 2600);
          return;
        }
        showTransientStatus(
          `玩家朝向偏角已设为 ${deg >= 0 ? `+${deg}` : deg}°，TA 已重新对齐`,
          2600
        );
      } else {
        sceneHandlesRef.current?.playerMarker?.update(nextState, null);
        showTransientStatus(`玩家朝向偏角已设为 ${deg >= 0 ? `+${deg}` : deg}°`, 2400);
      }
    }, [showTransientStatus]);

    const handleSelectPlayerPoint = useCallback((pointId: PlayerContactPointId) => {
      setSelectedPlayerPointId((prev) => {
        const next = prev === pointId ? null : pointId;
        selectedPlayerPointIdRef.current = next;
        sceneHandlesRef.current?.playerMarker?.setContactDotsOverlay(
          Boolean(liveDragContactRef.current) && playerRefStateRef.current.intimateModeActive,
          { selectedPointId: next }
        );
        return next;
      });
    }, []);

    const handleChangePlayerPointCustomName = useCallback(
      (pointId: PlayerContactPointId, nextRawName: string) => {
        const trimmed = nextRawName.slice(0, 16);
        setPlayerPointCustomNames((prev) => {
          const updated: PlayerCustomNameMap = { ...prev };
          if (trimmed.trim() === '') {
            delete updated[pointId];
          } else {
            updated[pointId] = trimmed;
          }
          playerPointCustomNamesRef.current = updated;
          return updated;
        });
      },
      []
    );

    const handleSelectTapAction = useCallback((id: string) => {
      setSelectedTapActionId(id);
      writeStoredSelectedTapActionId(id);
      setAddingCustomAction(false);
      setEditingActionId(null);
      setTapPickerOpen(false);
    }, []);

    const handleCreateCustomAction = useCallback(() => {
      const clean = newActionDraft.trim().slice(0, 16);
      if (!clean) {
        setAddingCustomAction(false);
        setNewActionDraft('');
        return;
      }
      const existing = [...PRESET_TAP_ACTIONS, ...customTapActions].find(
        (item) => item.label === clean
      );
      if (existing) {
        setSelectedTapActionId(existing.id);
        writeStoredSelectedTapActionId(existing.id);
        setNewActionDraft('');
        setAddingCustomAction(false);
        setTapPickerOpen(false);
        return;
      }
      const created = createCustomTapAction(clean);
      const nextList = [...customTapActions, created];
      setCustomTapActions(nextList);
      writeStoredCustomTapActions(nextList);
      setSelectedTapActionId(created.id);
      writeStoredSelectedTapActionId(created.id);
      setNewActionDraft('');
      setAddingCustomAction(false);
      setTapPickerOpen(false);
    }, [customTapActions, newActionDraft]);

    const handleStartRenameCustomAction = useCallback((item: TapActionOption) => {
      setAddingCustomAction(false);
      setEditingActionId(item.id);
      setEditActionDraft(item.label);
    }, []);

    const handleSaveRenameCustomAction = useCallback(() => {
      if (!editingActionId) return;
      const clean = editActionDraft.trim().slice(0, 16);
      if (!clean) {
        setEditingActionId(null);
        setEditActionDraft('');
        return;
      }
      const nextList = customTapActions.map((item) =>
        item.id === editingActionId ? { ...item, label: clean } : item
      );
      setCustomTapActions(nextList);
      writeStoredCustomTapActions(nextList);
      setEditingActionId(null);
      setEditActionDraft('');
    }, [customTapActions, editActionDraft, editingActionId]);

    const handleDeleteCustomAction = useCallback(
      (id: string) => {
        const nextList = customTapActions.filter((item) => item.id !== id);
        setCustomTapActions(nextList);
        writeStoredCustomTapActions(nextList);
        if (editingActionId === id) {
          setEditingActionId(null);
          setEditActionDraft('');
        }
        if (selectedTapActionId === id) {
          setSelectedTapActionId(DEFAULT_TAP_ACTION_ID);
          writeStoredSelectedTapActionId(DEFAULT_TAP_ACTION_ID);
        }
      },
      [customTapActions, editingActionId, selectedTapActionId]
    );

    // Main WebGL mount & full lifecycle cleanup
    useEffect(() => {
      coordinatorRef.current.setBedContext(STUDIO_BED_SPEC, () => playerRefStateRef.current);
      coordinatorRef.current.setPlayerProxyChangeListener((joints) => {
        sceneHandlesRef.current?.playerMarker?.update(playerRefStateRef.current, joints);
      });
      coordinatorRef.current.setDeferredResultListener((res) => {
        if (res.statusMessage) {
          showTransientStatus(res.statusMessage, 2600);
        }
      });
      const mountEl = containerRef.current;
      if (!mountEl) return;

      const resolvedModelId = modelIdRef.current;
      const bootProfile = getModelProfile(resolvedModelId);
      if (!bootProfile) {
        setWebglError(`未找到模型配置 (${resolvedModelId})，暂不支持直接载入未配置的 GLB。`);
        setIsLoadingModel(false);
        return;
      }

      const { supported, isSoftwareGl } = detectWebGLSupport();
      if (!supported) {
        setWebglError('当前设备暂无可用的 3D 渲染（WebGL），请检查硬件加速或更换浏览器后重试。');
        setIsLoadingModel(false);
        return;
      }

      let disposed = false;
      let rafId = 0;
      let timeoutId = 0;

      const width = Math.max(1, mountEl.clientWidth);
      const height = Math.max(1, mountEl.clientHeight);
      const pixelRatio = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);

      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: !isSoftwareGl,
          alpha: true,
          powerPreference: 'high-performance',
        });
      } catch {
        setWebglError('3D 渲染器初始化失败，请刷新页面或检查浏览器 WebGL 支持。');
        setIsLoadingModel(false);
        return;
      }

      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height);
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.touchAction = 'none';
      mountEl.appendChild(renderer.domElement);

      const scene = new THREE.Scene();

      const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 30);
      camera.position.copy(RIG_SPEC.defaultCameraPos);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.copy(RIG_SPEC.cameraTarget);
      controls.enableRotate = true;
      controls.enableZoom = true;
      controls.enablePan = false;
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.rotateSpeed = 0.78;
      controls.zoomSpeed = 0.9;
      controls.minDistance = 1.15;
      controls.maxDistance = 4.2;
      controls.minPolarAngle = 0.25;
      controls.maxPolarAngle = Math.PI * 0.56;
      controls.touches = {
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
      };
      controls.update();

      const resetCameraAnim = { active: false };
      const autoPanFocus = { active: false };
      const onControlsStart = () => {
        resetCameraAnim.active = false;
        autoPanFocus.active = false;
      };
      controls.addEventListener('start', onControlsStart);

      const floorPlinth = createFloorPlinth();
      scene.add(floorPlinth);

      const bedProp = createBedProp(STUDIO_BED_SPEC);
      scene.add(bedProp.group);

      const playerMarker = createPlayerRefMarker();
      playerMarker.update(playerRefStateRef.current);
      scene.add(playerMarker.group);

      const sharedUniforms = createDotMatrixSharedUniforms(pixelRatio);

      // ── Touch / Hand-Holding / Pointer Gesture Arbiter (GLB-agnostic) ──
      const activePointers = new Map<
        number,
        { startX: number; startY: number; maxMovePx: number; downTime: number }
      >();
      let hadMultiTouchInSession = false;
      let sessionCancelled = false;
      let rippleCursor = 0;

      interface HandPressSession {
        pointerId: number;
        side: ArmSide;
        dragPlane: THREE.Plane;
        grabOffsetWorld: THREE.Vector3;
        startedDragging: boolean;
      }
      let pressedHand: HandPressSession | null = null;

      const raycaster = new THREE.Raycaster();
      const pointerNdc = new THREE.Vector2();
      const tmpPlaneHit = new THREE.Vector3();
      const clock = new THREE.Clock();

      const triggerRippleAt = (
        worldPoint: THREE.Vector3,
        restLocalPoint: THREE.Vector3,
        zone: TouchZoneId
      ) => {
        const runtime = sceneHandlesRef.current;
        if (!runtime) return;

        const idx = rippleCursor % 4;
        rippleCursor++;

        const elapsed = clock.getElapsedTime();
        sharedUniforms.uRipples.value[idx].set(
          restLocalPoint.x,
          restLocalPoint.y,
          restLocalPoint.z,
          elapsed
        );
        sharedUniforms.uRippleColors.value[idx].set(TOUCH_ZONE_META[zone].accentHex);
        sharedUniforms.uRippleScales.value[idx] = TOUCH_ZONE_META[zone].rippleScale;

        if (statusTimerRef.current !== null) {
          window.clearTimeout(statusTimerRef.current);
          statusTimerRef.current = null;
        }
        setStatusNote(null);

        const activeAction = selectedTapActionRef.current;
        const zoneLabel = TOUCH_ZONE_META[zone].label;
        setLastTapRecord({
          actionId: activeAction.id,
          actionLabel: activeAction.label,
          zone,
          zoneLabel,
        });
        setLastTouchZone(zone);
        if (touchLabelTimerRef.current !== null) {
          window.clearTimeout(touchLabelTimerRef.current);
        }
        touchLabelTimerRef.current = window.setTimeout(() => {
          setLastTouchZone(null);
        }, 3200);

        try {
          if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
            navigator.vibrate(10);
          }
        } catch {
          // Ignore unsupported vibration calls
        }

        const deformedLocal = runtime.characterRoot.worldToLocal(worldPoint.clone());
        onBodyTapRef.current?.({
          actionId: activeAction.id,
          actionLabel: activeAction.label,
          zone,
          zoneLabel,
          bodyType: runtime.profile.bodyType,
          modelId: runtime.profile.modelId,
          localPoint: {
            x: Number(deformedLocal.x.toFixed(3)),
            y: Number(deformedLocal.y.toFixed(3)),
            z: Number(deformedLocal.z.toFixed(3)),
          },
          worldPoint: {
            x: Number(worldPoint.x.toFixed(3)),
            y: Number(worldPoint.y.toFixed(3)),
            z: Number(worldPoint.z.toFixed(3)),
          },
          hairId: hairIdRef.current,
          topId: topIdRef.current,
          timestamp: Date.now(),
        });
      };

      const normalMatrix = new THREE.Matrix3();
      const rootWorldQuat = new THREE.Quaternion();

      const raycastCharacter = (
        clientX: number,
        clientY: number
      ): {
        worldPoint: THREE.Vector3;
        restLocalPoint: THREE.Vector3;
        zone: TouchZoneId;
      } | null => {
        const runtime = sceneHandlesRef.current;
        if (!runtime) return null;

        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;

        pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

        runtime.characterRoot.updateMatrixWorld(true);
        raycaster.setFromCamera(pointerNdc, camera);

        const hits = raycaster.intersectObject(runtime.characterRoot, true);
        if (hits.length > 0) {
          const hit = hits[0];
          if (!hit.face) return null;

          normalMatrix.getNormalMatrix(hit.object.matrixWorld);
          const worldNormal = hit.face.normal.clone().applyMatrix3(normalMatrix).normalize();
          const hitDeformedLocal = runtime.characterRoot.worldToLocal(hit.point.clone());

          runtime.characterRoot.getWorldQuaternion(rootWorldQuat);
          const rootInvQuat = rootWorldQuat.clone().invert();
          const localNormal = worldNormal.clone().applyQuaternion(rootInvQuat).normalize();
          const camLocal = runtime.characterRoot.worldToLocal(camera.position.clone());
          const viewDirLocal = camLocal.sub(hitDeformedLocal).normalize();

          if (localNormal.dot(viewDirLocal) <= 0.01) {
            return null;
          }

          const restPoint = hitDeformedLocal.clone();
          const restNormal = localNormal.clone();
          const restViewDir = viewDirLocal.clone();

          if ((hit.object as THREE.SkinnedMesh).isSkinnedMesh) {
            transformHitToBindPose(
              hit,
              runtime.characterRoot,
              runtime.sharedUniforms.uBoneMatrices.value,
              restPoint,
              restNormal,
              restViewDir,
              runtime.armRig?.boneToUniformSlot
            );
          }

          const zone = runtime.profile.touchConfig.classifyHit({
            restLocalPoint: restPoint,
            restLocalNormal: restNormal,
            restViewDirLocal: restViewDir,
            hitZoneHint: hit.object.userData?.zoneHint as string | undefined,
            accessorySlot: hit.object.userData?.accessorySlot as 'body' | 'hair' | 'top' | undefined,
            meshName: hit.object.name,
          });

          return {
            worldPoint: hit.point.clone(),
            restLocalPoint: restPoint,
            zone,
          };
        }

        return findFallbackTouchHit(
          raycaster.ray,
          camera.position,
          runtime.characterRoot,
          runtime.profile,
          runtime.armRig,
          runtime.sharedUniforms.uBoneMatrices.value
        );
      };

      let wasShowingPlayerDots = false;

      const finishHandDragSession = (flushPendingAi: boolean, recordReleaseContact = false) => {
        if (!pressedHand) return;
        const side = pressedHand.side;
        const releaseContact =
          recordReleaseContact && pressedHand.startedDragging
            ? liveDragContactRef.current
            : null;
        if (releaseContact) {
          const logEntry = buildReleaseContactLogEntry(releaseContact);
          setHandContactLogs((prev) => [logEntry, ...prev].slice(0, 20));
        }
        liveDragContactRef.current = null;
        setLiveDragContact(null);
        if (wasShowingPlayerDots) {
          sceneHandlesRef.current?.playerMarker?.setContactDotsOverlay(false, {
            activeContactId: null,
          });
          wasShowingPlayerDots = false;
        }
        const res = coordinatorRef.current.endHandDrag(side, flushPendingAi);
        if (res?.statusMessage) {
          showTransientStatus(res.statusMessage, 2200);
        }
        pressedHand = null;
        controls.enabled = true;
      };

      const onPointerDown = (e: PointerEvent) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;

        if (activePointers.size === 0) {
          hadMultiTouchInSession = false;
          sessionCancelled = false;
        }
        activePointers.set(e.pointerId, {
          startX: e.clientX,
          startY: e.clientY,
          maxMovePx: 0,
          downTime: performance.now(),
        });

        if (activePointers.size >= 2) {
          hadMultiTouchInSession = true;
          if (pressedHand) {
            finishHandDragSession(false, false);
            // OrbitControls missed finger 1 while hand-holding; keep it disabled until all fingers lift
            controls.enabled = false;
          }
          return;
        }

        // Determine grabbable hand via current model's touchConfig + generous world-space hand aura
        const hitInfo = raycastCharacter(e.clientX, e.clientY);
        const runtime = sceneHandlesRef.current;
        let grabSide =
          hitInfo && runtime ? runtime.profile.touchConfig.grabbableZones[hitInfo.zone] : undefined;
        let grabAnchorWorld = hitInfo?.worldPoint ?? null;

        if (!grabSide && runtime?.armRig) {
          const hitDistFromCam = hitInfo ? camera.position.distanceTo(hitInfo.worldPoint) : Infinity;
          const isForearmHit =
            hitInfo?.zone === 'forearm_l' || hitInfo?.zone === 'forearm_r';
          const maxGrabRadius = !hitInfo ? 0.095 : isForearmHit ? 0.088 : 0.070;
          const ptOnRay = new THREE.Vector3();
          const ptOnSeg = new THREE.Vector3();
          let bestRayDist = maxGrabRadius;

          runtime.characterRoot.updateMatrixWorld(true);
          for (const side of ['left', 'right'] as const) {
            if (!coordinatorRef.current.canGrabHand(side)) continue;
            const jointsLocal = runtime.armRig.getLiveArmJointsLocal(side);
            if (!jointsLocal) continue;
            const wWorld = runtime.characterRoot.localToWorld(jointsLocal.wrist.clone());
            const tWorld = runtime.characterRoot.localToWorld(jointsLocal.handTip.clone());
            const distSq = raycaster.ray.distanceSqToSegment(wWorld, tWorld, ptOnRay, ptOnSeg);
            const rDist = Math.sqrt(distSq);
            if (rDist >= bestRayDist) continue;
            const segCamDist = camera.position.distanceTo(ptOnSeg);
            if (!hitInfo || isForearmHit || segCamDist <= hitDistFromCam + 0.025) {
              bestRayDist = rDist;
              grabSide = side;
              grabAnchorWorld = ptOnSeg.clone();
            }
          }
        }

        if (
          grabAnchorWorld &&
          runtime &&
          grabSide &&
          coordinatorRef.current.canGrabHand(grabSide)
        ) {
          const liveWrist = runtime.armRig?.getLiveWristLocal(grabSide);
          if (liveWrist) {
            const wristWorld = runtime.characterRoot.localToWorld(liveWrist.clone());
            const camDir = new THREE.Vector3();
            camera.getWorldDirection(camDir);
            const dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(
              camDir.negate(),
              grabAnchorWorld
            );
            const grabOffsetWorld = wristWorld.sub(grabAnchorWorld);

            controls.enabled = false;
            pressedHand = {
              pointerId: e.pointerId,
              side: grabSide,
              dragPlane,
              grabOffsetWorld,
              startedDragging: false,
            };
            return;
          }
        }

        pressedHand = null;
        controls.enabled = true;
      };

      const onPointerMove = (e: PointerEvent) => {
        const entry = activePointers.get(e.pointerId);
        if (!entry) return;
        const dist = Math.hypot(e.clientX - entry.startX, e.clientY - entry.startY);
        if (dist > entry.maxMovePx) {
          entry.maxMovePx = dist;
        }

        const runtime = sceneHandlesRef.current;
        if (
          pressedHand &&
          pressedHand.pointerId === e.pointerId &&
          !hadMultiTouchInSession &&
          !sessionCancelled &&
          runtime
        ) {
          if (!pressedHand.startedDragging) {
            if (dist <= 8) return;
            if (!coordinatorRef.current.beginHandDrag(pressedHand.side)) {
              pressedHand = null;
              controls.enabled = true;
              return;
            }
            pressedHand.startedDragging = true;
            showTransientStatus(
              pressedHand.side === 'left' ? '牵着左手' : '牵着右手',
              1400
            );
            try {
              if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                navigator.vibrate(8);
              }
            } catch {
              // Ignore vibration errors
            }
          }

          const rect = renderer.domElement.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return;
          pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

          raycaster.setFromCamera(pointerNdc, camera);
          if (raycaster.ray.intersectPlane(pressedHand.dragPlane, tmpPlaneHit)) {
            const desiredWristWorld = tmpPlaneHit.clone().add(pressedHand.grabOffsetWorld);
            runtime.characterRoot.updateMatrixWorld(true);
            const desiredWristLocal = runtime.characterRoot.worldToLocal(desiredWristWorld);
            coordinatorRef.current.updateHandDragTarget(pressedHand.side, desiredWristLocal);
          }
        }
      };

      const onPointerUp = (e: PointerEvent) => {
        const entry = activePointers.get(e.pointerId);
        activePointers.delete(e.pointerId);

        if (!entry) return;
        const dist = Math.hypot(e.clientX - entry.startX, e.clientY - entry.startY);
        const maxMove = Math.max(entry.maxMovePx, dist);
        const duration = performance.now() - entry.downTime;

        const wasDraggingHand =
          Boolean(pressedHand && pressedHand.pointerId === e.pointerId && pressedHand.startedDragging);

        if (pressedHand && pressedHand.pointerId === e.pointerId) {
          finishHandDragSession(true, wasDraggingHand);
        }

        const isCleanSingleTap =
          !wasDraggingHand &&
          !sessionCancelled &&
          !hadMultiTouchInSession &&
          activePointers.size === 0 &&
          maxMove <= 10 &&
          duration <= 320;

        if (isCleanSingleTap) {
          const hitInfo = raycastCharacter(e.clientX, e.clientY);
          if (hitInfo) {
            triggerRippleAt(hitInfo.worldPoint, hitInfo.restLocalPoint, hitInfo.zone);
          }
        }

        if (activePointers.size === 0) {
          hadMultiTouchInSession = false;
          sessionCancelled = false;
          controls.enabled = true;
        }
      };

      const onPointerCancel = (e: PointerEvent) => {
        activePointers.delete(e.pointerId);
        sessionCancelled = true;
        if (pressedHand && pressedHand.pointerId === e.pointerId) {
          finishHandDragSession(true, false);
        }
        if (activePointers.size === 0) {
          hadMultiTouchInSession = false;
          controls.enabled = true;
        }
      };

      const canvasEl = renderer.domElement;
      canvasEl.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('pointerup', onPointerUp, { passive: true });
      window.addEventListener('pointercancel', onPointerCancel, { passive: true });

      const onContextLost = (e: Event) => {
        e.preventDefault();
        setWebglError('3D 渲染上下文已中断，请返回重试或刷新页面。');
      };
      const onContextRestored = () => {
        setWebglError(null);
      };
      canvasEl.addEventListener('webglcontextlost', onContextLost);
      canvasEl.addEventListener('webglcontextrestored', onContextRestored);

      const onResize = () => {
        if (!mountEl || disposed) return;
        const w = Math.max(1, mountEl.clientWidth);
        const h = Math.max(1, mountEl.clientHeight);
        const pr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(pr);
        renderer.setSize(w, h);
        sharedUniforms.uPixelRatio.value = pr;
      };
      window.addEventListener('resize', onResize);

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (state === gl.UNSIGNALED) {
              timeoutId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              timeoutId = window.setTimeout(cb, 80);
            }
          };
          timeoutId = window.setTimeout(poll, 5);
        } else {
          timeoutId = window.setTimeout(cb, 80);
        }
      };

      const tick = () => {
        if (disposed) return;

        const delta = Math.min(clock.getDelta(), 0.05);
        const elapsed = clock.elapsedTime;
        sharedUniforms.uTime.value = elapsed;

        const runtime = sceneHandlesRef.current;
        if (runtime) {
          const livePosture = coordinatorRef.current.getPostureMode();
          const idleSwayScale =
            livePosture === 'lying' || livePosture === 'bed_edge' ? 0 : 1;
          runtime.characterRoot.rotation.y = Math.sin(elapsed * 0.45) * 0.014 * idleSwayScale;

          coordinatorRef.current.step(delta);
          runtime.armRig?.syncSkeletonUniforms(runtime.sharedUniforms.uBoneMatrices.value);

          if (runtime.resetCameraAnim.active) {
            runtime.autoPanFocus.active = false;
            const factor = 1 - Math.exp(-8 * delta);
            const tMode = coordinatorRef.current.getTargetPostureMode();
            const isOnBed = tMode === 'lying' || tMode === 'bed_edge';
            const goalCamPos = isOnBed
              ? new THREE.Vector3(0.28, 1.38, 2.30)
              : RIG_SPEC.defaultCameraPos;
            const goalTarget = isOnBed
              ? new THREE.Vector3(0.68, 0.54, -0.05)
              : RIG_SPEC.cameraTarget;
            camera.position.lerp(goalCamPos, factor);
            controls.target.lerp(goalTarget, factor);
            if (
              camera.position.distanceTo(goalCamPos) < 0.005 &&
              controls.target.distanceTo(goalTarget) < 0.005
            ) {
              camera.position.copy(goalCamPos);
              controls.target.copy(goalTarget);
              runtime.resetCameraAnim.active = false;
            }
          } else if (runtime.autoPanFocus.active) {
            const tMode = coordinatorRef.current.getTargetPostureMode();
            const targetPose = coordinatorRef.current.getTargetLowerPose();
            const desiredFocus =
              tMode === 'lying'
                ? new THREE.Vector3(
                    targetPose.pelvisPos.x * 0.92 + 0.05,
                    0.54,
                    targetPose.pelvisPos.z
                  )
                : tMode === 'bed_edge'
                  ? new THREE.Vector3(0.32, 0.72, -0.02)
                  : new THREE.Vector3(
                      targetPose.pelvisPos.x,
                      RIG_SPEC.cameraTarget.y,
                      targetPose.pelvisPos.z
                    );
            const panFactor = 1 - Math.exp(-4.8 * delta);
            const prevTarget = controls.target.clone();
            controls.target.lerp(desiredFocus, panFactor);
            const panDelta = controls.target.clone().sub(prevTarget);
            camera.position.add(panDelta);
            if (controls.target.distanceTo(desiredFocus) < 0.004) {
              runtime.autoPanFocus.active = false;
            }
          }

          runtime.characterRoot.updateMatrixWorld(true);
          sharedUniforms.uCharRootInvMatrix.value.copy(runtime.characterRoot.matrixWorld).invert();

          const activeDragSide =
            pressedHand && pressedHand.startedDragging ? pressedHand.side : null;
          const pState = playerRefStateRef.current;

          if (activeDragSide && runtime.armRig) {
            const contactFrame = runtime.armRig.getLiveSelfContactFrame(activeDragSide);
            const playerJoints = pState.intimateModeActive
              ? runtime.playerMarker?.getLatestJoints() ?? null
              : null;
            const nextContact = evaluateHandDragContact({
              side: activeDragSide,
              characterRoot: runtime.characterRoot,
              profile: runtime.profile,
              frame: contactFrame,
              intimateModeActive: pState.intimateModeActive,
              playerJoints,
              customNames: playerPointCustomNamesRef.current,
              previousContact: liveDragContactRef.current,
            });

            const prevContact = liveDragContactRef.current;
            if (
              (nextContact?.key ?? null) !== (prevContact?.key ?? null) ||
              (nextContact?.promptText ?? null) !== (prevContact?.promptText ?? null)
            ) {
              liveDragContactRef.current = nextContact;
              setLiveDragContact(nextContact);
            }

            if (pState.intimateModeActive) {
              runtime.playerMarker?.setContactDotsOverlay(true, {
                selectedPointId: selectedPlayerPointIdRef.current,
                activeContactId:
                  nextContact?.owner === 'player'
                    ? (nextContact.targetId as PlayerContactPointId)
                    : null,
              });
              wasShowingPlayerDots = true;
            } else if (wasShowingPlayerDots) {
              runtime.playerMarker?.setContactDotsOverlay(false, {
                activeContactId: null,
              });
              wasShowingPlayerDots = false;
            }
          } else {
            if (liveDragContactRef.current !== null) {
              liveDragContactRef.current = null;
              setLiveDragContact(null);
            }
            if (wasShowingPlayerDots) {
              runtime.playerMarker?.setContactDotsOverlay(false, {
                activeContactId: null,
              });
              wasShowingPlayerDots = false;
            }
          }
        }

        controls.update();
        renderer.render(scene, camera);

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          rafId = window.requestAnimationFrame(tick);
        }
      };

      // Load Initial Model Profile + Rig + Accessories
      (async () => {
        try {
          const { group: bodyGroup } = await loadModelAssetByProfile(bootProfile);
          if (disposed) {
            disposeObject3DTree(bodyGroup);
            return;
          }

          const armRig = buildArmRigFromProfile(bodyGroup, bootProfile);
          coordinatorRef.current.attachAdapter(armRig);
          armRig.syncSkeletonUniforms(sharedUniforms.uBoneMatrices.value);

          const initialBaseDotHandle = applyDotMatrixRenderLayer(bodyGroup, sharedUniforms, {
            spacing: 0.0112,
            maxPointsPerMesh: 18000,
            tintColor: '#cfdcf0',
            dotSize: 7.2,
            boneIndexRemap: armRig.boneToUniformSlot,
          });
          scene.add(bodyGroup);

          const hairSocketRes = resolveSocketNode(
            bodyGroup,
            bootProfile.boneMap.hairSocket,
            bootProfile.sockets.hairOffsetInCharSpace
          );
          const topSocketRes = resolveSocketNode(
            bodyGroup,
            bootProfile.boneMap.topSocket,
            bootProfile.sockets.topOffsetInCharSpace
          );

          const initialStool = createStoolProp(
            STOOL_PRESETS[stoolPresetIdRef.current],
            sharedUniforms
          );
          scene.add(initialStool.group);

          sceneHandlesRef.current = {
            scene,
            profile: bootProfile,
            characterRoot: bodyGroup,
            armRig,
            baseDotHandle: initialBaseDotHandle,
            sharedUniforms,
            hairSocket: hairSocketRes.node,
            hairOffset: hairSocketRes.offsetInCharSpace,
            topSocket: topSocketRes.node,
            topOffset: topSocketRes.offsetInCharSpace,
            hairGroup: null,
            hairDotHandle: null,
            topGroup: null,
            topDotHandle: null,
            stoolProp: initialStool,
            bedProp,
            playerMarker,
            camera,
            controls,
            bodyToken: 0,
            hairToken: 0,
            topToken: 0,
            resetCameraAnim,
            autoPanFocus,
          };

          if (armRig.lowerBodyCapability.missingReason) {
            showTransientStatus(armRig.lowerBodyCapability.missingReason, 2800);
          } else if (armRig.upperBodyCapability.missingReason) {
            showTransientStatus(armRig.upperBodyCapability.missingReason, 2800);
          } else if (armRig.supportedHands.length === 1) {
            const onlySide = armRig.supportedHands[0] === 'left' ? '左手' : '右手';
            showTransientStatus(`当前模型缺另侧骨骼，已切换为${onlySide}单手小样`, 2400);
          }

          await Promise.all([
            applyHairToScene(hairIdRef.current),
            applyTopToScene(topIdRef.current, bootProfile.bodyType),
          ]);

          if (disposed) return;

          bodyGroup.updateMatrixWorld(true);
          sharedUniforms.uCharRootInvMatrix.value.copy(bodyGroup.matrixWorld).invert();

          if (!isSoftwareGl) {
            renderer.compile(scene, camera);
          }

          setIsLoadingModel(false);
          tick();
        } catch {
          if (!disposed) {
            setWebglError('3D 模型加载失败，请返回重试。');
            setIsLoadingModel(false);
          }
        }
      })();

      return () => {
        disposed = true;
        coordinatorRef.current.setPlayerProxyChangeListener(null);
        coordinatorRef.current.setDeferredResultListener(null);
        window.cancelAnimationFrame(rafId);
        window.clearTimeout(timeoutId);
        if (touchLabelTimerRef.current !== null) {
          window.clearTimeout(touchLabelTimerRef.current);
        }
        if (statusTimerRef.current !== null) {
          window.clearTimeout(statusTimerRef.current);
        }
        if (delayedActionTimerRef.current !== null) {
          window.clearTimeout(delayedActionTimerRef.current);
        }

        controls.removeEventListener('start', onControlsStart);
        controls.dispose();

        canvasEl.removeEventListener('pointerdown', onPointerDown, { capture: true });
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerCancel);
        canvasEl.removeEventListener('webglcontextlost', onContextLost);
        canvasEl.removeEventListener('webglcontextrestored', onContextRestored);
        window.removeEventListener('resize', onResize);

        const runtime = sceneHandlesRef.current;
        if (runtime) {
          runtime.bodyToken++;
          runtime.hairToken++;
          runtime.topToken++;
          runtime.hairDotHandle?.dispose();
          runtime.topDotHandle?.dispose();
          runtime.baseDotHandle?.dispose();
          if (runtime.hairGroup) disposeObject3DTree(runtime.hairGroup);
          if (runtime.topGroup) disposeObject3DTree(runtime.topGroup);
          if (runtime.stoolProp) {
            scene.remove(runtime.stoolProp.group);
            runtime.stoolProp.dispose();
          }
          if (runtime.bedProp) {
            scene.remove(runtime.bedProp.group);
            runtime.bedProp.dispose();
          }
          if (runtime.playerMarker) {
            scene.remove(runtime.playerMarker.group);
            runtime.playerMarker.dispose();
          }
          scene.remove(runtime.characterRoot);
          disposeObject3DTree(runtime.characterRoot);
          sceneHandlesRef.current = null;
        }

        scene.remove(floorPlinth);
        disposeObject3DTree(floorPlinth);

        renderer.dispose();
        if (canvasEl.parentNode === mountEl) {
          mountEl.removeChild(canvasEl);
        }
      };
    }, [applyHairToScene, applyTopToScene, showTransientStatus]);

    const activeHairLabel = HAIR_ACCESSORIES.find((h) => h.id === hairId)?.label ?? '';
    const activeTopLabel = TOP_ACCESSORIES.find((t) => t.id === topId)?.label ?? '';

    const subtitleText =
      statusNote ??
      (lastTouchZone && lastTapRecord
        ? `${lastTapRecord.actionLabel} · ${lastTapRecord.zoneLabel}`
        : character.roleLabel);

    return (
      <div
        className="relative w-full h-[100dvh] overflow-hidden select-none"
        style={{
          background:
            'radial-gradient(circle at 50% 38%, #121a2b 0%, #0a0e18 58%, #06080e 100%)',
        }}
      >
        <div ref={containerRef} className="absolute inset-0 w-full h-full touch-none" />

        <header className="relative z-10 flex items-center justify-between px-3 pt-safe pb-2 pointer-events-none">
          <button
            type="button"
            onClick={onBack}
            aria-label="返回"
            className="pointer-events-auto min-h-[44px] px-3 flex items-center gap-1.5 rounded-xl bg-[#0e1421]/90 border border-white/10 text-slate-200 hover:text-white active:scale-[0.97] transition-transform text-sm font-medium"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="whitespace-nowrap">返回</span>
          </button>

          <div className="pointer-events-none flex flex-col items-center text-center px-2 min-w-0">
            <span className="text-sm font-semibold tracking-tight text-slate-100 truncate">
              {character.name}
            </span>
            <span className="text-xs text-slate-400 truncate">{subtitleText}</span>
          </div>

          <button
            type="button"
            onClick={handleResetCamera}
            aria-label="重置视角"
            title="重置视角"
            className="pointer-events-auto min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#0e1421]/90 border border-white/10 text-slate-300 hover:text-white active:scale-[0.97] transition-transform"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </header>

        {!webglError && liveDragContact && (
          <div className="relative z-10 flex justify-center px-3 pt-1 pointer-events-none">
            <div className="px-3.5 py-1.5 rounded-xl bg-[#0d1526]/95 border border-emerald-400/45 shadow-lg text-xs font-medium text-emerald-200 tracking-wide">
              {liveDragContact.promptText}
            </div>
          </div>
        )}

        {isLoadingModel && !webglError && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center pointer-events-none">
            <div className="px-5 py-3 rounded-2xl bg-[#0e1421]/95 border border-white/10 text-sm text-slate-200">
              正在加载 3D 点阵模型…
            </div>
          </div>
        )}

        {webglError && (
          <div className="absolute inset-0 z-20 flex items-center justify-center px-6">
            <div className="max-w-sm w-full rounded-2xl bg-[#0e1421] border border-white/10 p-6 text-center space-y-4">
              <h2 className="text-base font-semibold text-slate-100">无法启动 3D 预览</h2>
              <p className="text-sm text-slate-400 leading-relaxed">{webglError}</p>
              <button
                type="button"
                onClick={onBack}
                className="w-full min-h-[44px] rounded-xl bg-sky-500 text-slate-950 font-semibold text-sm active:scale-[0.98] transition-transform"
              >
                返回入口
              </button>
            </div>
          </div>
        )}

        {!webglError && (
          <div className="fixed bottom-0 left-0 right-0 z-10 flex flex-col items-center px-3 pb-safe pointer-events-none">
            <div className="w-full max-w-md pointer-events-auto rounded-2xl bg-[#0d1320]/95 border border-white/10 shadow-2xl overflow-hidden">
              {tapPickerOpen && (
                <div className="p-2.5 border-b border-white/10 bg-[#0b101b] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-300">选择点击动作</span>
                    <button
                      type="button"
                      onClick={() => {
                        setTapPickerOpen(false);
                        setAddingCustomAction(false);
                        setEditingActionId(null);
                      }}
                      aria-label="关闭点击动作选择"
                      className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-100"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {PRESET_TAP_ACTIONS.map((item) => {
                      const selected = selectedTapAction.id === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectTapAction(item.id)}
                          className={`min-h-[36px] px-3 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                            selected
                              ? 'bg-sky-400 text-slate-950 font-semibold'
                              : 'bg-white/6 text-slate-200 hover:bg-white/12'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}

                    {!addingCustomAction && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingActionId(null);
                          setNewActionDraft('');
                          setAddingCustomAction(true);
                        }}
                        className="min-h-[36px] px-3 rounded-xl text-xs font-medium whitespace-nowrap border border-dashed border-sky-400/40 text-sky-300 hover:bg-sky-500/15 flex items-center gap-1 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>自定义</span>
                      </button>
                    )}
                  </div>

                  {customTapActions.length > 0 && (
                    <div className="space-y-1.5 pt-1 border-t border-white/6 max-h-36 overflow-y-auto">
                      {customTapActions.map((item) => {
                        const selected = selectedTapAction.id === item.id;
                        const isEditing = editingActionId === item.id;
                        if (isEditing) {
                          return (
                            <div key={item.id} className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={editActionDraft}
                                onChange={(e) => setEditActionDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleSaveRenameCustomAction();
                                  if (e.key === 'Escape') setEditingActionId(null);
                                }}
                                maxLength={16}
                                autoFocus
                                placeholder="输入动作名称"
                                className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-white/8 border border-sky-400/40 text-xs text-slate-100 outline-none"
                              />
                              <button
                                type="button"
                                onClick={handleSaveRenameCustomAction}
                                aria-label="保存名称"
                                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl bg-sky-400 text-slate-950"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingActionId(null)}
                                aria-label="取消改名"
                                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl bg-white/6 text-slate-300"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          );
                        }

                        return (
                          <div
                            key={item.id}
                            className="flex items-center gap-1.5"
                          >
                            <button
                              type="button"
                              onClick={() => handleSelectTapAction(item.id)}
                              className={`flex-1 min-h-[36px] px-3 rounded-xl text-left text-xs font-medium truncate transition-colors ${
                                selected
                                  ? 'bg-sky-400 text-slate-950 font-semibold'
                                  : 'bg-white/5 text-slate-200 hover:bg-white/10'
                              }`}
                            >
                              {item.label}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStartRenameCustomAction(item)}
                              aria-label={`重命名${item.label}`}
                              title="改名"
                              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl bg-white/5 text-slate-300 hover:text-white hover:bg-white/10"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCustomAction(item.id)}
                              aria-label={`删除${item.label}`}
                              title="删除"
                              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl bg-white/5 text-slate-400 hover:text-rose-300 hover:bg-rose-500/15"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {addingCustomAction && (
                    <div className="flex items-center gap-1.5 pt-1">
                      <input
                        type="text"
                        value={newActionDraft}
                        onChange={(e) => setNewActionDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleCreateCustomAction();
                          if (e.key === 'Escape') {
                            setAddingCustomAction(false);
                            setNewActionDraft('');
                          }
                        }}
                        maxLength={16}
                        autoFocus
                        placeholder="输入自定义动作，如：踹"
                        className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-white/8 border border-sky-400/40 text-xs text-slate-100 placeholder:text-slate-500 outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleCreateCustomAction}
                        className="min-h-[36px] px-3 rounded-xl bg-sky-400 text-slate-950 text-xs font-semibold whitespace-nowrap"
                      >
                        添加
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAddingCustomAction(false);
                          setNewActionDraft('');
                        }}
                        aria-label="取消新增"
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl bg-white/6 text-slate-300"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-white/8">
                <button
                  type="button"
                  onClick={() => setTapPickerOpen((v) => !v)}
                  className="min-h-[34px] px-2.5 rounded-xl bg-white/6 hover:bg-white/10 text-xs font-medium text-slate-100 flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <span>点击动作：{selectedTapAction.label}</span>
                  {tapPickerOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>

                <span className="text-xs text-sky-300/90 truncate tabular-nums">
                  {lastTapRecord
                    ? `${lastTapRecord.actionLabel} · ${lastTapRecord.zoneLabel}`
                    : '轻点身体部位触发'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 px-2.5 py-1 border-b border-white/8 bg-[#0b101b]/70">
                <button
                  type="button"
                  onClick={() => setContactLogOpen((v) => !v)}
                  className="min-h-[30px] px-2 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <History className="w-3.5 h-3.5 text-emerald-300" />
                  <span>松手记录 ({handContactLogs.length})</span>
                  {contactLogOpen ? (
                    <ChevronDown className="w-3 h-3 text-slate-400" />
                  ) : (
                    <ChevronUp className="w-3 h-3 text-slate-400" />
                  )}
                </button>
                <span className="text-[11px] text-emerald-200/85 truncate tabular-nums">
                  {handContactLogs.length > 0
                    ? handContactLogs[0].summaryText
                    : '松手时若碰到部位记一条'}
                </span>
              </div>

              {contactLogOpen && (
                <div className="px-2.5 py-2 border-b border-white/8 bg-[#090e18] space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-300">
                      松手接触记录（仅松手时实际碰到才记录）
                    </span>
                    {handContactLogs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setHandContactLogs([])}
                        className="text-[11px] text-slate-400 hover:text-rose-300 px-1.5 py-0.5 rounded"
                      >
                        清空
                      </button>
                    )}
                  </div>
                  {handContactLogs.length === 0 ? (
                    <div className="text-[11px] text-slate-500 py-1">
                      暂无记录。拖动 TA 的手碰到自己或玩家部位后松手，会在这里留下一条记录。
                    </div>
                  ) : (
                    <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
                      {handContactLogs.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between text-[11px] px-2 py-1 rounded-lg bg-white/5 text-slate-200"
                        >
                          <span className="truncate">{entry.summaryText}</span>
                          <span className="text-[10px] text-slate-400 ml-2 shrink-0 tabular-nums">
                            {new Date(entry.timestamp).toLocaleTimeString('zh-CN', {
                              hour12: false,
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 px-2 py-1.5 border-b border-white/8">
                <div className="grid grid-cols-2 gap-1.5 flex-1">
                  {BODY_TYPE_LIST.map((tmpl) => {
                    const selected = bodyType === tmpl.id;
                    return (
                      <button
                        key={tmpl.id}
                        type="button"
                        onClick={() => handleSelectBodyType(tmpl.id)}
                        className={`min-h-[38px] px-3 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                          selected
                            ? 'bg-sky-400 text-slate-950 font-semibold'
                            : 'bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {tmpl.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setDockCollapsed((v) => !v)}
                  aria-label={dockCollapsed ? '展开配件面板' : '收起配件面板'}
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-100"
                >
                  {dockCollapsed ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>
              </div>

              {!dockCollapsed && (
                <div className="p-2 space-y-2">
                  <div className="flex items-center gap-1 overflow-x-auto">
                    <button
                      type="button"
                      onClick={() => setActiveTab('hair')}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                        activeTab === 'hair'
                          ? 'bg-sky-500/20 text-sky-300 border border-sky-400/30'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      发型 · {activeHairLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('top')}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                        activeTab === 'top'
                          ? 'bg-sky-500/20 text-sky-300 border border-sky-400/30'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      上衣 · {activeTopLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('action')}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                        activeTab === 'action'
                          ? 'bg-sky-500/20 text-sky-300 border border-sky-400/30'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      测试动作
                    </button>
                  </div>

                  {activeTab === 'hair' && (
                    <div className="grid grid-cols-3 gap-1.5">
                      {HAIR_ACCESSORIES.map((item) => {
                        const selected = hairId === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelectHair(item.id as HairAccessoryId)}
                            className={`min-h-[44px] px-2 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                              selected
                                ? 'bg-sky-400 text-slate-950 font-semibold'
                                : 'bg-white/5 text-slate-300 hover:bg-white/10'
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {activeTab === 'top' && (
                    <div className="grid grid-cols-3 gap-1.5">
                      {TOP_ACCESSORIES.map((item) => {
                        const selected = topId === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelectTop(item.id as TopAccessoryId)}
                            className={`min-h-[44px] px-2 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                              selected
                                ? 'bg-sky-400 text-slate-950 font-semibold'
                                : 'bg-white/5 text-slate-300 hover:bg-white/10'
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {activeTab === 'action' && (
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                      <div className="space-y-1.5 pb-1.5 border-b border-white/8">
                        <div className="text-[11px] font-medium text-sky-300/90 px-0.5">
                          单人躺姿 · 测试床
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => triggerPreviewAction('seqBedEdgeSupineSide')}
                            className="min-h-[36px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-sky-400/25 border border-sky-300/45 text-sky-100 hover:bg-sky-400 hover:text-slate-950 transition-colors col-span-2"
                          >
                            {PREVIEW_TEST_REPLIES.seqBedEdgeSupineSide.label}
                          </button>
                          <button
                            type="button"
                            onClick={() => triggerPreviewAction('bedEdge')}
                            className="min-h-[34px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-white/10 text-slate-100 hover:bg-sky-400 hover:text-slate-950 transition-colors"
                          >
                            {PREVIEW_TEST_REPLIES.bedEdge.label}
                          </button>
                          <button
                            type="button"
                            onClick={() => triggerPreviewAction('lieSupine')}
                            className="min-h-[34px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-white/10 text-slate-100 hover:bg-sky-400 hover:text-slate-950 transition-colors"
                          >
                            {PREVIEW_TEST_REPLIES.lieSupine.label}
                          </button>
                          <button
                            type="button"
                            onClick={() => triggerPreviewAction('lieLeftSide')}
                            className="min-h-[34px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-white/10 text-slate-100 hover:bg-sky-400 hover:text-slate-950 transition-colors"
                          >
                            {PREVIEW_TEST_REPLIES.lieLeftSide.label}
                          </button>
                          <button
                            type="button"
                            onClick={() => triggerPreviewAction('lieRightSide')}
                            className="min-h-[34px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-white/10 text-slate-100 hover:bg-sky-400 hover:text-slate-950 transition-colors"
                          >
                            {PREVIEW_TEST_REPLIES.lieRightSide.label}
                          </button>
                          <button
                            type="button"
                            onClick={() => triggerPreviewAction('lieProne')}
                            className="min-h-[34px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-white/10 text-slate-100 hover:bg-sky-400 hover:text-slate-950 transition-colors"
                          >
                            {PREVIEW_TEST_REPLIES.lieProne.label}
                          </button>
                          <button
                            type="button"
                            onClick={() => triggerPreviewAction('lieHalfRecline')}
                            className="min-h-[34px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-white/10 text-slate-100 hover:bg-sky-400 hover:text-slate-950 transition-colors"
                          >
                            半倚（{halfReclineArm === 'left' ? '左' : '右'}手撑）
                          </button>
                          <button
                            type="button"
                            onClick={handleModifyLieLimbPoints}
                            className="min-h-[34px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-sky-500/20 border border-sky-400/35 text-sky-100 hover:bg-sky-400 hover:text-slate-950 transition-colors col-span-2"
                          >
                            改手/膝点位（{limbVariantIdx === 0 ? '曲膝抬手' : '伸展放低'}）
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5 pb-1.5 border-b border-white/8">
                        <div className="flex items-center justify-between px-0.5">
                          <span className="text-[11px] font-medium text-amber-300/95">
                            双人亲密 · 成人摆位
                          </span>
                          <span className="text-[10px] text-slate-400 truncate max-w-[150px]">
                            {PLAYER_TEST_PRESETS[playerPresetIdx].label}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={handleToggleIntimateMode}
                            className={`min-h-[36px] px-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors col-span-2 ${
                              playerRefState.intimateModeActive
                                ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                                : 'bg-white/10 border border-amber-400/35 text-amber-200 hover:bg-amber-400/25'
                            }`}
                          >
                            {playerRefState.intimateModeActive
                              ? '退出亲密（立即清空待执行）'
                              : '进入双人亲密（显示玩家轮廓）'}
                          </button>

                          {/* Contextual Role Toggle tailored per posture (zero body-type hardcoding) */}
                          <button
                            type="button"
                            onClick={() => handleSelectIntimateRole('primary')}
                            className={`min-h-[32px] px-2 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                              intimateRoleChoice === 'primary'
                                ? 'bg-amber-400 text-slate-950 font-semibold'
                                : 'bg-white/8 text-slate-300 hover:bg-white/14'
                            }`}
                          >
                            {activeIntimatePreset === 'doggy' || activeIntimatePreset === 'spooning'
                              ? 'TA在前'
                              : 'TA在上'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSelectIntimateRole('secondary')}
                            className={`min-h-[32px] px-2 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                              intimateRoleChoice === 'secondary'
                                ? 'bg-amber-400 text-slate-950 font-semibold'
                                : 'bg-white/8 text-slate-300 hover:bg-white/14'
                            }`}
                          >
                            {activeIntimatePreset === 'doggy' || activeIntimatePreset === 'spooning'
                              ? 'TA在后'
                              : 'TA在下'}
                          </button>

                          {/* Key Acceptance Transitions */}
                          <button
                            type="button"
                            onClick={() =>
                              dispatchIntimateSequencePair(
                                'cowgirl',
                                'reverse_cowgirl',
                                '我先面对着你坐稳，再退开整身转向背对你。',
                                'TA 先面对面骑乘，再退开整身换向为反向骑乘'
                              )
                            }
                            className="min-h-[34px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-amber-400/20 border border-amber-300/40 text-amber-100 hover:bg-amber-400 hover:text-slate-950 transition-colors col-span-2"
                          >
                            {PREVIEW_TEST_REPLIES.seqCowgirlToReverse.label}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              dispatchIntimateSequencePair(
                                'doggy',
                                'spooning',
                                '先摆好跪姿后位，再错开身位放平进入同向侧卧。',
                                'TA 从跪姿后位顺滑过渡到侧卧同向位'
                              )
                            }
                            className="min-h-[34px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-amber-400/20 border border-amber-300/40 text-amber-100 hover:bg-amber-400 hover:text-slate-950 transition-colors col-span-2"
                          >
                            {PREVIEW_TEST_REPLIES.seqDoggyToSpooning.label}
                          </button>

                          {/* 5 Distinct Sexual Postures */}
                          <button
                            type="button"
                            onClick={() => dispatchIntimatePresetAction('missionary')}
                            className={`min-h-[34px] px-2 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                              activeIntimatePreset === 'missionary'
                                ? 'bg-amber-500/35 border border-amber-300/50 text-amber-100'
                                : 'bg-white/10 text-slate-100 hover:bg-amber-400 hover:text-slate-950'
                            }`}
                          >
                            面对面上下位
                          </button>
                          <button
                            type="button"
                            onClick={() => dispatchIntimatePresetAction('cowgirl')}
                            className={`min-h-[34px] px-2 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                              activeIntimatePreset === 'cowgirl'
                                ? 'bg-amber-500/35 border border-amber-300/50 text-amber-100'
                                : 'bg-white/10 text-slate-100 hover:bg-amber-400 hover:text-slate-950'
                            }`}
                          >
                            面对面骑乘
                          </button>
                          <button
                            type="button"
                            onClick={() => dispatchIntimatePresetAction('reverse_cowgirl')}
                            className={`min-h-[34px] px-2 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                              activeIntimatePreset === 'reverse_cowgirl'
                                ? 'bg-amber-500/35 border border-amber-300/50 text-amber-100'
                                : 'bg-white/10 text-slate-100 hover:bg-amber-400 hover:text-slate-950'
                            }`}
                          >
                            反向骑乘
                          </button>
                          <button
                            type="button"
                            onClick={() => dispatchIntimatePresetAction('doggy')}
                            className={`min-h-[34px] px-2 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                              activeIntimatePreset === 'doggy'
                                ? 'bg-amber-500/35 border border-amber-300/50 text-amber-100'
                                : 'bg-white/10 text-slate-100 hover:bg-amber-400 hover:text-slate-950'
                            }`}
                          >
                            跪姿后位
                          </button>
                          <button
                            type="button"
                            onClick={() => dispatchIntimatePresetAction('spooning')}
                            className={`min-h-[34px] px-2 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                              activeIntimatePreset === 'spooning'
                                ? 'bg-amber-500/35 border border-amber-300/50 text-amber-100'
                                : 'bg-white/10 text-slate-100 hover:bg-amber-400 hover:text-slate-950'
                            }`}
                          >
                            侧卧同向(勺式)
                          </button>
                          <button
                            type="button"
                            onClick={() => dispatchIntimatePresetAction('face_to_face')}
                            className={`min-h-[34px] px-2 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                              activeIntimatePreset === 'face_to_face'
                                ? 'bg-amber-500/35 border border-amber-300/50 text-amber-100'
                                : 'bg-white/10 text-slate-100 hover:bg-amber-400 hover:text-slate-950'
                            }`}
                          >
                            面对面侧躺
                          </button>

                          {/* Lean, Distance & Player Spatial Reference Controls */}
                          <button
                            type="button"
                            onClick={handleToggleIntimateLean}
                            className="min-h-[32px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-white/8 text-slate-200 hover:bg-amber-400 hover:text-slate-950 transition-colors"
                          >
                            倾角：{intimateLeanMode === 'upright' ? '直身' : '前倾'}
                          </button>
                          <button
                            type="button"
                            onClick={handleToggleIntimateDistance}
                            className="min-h-[32px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-white/8 text-slate-200 hover:bg-amber-400 hover:text-slate-950 transition-colors"
                          >
                            间距：{intimateDistanceMode === 'compact' ? '贴近' : '舒展'}
                          </button>
                          <button
                            type="button"
                            onClick={handleCyclePlayerPreset}
                            className="min-h-[34px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-amber-500/15 border border-amber-400/30 text-amber-200 hover:bg-amber-400 hover:text-slate-950 transition-colors"
                          >
                            移玩家位置/高度
                          </button>
                          <button
                            type="button"
                            onClick={handleRotatePlayerYaw}
                            className="min-h-[34px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-amber-500/15 border border-amber-400/30 text-amber-200 hover:bg-amber-400 hover:text-slate-950 transition-colors"
                          >
                            转玩家朝向（{Math.round(THREE.MathUtils.radToDeg(playerRefState.facingYawRad))}°）
                          </button>
                          <button
                            type="button"
                            onClick={handleToggleStandingFrontPlayer}
                            className="min-h-[34px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-amber-500/15 border border-amber-400/30 text-amber-100 hover:bg-amber-400 hover:text-slate-950 transition-colors col-span-2"
                          >
                            {playerRefState.posture === 'standing'
                              ? '玩家回床中（床面参照）'
                              : '玩家站到 TA 身前（方便站姿拖手测试）'}
                          </button>

                          {playerRefState.intimateModeActive && (
                            <div className="col-span-2 mt-1 p-2 rounded-xl bg-white/5 border border-amber-400/20 space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-medium text-amber-200/90">
                                  玩家点位命名（拖手时亮出圆点）
                                </span>
                                {selectedPlayerPointId && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedPlayerPointId(null);
                                      selectedPlayerPointIdRef.current = null;
                                    }}
                                    className="text-[10px] text-slate-300 hover:text-white px-1.5 py-0.5 rounded bg-white/8"
                                  >
                                    取消选中
                                  </button>
                                )}
                              </div>

                              <div className="grid grid-cols-4 gap-1">
                                {PLAYER_CONTACT_POINTS.map((pt) => {
                                  const selected = selectedPlayerPointId === pt.id;
                                  const displayLabel = resolvePlayerPointDisplayLabel(
                                    pt.id,
                                    playerPointCustomNames
                                  );
                                  const isRenamed = Boolean(playerPointCustomNames[pt.id]?.trim());
                                  return (
                                    <button
                                      key={pt.id}
                                      type="button"
                                      onClick={() => handleSelectPlayerPoint(pt.id)}
                                      className={`min-h-[30px] px-1 rounded-lg text-[11px] font-medium truncate transition-colors ${
                                        selected
                                          ? 'bg-sky-400 text-slate-950 font-semibold'
                                          : isRenamed
                                            ? 'bg-amber-400/25 border border-amber-300/40 text-amber-100'
                                            : 'bg-white/8 text-slate-200 hover:bg-white/14'
                                      }`}
                                      title={`${pt.defaultLabel}（显示名：${displayLabel}）`}
                                    >
                                      {displayLabel}
                                    </button>
                                  );
                                })}
                              </div>

                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={
                                    selectedPlayerPointId
                                      ? playerPointCustomNames[selectedPlayerPointId] ?? ''
                                      : playerUnboundNote
                                  }
                                  onChange={(e) => {
                                    if (selectedPlayerPointId) {
                                      handleChangePlayerPointCustomName(
                                        selectedPlayerPointId,
                                        e.target.value
                                      );
                                    } else {
                                      setPlayerUnboundNote(e.target.value.slice(0, 32));
                                    }
                                  }}
                                  maxLength={selectedPlayerPointId ? 16 : 32}
                                  placeholder={
                                    selectedPlayerPointId
                                      ? `给「${PLAYER_CONTACT_POINT_MAP[selectedPlayerPointId].defaultLabel}」改名（清空恢复默认）`
                                      : '未选点位：输入只当备注，不绑定部位'
                                  }
                                  className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-white/8 border border-white/15 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-400/60"
                                />
                                {selectedPlayerPointId &&
                                  Boolean(playerPointCustomNames[selectedPlayerPointId]?.trim()) && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleChangePlayerPointCustomName(
                                          selectedPlayerPointId,
                                          ''
                                        )
                                      }
                                      className="h-8 px-2 rounded-lg bg-white/8 text-[11px] text-slate-300 hover:text-white whitespace-nowrap"
                                    >
                                      恢复默认
                                    </button>
                                  )}
                              </div>

                              {!selectedPlayerPointId && playerUnboundNote.trim() && (
                                <div className="text-[11px] text-slate-400 truncate">
                                  备注（未绑定点位）：{playerUnboundNote.trim()}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5">
                        {(['low', 'standard', 'high'] as const).map((presetKey) => {
                          const spec = STOOL_PRESETS[presetKey];
                          const selected = stoolPresetId === presetKey;
                          return (
                            <button
                              key={presetKey}
                              type="button"
                              onClick={() => handleSelectStoolHeight(presetKey)}
                              className={`min-h-[32px] px-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                                selected
                                  ? 'bg-sky-400 text-slate-950 font-semibold'
                                  : 'bg-white/6 text-slate-300 hover:bg-white/12'
                              }`}
                            >
                              {spec.label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => triggerPreviewAction('seqStepRightReach')}
                          className="min-h-[36px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-sky-400/25 border border-sky-300/45 text-sky-100 hover:bg-sky-400 hover:text-slate-950 transition-colors"
                        >
                          {PREVIEW_TEST_REPLIES.seqStepRightReach.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerPreviewAction('seqSitReachStand')}
                          className="min-h-[36px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-sky-400/25 border border-sky-300/45 text-sky-100 hover:bg-sky-400 hover:text-slate-950 transition-colors"
                        >
                          {PREVIEW_TEST_REPLIES.seqSitReachStand.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerPreviewAction('textOnlyChat')}
                          className="min-h-[36px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-white/10 text-slate-100 hover:bg-sky-400 hover:text-slate-950 transition-colors"
                        >
                          {PREVIEW_TEST_REPLIES.textOnlyChat.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerPreviewAction('invalidActionReply')}
                          className="min-h-[36px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-white/10 text-slate-100 hover:bg-sky-400 hover:text-slate-950 transition-colors"
                        >
                          {PREVIEW_TEST_REPLIES.invalidActionReply.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerPreviewAction('delayedStepReachSeq')}
                          className={`min-h-[36px] px-2 rounded-xl text-xs font-medium whitespace-nowrap transition-colors col-span-2 ${
                            delayedTimerActive
                              ? 'bg-sky-400/25 text-sky-200 border border-sky-400/40'
                              : 'bg-sky-500/15 border border-sky-400/30 text-sky-200 hover:bg-sky-400 hover:text-slate-950'
                          }`}
                        >
                          {delayedTimerActive
                            ? '待执行（快按住TA的手）'
                            : PREVIEW_TEST_REPLIES.delayedStepReachSeq.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerPreviewAction('stepLeftHalf')}
                          className="min-h-[36px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-sky-500/20 border border-sky-400/30 text-sky-200 hover:bg-sky-400 hover:text-slate-950 transition-colors"
                        >
                          {PREVIEW_TEST_REPLIES.stepLeftHalf.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerPreviewAction('stepRightHalf')}
                          className="min-h-[36px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-sky-500/20 border border-sky-400/30 text-sky-200 hover:bg-sky-400 hover:text-slate-950 transition-colors"
                        >
                          {PREVIEW_TEST_REPLIES.stepRightHalf.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerPreviewAction('stepRightSmall')}
                          className="min-h-[36px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-white/10 text-slate-100 hover:bg-sky-400 hover:text-slate-950 transition-colors"
                        >
                          {PREVIEW_TEST_REPLIES.stepRightSmall.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerPreviewAction('stepRightWide')}
                          className="min-h-[36px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-white/10 text-slate-100 hover:bg-sky-400 hover:text-slate-950 transition-colors"
                        >
                          {PREVIEW_TEST_REPLIES.stepRightWide.label}
                        </button>
                        <button
                          type="button"
                          onClick={handleSitOnStool}
                          className="min-h-[36px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-sky-500/20 border border-sky-400/30 text-sky-200 hover:bg-sky-400 hover:text-slate-950 transition-colors"
                        >
                          坐下
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerPreviewAction('seatedLookReach')}
                          className="min-h-[36px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-sky-500/20 border border-sky-400/30 text-sky-200 hover:bg-sky-400 hover:text-slate-950 transition-colors"
                        >
                          {PREVIEW_TEST_REPLIES.seatedLookReach.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerPreviewAction('standUp')}
                          className="min-h-[36px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-white/10 text-slate-100 hover:bg-sky-400 hover:text-slate-950 transition-colors"
                        >
                          {PREVIEW_TEST_REPLIES.standUp.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerPreviewAction('resetStandingPose')}
                          className="min-h-[36px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-white/8 text-slate-200 hover:bg-sky-400 hover:text-slate-950 transition-colors"
                        >
                          {PREVIEW_TEST_REPLIES.resetStandingPose.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerPreviewAction('delayedPoseTurn')}
                          className={`min-h-[36px] px-2 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                            delayedTimerActive
                              ? 'bg-sky-400/25 text-sky-200 border border-sky-400/40'
                              : 'bg-white/6 text-slate-300 hover:bg-white/15'
                          }`}
                        >
                          {delayedTimerActive
                            ? '待执行（快按住手）'
                            : PREVIEW_TEST_REPLIES.delayedPoseTurn.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerPreviewAction('poseTurnRightReach')}
                          className="min-h-[36px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-white/8 text-slate-200 hover:bg-sky-400 hover:text-slate-950 transition-colors"
                        >
                          {PREVIEW_TEST_REPLIES.poseTurnRightReach.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerPreviewAction('poseTurnLeftReach')}
                          className="min-h-[36px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-white/8 text-slate-200 hover:bg-sky-400 hover:text-slate-950 transition-colors"
                        >
                          {PREVIEW_TEST_REPLIES.poseTurnLeftReach.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerPreviewAction('reachNewTarget')}
                          className="min-h-[36px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-white/5 text-slate-300 hover:bg-sky-400 hover:text-slate-950 transition-colors"
                        >
                          {PREVIEW_TEST_REPLIES.reachNewTarget.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerPreviewAction('reachRight')}
                          className="min-h-[36px] px-2 rounded-xl text-xs font-medium whitespace-nowrap bg-white/5 text-slate-300 hover:bg-sky-400 hover:text-slate-950 transition-colors col-span-2"
                        >
                          {PREVIEW_TEST_REPLIES.reachRight.label}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }
);

DotTouchPanel.displayName = 'DotTouchPanel';
