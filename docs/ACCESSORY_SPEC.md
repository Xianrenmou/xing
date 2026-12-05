# 3D 点阵触碰 · 配件与素体制作说明

本文档定义「3D 点阵触碰」原型的标准双素体（`male` 男素体 / `female` 女素体）坐标系、骨架命名、挂点规范、GLB 导出要求及配件替换接入方式，便于将本组件直接带回「闲人机」主项目或由美术/程序扩展新配件。

---

## 1. 格式、单位与坐标系

| 项目 | 规范值 | 说明 |
| :--- | :--- | :--- |
| 文件格式 | **glTF 2.0 二进制 (`.glb`)** | 不依赖外部贴图文件；网格法线须指向外侧。 |
| 长度单位 | **米 (`1 unit = 1.0 m`)** | 导出前务必应用全部变换 (`Apply Scale = 1, 1, 1`)。 |
| 朝向与轴向 | **`+Y` 向上，`+Z` 朝前** | 角色正面面向 `+Z`（屏幕观察者方向）；`+X` 为角色左侧。 |
| 原点定位 | **双脚地面中心 `(0, 0, 0)`** | 双模板统一总高 **`1.68 m`**，双脚鞋底齐平于 `y = 0.00`。 |
| 材质与点阵 | **渲染层统一生成** | GLB 内仅需基础网格几何体（可选附带任意占位 `MeshStandardMaterial`）；加载后由 `applyDotMatrixRenderLayer()` 自动采样均匀表面点阵并注入光波着色器。 |

---

## 2. 标准骨架命名与挂点坐标（男 / 女双模板）

所有节点名称严格区分大小写，两套模板共用统一根节点、颈头中心与发型挂点，并在肩胸腰臀处区分体型坐标：

### 男素体 (`base_body_male.glb`) — 宽肩、窄腰、自然薄肌
```text
Root                    (0.000, 0.000,  0.000)  地面中心原点
└─ Hips                 (0.000, 0.880,  0.002)  骨盆中心
   ├─ Spine             (0.000, 1.045, -0.001)  腰部
   │  └─ Chest          (0.000, 1.215,  0.004)  胸腔中心
   │     ├─ Socket_Top  (0.000, 1.215,  0.004)  ★ 上衣配件挂点（相对 Chest 归零）
   │     ├─ Neck        (0.000, 1.355,  0.004)  颈根
   │     │  └─ Head     (0.000, 1.442,  0.006)  头部基准
   │     │     └─ Socket_Hair (0.000, 1.548, 0.008) ★ 发型配件挂点（两模板共用）
   │     ├─ Shoulder_L / Shoulder_R   (±0.172, 1.298, 0.002)  颈→锁骨→肩头→上臂转折
   │     │  └─ UpperArm_L / UpperArm_R                        上臂（自然微离体侧，留腋下空隙）
   │     │     └─ Forearm_L / Forearm_R (±0.214, 1.042, 0.010) 前臂/肘
   │     │        └─ Hand_L / Hand_R    (±0.234, 0.840, 0.036) 手腕与手掌（中心 ±0.236, 0.768, 0.043）
   ├─ Thigh_L / Thigh_R (±0.072, 0.855, 0.001)  髋/大腿
   │  └─ Calf_L / Calf_R (±0.080, 0.450, 0.010) 小腿/膝
   │     └─ Foot_L / Foot_R (±0.084, 0.065, -0.008) 足部（底面 y=0）
```

### 女素体 (`base_body_female.glb`) — 清楚的胸腰臀曲线与自然肩头
```text
Root                    (0.000, 0.000,  0.000)  地面中心原点
└─ Hips                 (0.000, 0.875,  0.000)  骨盆中心
   ├─ Spine             (0.000, 1.045, -0.001)  腰部
   │  └─ Chest          (0.000, 1.210,  0.004)  胸腔中心
   │     ├─ Socket_Top  (0.000, 1.210,  0.004)  ★ 上衣配件挂点（相对 Chest 归零）
   │     ├─ Neck        (0.000, 1.352,  0.004)  颈根
   │     │  └─ Head     (0.000, 1.442,  0.006)  头部基准
   │     │     └─ Socket_Hair (0.000, 1.548, 0.008) ★ 发型配件挂点（两模板共用）
   │     ├─ Shoulder_L / Shoulder_R   (±0.148, 1.294, 0.002)  自然清晰肩头（非过度溜肩）
   │     │  └─ UpperArm_L / UpperArm_R                        上臂（自然微离体侧，留腋下空隙）
   │     │     └─ Forearm_L / Forearm_R (±0.194, 1.042, 0.010) 前臂/肘
   │     │        └─ Hand_L / Hand_R    (±0.218, 0.840, 0.036) 手腕与手掌（中心 ±0.220, 0.768, 0.043）
   ├─ Thigh_L / Thigh_R (±0.078, 0.855, 0.001)  髋/大腿
   │  └─ Calf_L / Calf_R (±0.084, 0.450, 0.010) 小腿/膝
   │     └─ Foot_L / Foot_R (±0.088, 0.065, -0.008) 足部（底面 y=0）
```

### 配件局部原点规则
- **发型配件 (`slot: 'hair'`)**：两模板通用，挂载于 `Socket_Hair`，局部原点 `(0, 0, 0)` 对应世界坐标 `(0, 1.548, 0.008)`（颅骨几何中心）。建议包络半径略大于素体头颅（约 `+0.008 m ~ +0.015 m` 间隙），并留出 `+Z` 面部区域。
- **上衣配件 (`slot: 'top'`)**：按体型分别导出 `{id}_male.glb` 与 `{id}_female.glb`，挂载于 `Socket_Top`，局部原点 `(0, 0, 0)` 对应各自胸腔中心。袖筒分别沿各自 `Shoulder -> Elbow` 轴线建模并止于手腕上方，保证手部可清晰触碰；两款上衣对男/女模板均开放自由切换。

---

## 3. 触碰分区判定规则

所有部位均基于「可见表面命中点 + 表面法线 + 相机朝向」并结合当前模板的 `BODY_TEMPLATES[bodyType].touchBounds` 进行判定（不穿透模型，也不会在模型身上直接贴标签）：
- **脸与头**：头顶 (`crown`)、额头 (`forehead`)、左／右脸颊 (`cheek_l/r`)、嘴 (`mouth`，面部下半独立小区域且不与脸颊互相吸附)、下巴 (`chin`)、后脑 (`head_back`)、后颈 (`nape`)。
- **身体与四肢**：左／右肩 (`shoulder_l/r`)、胸口 (`chest`)、小腹 (`abdomen`)、左／右腰侧 (`waist_l/r`)、背部 (`back`)、臀部 (`buttocks`，仅背面或侧面可见面命中)、胯间 (`intimate`，独立位置区不混入小腹/大腿)、左／右大腿 (`thigh_l/r`)、左／右小腿 (`calf_l/r`)。
- **手部与手臂**：左／右手心 (`palm_l/r`，朝内/内前侧)、左／右手背 (`hand_back_l/r`，朝外/后侧)、左／右手腕 (`wrist_l/r`) 及上臂/前臂。

> 细小部位（如嘴、脸颊、手心等）自动采用更紧凑的局部光波扩散半径；切换男/女素体时，`cheek`、`mouth`、`shoulder` 与 `hand` 触摸区边界会同步对齐对应体型。

---

## 4. 配件替换方法

1. 将导出好的 `.glb` 放入 `public/models/`（发型如 `hair_ponytail.glb`，上衣按 `top_coat_male.glb` 与 `top_coat_female.glb` 成对提供）。
2. 在 `src/three/spec/rigSpec.ts` 的 `HAIR_ACCESSORIES` 或 `TOP_ACCESSORIES` 中新增一项配置。
3. 切换配件或素体模板时，`DotTouchPanel` 自动释放旧几何体与材质并卸载节点，通过 `GLTFLoader` 加载对应 `.glb` 后调用 `applyDotMatrixRenderLayer()` 沿用同款点阵与光波效果。

---

## 5. 程序生成源码与批量导出

本原型随附完整的程序化建模与 GLB 导出源码（共生成 8 项 `.glb` 资产）：
- 骨架、双模板坐标与触碰边界：`src/three/spec/rigSpec.ts`
- 男 / 女双模板连续素体 SDF 建模：`src/three/models/sdfHumanoid.ts`
- 素体骨架封装、两款发型与适配男/女体型的两件上衣程序化建模：`src/three/models/proceduralAssets.ts`
- 点阵渲染层与光波着色器：`src/three/materials/dotMatrixMaterial.ts`
- GLB 加载与导出管线：`src/three/models/glbPipeline.ts`
- 离线生成脚本：`npx tsx scripts/generate-glb-assets.ts`（输出 8 项 `public/models/*.glb`）

---

## 6. 带回「闲人机」项目接入方式

独立组件位于 `src/components/DotTouchPanel.tsx`，模型与材质全部收敛在 `src/three/` 目录：

```tsx
<DotTouchPanel
  character={{
    id: 'companion_01',
    name: '星尘',
    roleLabel: '拖动旋转 · 双指缩放 · 轻触身体部位',
    initialBodyType: 'female',
    initialHairId: 'hair_bob',
    initialTopId: 'top_tee',
  }}
  onBack={() => navigateBackToCompanion()}
  onBodyTypeChange={(bodyType) => saveBodyTypePreference(bodyType)}
  onBodyTap={(event) => handleTouchReaction(event.zone, event.localPoint, event.bodyType)}
  onAccessoryChange={(slot, id) => saveOutfitPreference(slot, id)}
/>
```
组件卸载或触发 `onBack` 时会自动停止 `requestAnimationFrame`、销毁 `OrbitControls` 与全部 GPU 缓冲，不残留渲染开销。

---

## 7. 上半身联动姿势、坐标规则与「闲人机」接入

### 7.1 角色自身坐标系（不受镜头旋转影响）
所有 AI 动作指令均以角色自身为基准，绕模型转相机视角不会改变角色的左右或前后：
- **`torsoLookAt` / `headLookAt`**（朝向方向向量，非零即可，内部换算为 yaw/pitch）：
  - `+X` = 角色自身**右侧**（对应 Three.js Root `-X`）
  - `+Y` = **上方**（对应 Three.js Root `+Y`）
  - `+Z` = 角色自身**前方**（对应 Three.js Root `+Z`）
- **`leftHand` / `rightHand`（或 `reach.target`）**（肩部相对归一化点位）：
  - 原点 = **当前上身转动后**对应侧的**实时肩关节位置**（先定好 `Spine`/`Chest` 朝向，再由实时肩关节解算肘与手腕，不使用站姿旧肩点位）
  - `+X` = 角色自身**右侧**、`+Y` = **上方**、`+Z` = 角色自身**前方**
  - 单位 = 按该侧上臂 + 前臂总长度归一化；超范围点位与贴近身体的点位会自动限位并防穿模

### 7.2 动作指令 JSON 格式（向后兼容第一步 `reach` / `relax`）
支持直接嵌套在回复文本中的 `<action>{...}</action>`、` ```json {...}``` ` 或独立/末尾 JSON（解析器 `src/three/actions/characterActionParser.ts` 会自动剥离，不显示为聊天 JSON 气泡；无效 JSON 直接忽略，文字照常发送）：
- **联动半身姿势（推荐）**：
  ```json
  {
    "type": "pose",
    "torsoLookAt": { "x": 0.48, "y": 0.0, "z": 0.85 },
    "headLookAt":  { "x": 0.64, "y": 0.06, "z": 0.76 },
    "rightHand":   { "x": 0.14, "y": -0.18, "z": 0.62 }
  }
  ```
  - 上述字段均可选；传入 `null` 表示把该部分回正到站姿中立位（例如 `"leftHand": null` 收回左手，全部 `null` 回正站姿）。
- **单部位指令**：
  - `{"type":"reach","hand":"right","target":{"x":0.15,"y":-0.25,"z":0.55}}`
  - `{"type":"relax","hand":"right"}`
  - `{"type":"torso","lookAt":{"x":0.45,"y":0,"z":0.88}}`（或 `lookAt: null`）
  - `{"type":"head","lookAt":{"x":0.6,"y":0.08,"z":0.75}}`（或 `lookAt: null`）

### 7.3 骨骼对应、转角限幅与缺骨说明
- **各模型骨骼槽位对应（`src/three/models/modelRegistry.ts` + `src/three/kinematics/armRigAndIK.ts`）**：
  - `stardust_male_v1`（`base_body_male.glb`）与 `stardust_female_v1`（`base_body_female.glb`）目前均采用 `skinningStrategy: 'placeholder_sdf_bind'`：读取 GLB 内 `Root` / `Hips` / `Spine` / `Chest` / `Neck` / `Head` / `Shoulder_{L,R}` / `UpperArm_{L,R}` / `Forearm_{L,R}` / `Hand_{L,R}` 与 `Socket_Top` / `Socket_Hair` 构建完整骨架层级，并同步绑定裸体素体、上衣与发型点阵。
  - **脚与下肢**：`Hips` 及大腿/小腿/双脚绑定至固定 `Root`（槽位 0），转身/抬头/伸手时双脚始终留在地面原点不动。
  - **肩颈转角限幅**：上身左右转向 `±40°`、前后俯仰 `[-12°, +18°]`（按 `42% Spine / 58% Chest` 分配）；颈头相对胸腔左右 `±48°`（叠加胸腔总偏航上限 `±74°`）、俯仰 `[-28°, +26°]`（按 `42% Neck / 58% Head` 分配）。
  - **缺骨提示**：若后续接入的 GLB 缺少 `Spine` / `Chest` / `Neck` / `Head` 中任意骨骼，`ArmRigAdapter.upperBodyCapability.missingReason` 会明确列出所缺骨骼名并在顶部提示，不会靠旋转整个人或移动局部粒子假装转身。

### 7.4 「闲人机」聊天回调接入点
在主项目通过 `ref` 拿到 `DotTouchPanelHandle`（见 `src/components/DotTouchPanel.tsx` 与 `src/App.tsx` 中的 `[闲人机接入点]` 注释）：
```tsx
const dotRef = useRef<DotTouchPanelHandle | null>(null);

// 收到 AI 回复（原文字符串或 { text, action }）时调用：
const { visibleText } = dotRef.current?.handleAssistantReply(rawAssistantReply) ?? { visibleText: rawAssistantReply };
```
- **手动牵手冲突仲裁**：当用户正按住某只手拖动时，若收到涉及该手或整体 `torso`/`pose` 的指令，整条指令会暂存（仅保留最新有效一条），不抢手也不让上身转动强行把拖住的手带走；松手瞬间自动从当前实际位置平滑接上执行，且松手不会误触发「点击动作」。

---

## 8. 下半身坐下 / 起身联动与测试凳规范（第三步）

### 8.1 双模板下半身骨骼检查结果
两套现有 GLB 模型均已内置完整的骨盆与双腿节点层级（无缺骨，两套均可运行）：
- **`base_body_male.glb`**（`stardust_male_v1`）：`Root` → `Hips` `(0, 0.880, 0.002)` → `Thigh_{L,R}` `(±0.072, 0.855, 0.001)` → `Calf_{L,R}` `(±0.080, 0.450, 0.010)` → `Foot_{L,R}` `(±0.084, 0.065, -0.008)`
- **`base_body_female.glb`**（`stardust_female_v1`）：`Root` → `Hips` `(0, 0.875, 0.000)` → `Thigh_{L,R}` `(±0.078, 0.855, 0.001)` → `Calf_{L,R}` `(±0.084, 0.450, 0.010)` → `Foot_{L,R}` `(±0.088, 0.065, -0.008)`
- **缺骨兜底**：若后续导入的 GLB 缺少 `Hips`、`Thigh_{L,R}`、`Calf_{L,R}` 或 `Foot_{L,R}` 任意节点，`ArmRigAdapter.lowerBodyCapability.missingReason` 会明确列出所缺骨骼名，拒绝下半身动作并保持原姿势，不会靠整个人升降或移动点云假装弯腿。

### 8.2 测试凳占位与高度档位（`src/three/models/stoolProp.ts`）
- 基准坐标系：**角色起始地面中心 `(0, 0, 0)`**（不随相机旋转或骨盆移动漂移）。
- 测试凳采用简洁几何占位（半透明椭圆座面盘 + 顶缘高程线框环 + 细立柱 + 地面圆环），中心固定在角色正后方 `z = -0.255 m`、地面 `y = 0`，禁用射线检测（`raycast = () => {}`）以免遮挡身体点击。
- 三档安全测试座高：`矮凳 39cm`（`seatTopY = 0.39`）、`标准 46cm`（`seatTopY = 0.46`）、`高凳 54cm`（`seatTopY = 0.54`）。切换凳高后，程序按 `pelvisY = seatTopY + hipsSeatOffsetY`（男 `0.082 m` / 女 `0.084 m`）与各模板腿长重算坐姿，直接改变屈膝角度。

### 8.3 下半身动作协议与物理重心规则
在已有 `type: "pose"` 中新增可选字段（全部以角色起始位置为原点，`+X` 角色右、`+Y` 向上、`+Z` 朝前，单位米；传入 `null` 表示回到站立基准）：
```json
{
  "type": "pose",
  "pelvisTarget": { "x": 0, "y": 0.542, "z": -0.243 },
  "leftFoot": { "x": -0.084, "y": 0, "z": -0.008 },
  "rightFoot": { "x": 0.084, "y": 0, "z": -0.008 },
  "torsoLookAt": { "x": 0.42, "y": 0.02, "z": 0.88 },
  "headLookAt": { "x": 0.60, "y": 0.08, "z": 0.78 },
  "rightHand": { "x": 0.14, "y": -0.12, "z": 0.60 }
}
```
- **不可达与防穿模校验**：`evaluateLowerBodyPose()` 校检骨盆安全高度/水平位移以及左右髋关节到脚踝目标是否处于该模型 `minKneeFlexRatio ~ maxLegExtensionRatio` 屈伸范围内；无效或超出腿长范围的目标直接拒绝并保持当前姿势。
- **重量感与接地约束**：双腿采用前向 `+Z` 极向量两骨 IK，脚掌始终齐平于 `y = 0`（无滑脚、无膝盖反折）；坐下时臀部先向后靠稳再下沉并伴随自然前倾重心过渡，坐稳后骨盆贴合座面不抬离，`Spine`/`Chest`/实时肩部按当前坐姿重算。
- **牵手冲突**：牵住任意一只手时若收到坐下/起身/换凳高指令，沿用既有规则暂存最新有效一条，松手瞬间从当前实际坐/站位置连续衔接，不先弹回站姿，也不会误触发「点击动作」。

---

## 9. 单步迈步与 1~3 步动作串协议（第四步、第五步）

### 9.1 站立单侧迈步格式（`type: "step"`）
仅在**站立状态**可执行；动作开始瞬间以角色当前站立中心 `(stanceCenterX, 0, stanceCenterZ)` 为参考原点（不随镜头转动或后续骨盆移动漂移）：
```json
{
  "type": "step",
  "foot": "right",
  "target": { "x": 0.24, "z": 0 }
}
```
- **字段说明**：
  - `foot`：`"left"` 或 `"right"`。
  - `target`：相对**动作开始时角色站位中心**的落脚目标，单位米；`+X` 为角色右侧、`-X` 为角色左侧、`+Z` 为角色正前方。
- **物理与安全约束（`evaluateStepPose` + `HandActionCoordinator.step`）**：
  - 三段式重心转移：先向支撑脚微移重心并微屈膝 → 支撑脚锁定在地面不打滑，迈出脚抬离地面划弧落至新脚位（`y = 0`）→ 双脚落稳后骨盆自然跟至两脚居中平衡站位。
  - 目标步幅过远时自动裁剪至当前模型可达步幅并提示；仍在坐姿或无效目标直接拒绝执行，不自动站起来也不瞬移。
  - 迈步完成后，坐下/伸手/转头/牵手及点阵触摸区均从新位置实时计算。

### 9.2 单条回复携带 1~3 步动作列表（第五步）
在完整保留既有单条格式（`<action>{...}</action>`、代码块 JSON、独立 `{...}`、句尾 `{...}`、`{ text, action }`）的同时，支持携带最多 **3 个**动作的列表（超出 3 个自动截断至前 3 个，`MAX_ACTION_SEQUENCE_LENGTH = 3`）：

- **推荐随回复同返格式（`<action>...</action>` 内包 `actions` 列表，或直接传对象 `{ text, actions }`）**：
```text
我过来一点。
<action>{"actions":[{"type":"step","foot":"right","target":{"x":0.24,"z":0}},{"type":"reach","hand":"right","target":{"x":0.16,"y":-0.18,"z":0.58}}]}</action>
```
- 同样兼容裸数组 `[{"type":"step",...},{"type":"reach",...}]` 及 `{"type":"sequence","actions":[...]}` / `{"type":"sequence","steps":[...]}`；每项沿用既有动作类型（`step` / `pose` / `reach` / `relax` / `torso` / `head`）与同一套坐标系，**不需要 AI 另写等待指令**。
- **纯文字回复**：AI 只返回文字时正常显示 `visibleText`，不额外触发模型补调。

### 9.3 顺次执行、实时验算与异常停机规则
1. **等前一步落稳再接下一步**：前一步动画完全结束并完成短暂稳定停顿（`step` 后 `0.08s`、其余姿态后 `0.22s`）后，才启动下一步；例如 `迈半步 → 伸手` 会在脚落地站稳后才以**新肩位**算伸手，不会回弹到初始原点。
2. **每步开始时现算现验**：所有点位和前提（如是否仍坐着、步幅/坐姿/下肢范围是否可达）在**该步即将开始时**按角色当下实时姿态验证，不在收到回复时提前算死整串。
3. **出错只停该步及后续**：若动作列表某项格式无效、目标不可达或坐姿下要求 `step`，立即停止该步并丢弃后续未执行步骤，保留当前已稳定姿势，`visibleText` 照常显示（不会偷偷站起、瞬移或硬播后续步骤）。

### 9.4 牵手冲突与新指令替换（`HandActionCoordinator`）
- **不抢被牵住的手**：执行到某一步时，若该步会拉动正被用户拖住的手或移动身体（`step` / `torso` / 含下肢或被牵手的 `pose`），则停在该步等待用户松手，松手后直接从当前实际位置继续；若该步与被牵住的手无关（如 `head` 或仅动另一只空闲手的 `reach`），则照常执行不抢手。
- **新回复替换旧队列**：等待松手或迈步过程中若收到更新的有效回复，新动作串会替换旧回复尚未执行的尾部，不无限堆积；若正在迈步途中，先等当前迈步安全落脚站稳，再接最新指令；通过递增 `sequenceGeneration` 确保旧回调或延迟定时器无法覆盖新指令。

### 9.5 「闲人机」现有聊天接入点复用方式
- 在宿主聊天组件中继续沿用既有 `DotTouchPanelHandle.handleAssistantReply(rawReply)`（位于 `src/components/DotTouchPanel.tsx`、`src/App.tsx` 搜索 `[闲人机接入点]`）：
  - 直接将正常 AI 回复原文（或 `{ text, action, actions }`）传入 `touchPanelRef.current?.handleAssistantReply(rawReply)`；
  - 方法会自动剥离动作列表或单条 JSON，仅返回供聊天气泡显示的 `visibleText`，同时按序驱动或暂存 0~3 步动作。
  - 若需要以编程方式直接触发已解析好的动作串，也可调用 `touchPanelRef.current?.applyActionSequence(actions)`。

---

## 10. 单人躺姿与双人亲密相对摆位扩展协议（第六步）

### 10.1 固定测试床参照（`STUDIO_BED_SPEC` / `src/three/models/bedProp.ts`）
- 场景固定几何测试床位于角色左侧（Root `+X ∈ [0.20, 1.28]`、`Z ∈ [-1.04, 0.92]`，床面顶面高度 `mattressTopY = 0.44m`，床沿就坐参考线在 `x = 0.205`），与初始站位 `(0,0,0)` 及测试凳完全避让不重叠，且禁用床面射线点击，确保所有触摸手势仅作用于角色点阵身体。
- 站立离床过远或仍坐在凳子上时，`lie` / `intimate` 指令直接拒绝并返回提示，**不会瞬移上床，也不会自动起身**。

### 10.2 单人躺姿协议（`type: "lie"`）
沿用既有 `<action>...</action>` 及 `{ text, action, actions }` 回复格式，无须额外模型调用：
```json
{
  "type": "lie",
  "posture": "bed_edge | supine | left_side | right_side | prone | half_recline",
  "supportArm": "left | right",
  "headLookAt": { "x": 0.35, "y": 0.12, "z": 0.65 },
  "leftHand": { "x": -0.18, "y": 0.42, "z": 0.36 },
  "rightHand": { "x": 0.14, "y": 0.42, "z": 0.38 },
  "leftElbow": { "x": -0.26, "y": 0.08, "z": 0.20 },
  "rightElbow": { "x": 0.24, "y": 0.08, "z": 0.20 },
  "leftKnee": { "bend": 0.88, "flare": 0.42 },
  "rightKnee": { "bend": 0.86, "flare": 0.44 }
}
```
- **5 种基础躺姿 + 床沿坐姿**：`bed_edge`（坐床沿，双脚落地面 `y = 0`）、`supine`（仰躺）、`left_side`（左侧躺）、`right_side`（右侧躺）、`prone`（俯躺）、`half_recline`（单手撑床半倚，可切 `supportArm: "left" | "right"`）。
- **实时点位可微调**：每项均允许叠加 `headLookAt`、`leftHand`/`rightHand`、`leftElbow`/`rightElbow`（随实时胸腔朝向自动变换）以及 `leftKnee`/`rightKnee`（`bend` 屈膝、`flare` 外展或显式 `target`）；程序自动计算床面支撑钳位（`y >= mattressTopY`）与骨盆-腿长弧线过渡，防止肩/肘/髋/踝悬空或穿床。

### 10.3 双人亲密相对摆位与独立玩家参照（`type: "intimate"` / `PlayerReferenceState`）
- **严格独立于镜头**：由 `PlayerReferenceState` 独立记录玩家的 `position`（AI 角色起始系 `+X=右,+Y=上,+Z=前`）、`facingYawRad`、`distance` 与 `relativeHeight`，**绝不以相机坐标替代玩家**；开启亲密模式后场景显示半透明琥珀色玩家占位轮廓。
- **用户主动授权开关（Opt-in）与退出清理**：仅当 `intimateModeActive === true`（用户主动点击「进入双人亲密」）时才执行 `intimate` 指令；退出亲密模式时 `HandActionCoordinator.clearPendingIntimateActions()` 会立即清空队列中尚未执行的亲密步骤并解除玩家排斥体。
- **静态布局与样例预设**：
  - `side_by_side`（并排）、`face_to_face`（面对面侧躺）、`spooning`（前后同向侧躺）、`over_under`（`role: "ta_over" | "ta_under"` 一方在上/一方在下撑护摆位）。
  - 样例仅作为起始参考，AI 仍可按需微调 `distance`、`relativeHeight`、`side`、手/肘/膝/视线点位；程序会自动根据玩家所在方位选择无边缘掉落的空闲侧、翻转面对方向并实施防穿模排斥半径保护。

### 10.4 五组成人双人静态体位与防穿模切换（第七步）
- **五组核心体位（`preset`）及对应角色切换（`role`，不绑定男女素体）**：
  1. `missionary`（面对面上下位 / 传教士式）：`ta_over` / `ta_under`，下位仰躺、上位前臂撑床面向下位。
  2. `cowgirl`（面对面骑乘位）：`ta_over` / `ta_under`，上位双膝跪贴床面跨坐于下位骨盆上方、面向对方头部（`-Z`），支持 `torsoPitchOffset` 调整直身/前倾。
  3. `reverse_cowgirl`（反向骑乘位）：`ta_over` / `ta_under`，保留跨坐关系但将**胸、髋与双腿整身旋转 180°**（小腿向床头方向收落），背向对方且不靠单转脖子凑数。
  4. `doggy`（跪姿后位）：`ta_front` / `ta_back`，前位手膝撑床、后位在其后方跪撑且双方朝向一致。
  5. `spooning`（侧卧同向位 / 勺式）：`ta_front` / `ta_back`，双方一前一后同向侧卧，肩/髋/膝/踝均贴实床面高度约束。
- **分段骨架化玩家半透明轮廓（`BuiltPlayerMarker`）与防穿越路径**：
  - 开启双人亲密后场景以分段 3D 躯干、头部朝向帽、大腿/小腿与手臂轮廓标出玩家空间占位；体位变化、切换男女素体或移动玩家参照时按新体型比例与实时参照重新解算。
  - 若直接插值会穿过另一方躯干胶囊（如 `cowgirl → reverse_cowgirl` 换向或角色上下互换），`buildClearanceWaypointPlan` 自动插入退开/抬高安全中转位后再进入新体位。

