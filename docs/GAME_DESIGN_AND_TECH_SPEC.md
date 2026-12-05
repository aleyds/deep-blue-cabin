# 《大肥鱼的深蓝小屋》3D 模拟养成小游戏 — 终版设计方向与技术架构交接书

> **文档定位**：本项目最高权威设计蓝图与开发交接规范（可直接交由开发 AI / 工程团队按图施工）。  
> **🚨 V2 ~ V3.3 已全部验收完毕（含立绘嘴眼与兼职动效精修），当前最新待执行版本为 V3.4**：
> - 绘本手账 × 搪瓷糖果 UI 与 5 大养成微特效见 **[V3_3_STORYBOOK_UI_AND_JUICE_VFX_SPEC.md](./V3_3_STORYBOOK_UI_AND_JUICE_VFX_SPEC.md)**（已实装通过，且我方已直接精修 `src/ui/story/` 赛璐璐无重影嘴眼与 `src/ui/work/` 无重影节拍动效，请完整保留切勿回退！）；
> - **🔥 当前最新待执行的 V3.4 全剧情/兼职/摸头 69 条本地语音演出 + 自由聊天零额度情绪短语音（Voice Bark）与真实声波口型同步，请直接按 [V3_4_FULL_VOICE_AND_LIP_SYNC_SPEC.md](./V3_4_FULL_VOICE_AND_LIP_SYNC_SPEC.md) 执行！**  
> **项目根目录**：`D:\cpc\test\game\deep_blue_cabin\`  
> **核心 3D 资产状态**：**主角（V3.1 满血版）与 6 件核心暖木家具 `.glb` 均已制作并验收完毕入库**，开发阶段直接加载使用，禁止重新造轮子或覆盖已验收模型。

---

## 一、项目定位与双视觉美学基准

本项目是一款面向 Web 桌面浏览器（兼顾响应式与触控）的 **3D 治愈系单房间模拟养成 + 可配置 AI 陪伴小游戏**，主角为 **DeepSeek / 大肥鱼（AI Whale Maid）**。

整体美术采用**「深夜微光 × 清晨晴昼」双视觉基准**，让玩家既能享受经典的深夜暖灯深蓝治愈氛围，又能一键切换至通透柔和的清晨阳光卧室：

### 参考资产与本地绝对路径（开发前请务必查阅）

| 参考类型 | 用途与重点 | 本地绝对路径（Windows） | 相对路径 |
| :--- | :--- | :--- | :--- |
| **深夜氛围基准图** | L 型切面结构、左暖（台灯）右冷（星月窗）对比、盖被露尾睡眠、鲸鱼地毯与海报风格 | `D:\cpc\test\game\deep_blue_cabin\docs\room_reference.jpeg` | `./room_reference.jpeg` |
| **晴昼氛围与 HUD 基准图** | 浅橡木清晨柔光、**头顶模拟人生菱形棱晶**、**变速时钟**、**磨砂玻璃 HUD**、大鲸鱼抱枕、挂毯与茶几 | `D:\cpc\test\game\deep_blue_cabin\docs\room_reference_day.jpg` | `./room_reference_day.jpg` |
| **主角原画设定图** | 人设配色、表情与细节（可用于左下角头像裁剪/情绪图标参考） | `D:\cpc\test\game\deep_blue_cabin\docs\character_sheet.jpg` | `./character_sheet.jpg` |
| **已验收终版主角渲染图** | 腾讯混元 V3.1 + Blender 精修绑骨后的实机三视图与 4 姿态动画基准（`< 90 KB` 安全预览图） | `D:\cpc\test\game\deep_blue_cabin\docs\model_previews\dafeiyu_v31_4panel.jpg`<br>`D:\cpc\test\game\deep_blue_cabin\docs\model_previews\dafeiyu_v31_anim_qa.jpg` | `./model_previews/dafeiyu_v31_4panel.jpg`<br>`./model_previews/dafeiyu_v31_anim_qa.jpg` |
| **已验收家具总览图** | 6 件现成暖木手绘风 `.glb` 家具造型基准 | `D:\cpc\test\game\deep_blue_cabin\docs\model_previews\model_overview.jpg` | `./model_previews/model_overview.jpg` |
| **主页面轻量概念预览** | 供 AI 看图用的 `< 135 KB` 压缩预览（**主页面代码实际渲染请直接引用高清原图 `"/assets/ui/main_menu_bg.png"`，严禁用读图工具打开该 `2.02MB` 原图！**） | `D:\cpc\test\game\deep_blue_cabin\docs\ui_references\main_menu_clean_bg_preview.jpg`<br>`D:\cpc\test\game\deep_blue_cabin\docs\ui_references\main_menu_concept_preview.jpg` | `./ui_references/main_menu_clean_bg_preview.jpg`<br>`./ui_references/main_menu_concept_preview.jpg` |
| **原始提案 PDF（禁读）** | `4.5 MB` 大文件，**禁止 AI 读取**，所有有效内容已合入本文档与 V2 规范 | — | — |

---

## 二、已验收 3D 资产清单与工程对接契约（必读）

所有现成模型均已对齐 **Three.js Y-Up 右手系、正面朝 `+Z`、底部贴齐 `Y = 0`**，可直接通过 `GLTFLoader` 加载：

### 2.1 已就绪 `.glb` 资产精确规格表

| 资产文件（相对 `public/`） | 体积 / 面数 | Three.js 尺寸 `(W × H × D)` | 关键节点名 / 骨骼与动画 | 工程接入要点 |
| :--- | :--- | :--- | :--- | :--- |
| `assets/models/character/dafeiyu.glb` | `2.83 MB`<br>`32,000` 面<br>`2K WebP` | `~1.05 × 1.22 × 0.78 m`（双脚严格居中于 `0,0,0`） | **19 根骨骼**：`Root, Hips, Chest, Head, Hair, Tail, Flukes, UpperArm/Forearm/Hand.L/R, Thigh/Shin/Foot.L/R`<br>**4 套循环剪辑**：`Idle`, `Walk`, `Wave`, `Sit` | 直接接入 `THREE.AnimationMixer` 做 `crossFadeTo` 平滑过渡；**严禁再覆盖修改材质或重减面**；头顶 `Y ≈ 1.42m` 处挂接模拟人生棱晶与 CSS2D 气泡锚点 |
| `assets/models/furniture/whale_bed.glb` | `0.31 MB`<br>`2,888` 面 | `1.085 × 0.859 × 1.875 m` | `Honey_Oak_Frame`, `Mattress_Ivory`, `Pillow_White_Linen`, **`Quilt_Flat`**, `Whale_Plush` | 占地约 `2×4` 格（每格 `0.5m`）；进入睡眠时仅需将 **`Quilt_Flat.visible = false`** 并叠放 `sleeping_quilt.glb` |
| `assets/models/furniture/sleeping_quilt.glb` | `0.25 MB`<br>`1,908` 面 | `1.086 × 0.432 × 1.555 m` | **`Quilt_Sleep`**, **`Whale_Tail`** | 挂载在床锚点上作为睡眠态替换层；对 `Quilt_Sleep` 叠加柔和正弦 `scale.y` 呼吸起伏，对 `Whale_Tail` 叠加缓慢摇摆旋转 |
| `assets/models/furniture/oak_desk.glb` | `0.20 MB`<br>`2,924` 面 | `1.210 × 0.710 × 0.585 m` | `WritingDesk`, `UpperDrawer`, `LowerDrawer` | 占地 `3×2` 格，顶面 `Y = 0.71m` 开放 **SurfaceSlots**（放电脑显示器、手办、盆栽等） |
| `assets/models/furniture/cloud_chair.glb` | `0.18 MB`<br>`2,656` 面 | `0.535 × 0.420 × 0.429 m` | `CloudChair`, `CloudSquab` | 专为大肥鱼设计的**无高靠背云朵椅**，播放 `Sit` 动画时大波浪长发与蓝鲸尾自然垂落椅背外侧，零穿模 |
| `assets/models/furniture/oak_nightstand.glb` | `0.17 MB`<br>`2,060` 面 | `0.516 × 0.521 × 0.427 m` | `Nightstand`, `NightstandDrawer` | 占地 `1×1` 格，顶面 `Y = 0.521m` 开放 **SurfaceSlot** 放置琥珀床头灯 |
| `assets/models/furniture/amber_lamp.glb` | `0.21 MB`<br>`2,932` 面 | `0.248 × 0.331 × 0.248 m` | `LampBody`, **`PleatedShade`**, **`WarmBedsideLight`**, `WhalePull` | 放置在床头柜顶面插槽；深夜/黄昏时在 `WarmBedsideLight` 世界坐标绑定暖琥珀色 `PointLight`，并给 `PleatedShade` 增加柔和暖色自发光 |

### 2.2 需要用 Three.js 同风格程序化补齐的配角与软装（并预留 `.glb` 热替换槽）
所有程序化补齐资产统一使用与上述 6 件 `.glb` 一致的**暖蜂蜜橡木色系 + 高粗糙度哑光 `MeshStandardMaterial`（roughness 0.82–0.92, metalness 0）+ Canvas 2D 手绘贴图**，并在 `AssetRegistry` 中支持检测同名 `.glb` 存在时自动热替换：

1. **房间结构容器**：L 型双面切面墙体（左后墙 `X=0`、右后墙 `Z=0`，奶油白墙面 + 厚实暖木顶面收边条 + 踢脚线 + 暖木条地板 + 右后墙浅凹槽双开窗带淡蓝窗帘与可切换晴昼蓝天/黄昏晚霞/深夜星空背板）。
2. **双门衣柜**（右后墙右侧）：暖木圆角箱体 + 双门拉手 + 可爱海洋贴纸贴图。
3. **电脑显示器 + 键鼠套装**（`oak_desk` 顶面插槽）：屏幕使用自发光 `emissiveMap`（Canvas 绘制代码/DeepSeek 小鲸鱼思考界面），角色进入 `Working / Focusing` 状态时亮屏动效增强。
4. **平面主题软装（高辨识度、极低开销）**：
   - 圆形海浪鲸鱼地毯（标记 `walkable: true`，不阻挡角色寻路）；
   - 左后墙双幅鲸鱼插画海报 + 深蓝布艺鲸鱼挂毯（挂载在 `WallGrid`）；
   - 墙面木隔板 + 迷你书籍/多肉盆栽/小鲸鱼玩偶摆件。
5. **茶歇小矮桌 / 咖啡杯 + 投喂零食盘**（对应新晴昼参考图与饱食度闭环）。
6. **床边脱下的玛丽珍小皮鞋与白短袜**（极简风格化几何体即可，大肥鱼上床睡觉时出现在床边锚点地毯上，起床时隐藏）。

---

## 三、核心视觉与交互演出设计方向

### 3.1 镜头与双视角一键切换
- **模式 A：等轴测娃娃屋全景（默认）**
  - `THREE.OrthographicCamera`（约 45° 水平偏角、35.264° 俯角）对准房间中心；
  - `OrbitControls` 严格限位：水平方位角 `20° ~ 70°`、极角 `45° ~ 65°`、合理 `minZoom / maxZoom`，窗口 `resize` 时保持等比视口不拉伸，彻底防止转到切面背面穿帮。
- **模式 B：近景沉浸陪伴视角（一键切换）**
  - 平滑插值拉近相机并降低仰角，实时柔和跟随大肥鱼，呈现参考图 [room_reference_day.jpg](file:///d:/cpc/test/game/deep_blue_cabin/docs/room_reference_day.jpg) 的桌面近景陪伴感；进入建造模式时自动切回全景模式。

### 3.2 头顶悬浮模拟人生菱形棱晶（Plumbob）
- 挂接在大肥鱼头顶上方（`Y ≈ 1.48m`）的半透明发光八面体棱晶，缓慢自转与轻微上下浮动；
- 颜色随实时综合情绪/状态平滑过渡：
  - 开心 / 高状态：翠绿色 `#4ade80`
  - 平静 / 漫步：海盐青蓝 `#38bdf8`
  - 饥饿 / 困倦（任一数值 `< 30`）：暖琥珀黄 `#fbbf24`
  - 敲电脑 / 番茄专注 / AI 思考中：星海靛蓝 `#6366f1`
- 支持在设置面板中一键隐藏/显示。

### 3.3 “盖被睡觉”零穿模三步演出（严禁实时布料物理）
1. **寻路入位**：玩家点击床铺、精力 `< 25%` 或进入深夜自动触发睡眠 → A\* 寻路将大肥鱼引导至床铺当前可达的候选锚点 → 床边地面显示脱下的小皮鞋与白短袜。
2. **解耦替换**：
   - 将 `whale_bed.glb` 的 `Quilt_Flat` 设为隐藏；
   - 显示床铺附带的 `sleeping_quilt.glb`（鼓起被面 `Quilt_Sleep` + 探出被尾的 `Whale_Tail`）；
   - 将站立大肥鱼平躺定位于床头枕头锚点（调整位姿仅露出头部与发丝枕在枕头上，身体自然隐没在 `Quilt_Sleep` 下方，或通过专用睡姿裁剪确保零穿透被面；严禁出现腿脚或站立尾巴穿出被子）。
3. **轻量化动态**：
   - `Quilt_Sleep` 叠加周期性柔和呼吸缩放动画；
   - `Whale_Tail` 叠加缓慢正弦摆动动画；
   - 头顶 `CSS2DRenderer` 浮空显示 `"睡觉中..."` 与上浮 `Zzz` 动效；睡梦中轻点大肥鱼不唤醒，触发翻身咕哝气泡 + 心情微增。

### 3.4 三时段混合光影与动静阴影解耦
- **禁止将家具阴影预烘焙在地板贴图上**（否则拖动家具会留下残影）。
- 采用 **实时 `PCFSoftShadowMap`（1024×1024） + 每件地面家具底部绑定随动半透明径向渐变假接触阴影（Blob AO Shadow Plane）**，保证自由摆放任意位置都稳稳“贴地”。
- **三套预设光影 + 自动昼夜平滑插值**：
  - **深夜（Midnight）**：窗外深蓝星月冷光（`DirectionalLight` 蓝调 + 低强度冷蓝 `HemisphereLight`）与床头琥珀台灯暖光（`PointLight` 暖橙）强烈冷暖对比，电脑屏自发光点亮暗部；
  - **黄昏（Dusk）**：斜射暖橘夕阳光 + 浅紫环境光，台灯微亮；
  - **晴昼（Day）**：明亮通透清晨日光透窗洒在浅橡木地板上，台灯自动熄灭（或手动开关），还原 [room_reference_day.jpg](file:///d:/cpc/test/game/deep_blue_cabin/docs/room_reference_day.jpg) 的清爽通透感。

---

## 四、玩法数值闭环、6 态 FSM 与多层网格建造

### 4.1 补齐后的完整数值体系（4 项核心需求 + 舒适度 + 经济）
- **四项需求（0–100）**：
  1. **精力 `energy`**：漫步缓降、敲电脑/专注中降、睡眠快回；
  2. **饱食 `hunger`**：随时间缓降，通过**商店购买并投喂海洋零食**（深海小鱼干、蓝莓鲸鱼蛋糕、星海波子汽水、暖心热可可）即时回复并提升心情；
  3. **陪伴/社交 `social`**：随时间缓降，通过**直接抚摸大肥鱼**或**与 AI 大肥鱼对话互动**大幅回复；
  4. **心情 `mood`**：受前三项与舒适度共同影响，决定左下角情绪标签（`开心 / 平静 / 困倦 / 馋嘴 / 专注中`）与头顶棱晶颜色。
- **房间舒适度 `comfort`**：
  - 按房间内**去重家具类型**的基础舒适度求和计算（杜绝无脑堆叠同一低价家具刷分）；
  - 舒适度收益倍率 $M_{\text{comfort}} = 1 + \min(1.0, \text{comfort} / 200)$，直接加成**敲电脑产币效率**与**睡眠精力回复速度**。

### 4.2 角色 6 态有限状态机（FSM）

| 状态 | 对应动画 | 触发方式 | 场景联动与数值反馈 |
| :--- | :--- | :--- | :--- |
| **自由漫步 `Roaming`** | `Walk` / `Idle` | 默认自主行为 | 在 `12×12` 可通行格随机选点 A\* 寻路散步，偶发 DeepSeek 萌系气泡独白 |
| **睡眠 `Sleeping`** | 睡眠替换态 | 精力 `< 25%` / 深夜自动 / 点击床铺 | 切换鼓起被子+露尾慢摆+床边脱鞋，`energy` 快速回复（受舒适度加成） |
| **敲电脑 `Working`** | `Sit` | 精力充足 / 点击电脑桌 | 吸附至 `cloud_chair` 锚点，屏幕代码亮起，缓耗精力、持续产金币与微增心情 |
| **进食 `Eating`** | `Wave` / 开心态 | 背包点击投喂零食 | 弹出食物图标与开心粒子，大幅回复 `hunger` 与 `mood` |
| **抚摸互动 `Petting`** | `Wave` | 非建造模式点击大肥鱼 | 播放开心招手与高频摇尾，弹出爱心/星光粒子，回复 `social` 与 `mood` |
| **番茄专注 `Focusing`** | `Sit` | 玩家启动番茄钟（15/25/45min） | 自动坐到书桌前全程陪伴，倒计时结束发放专注金币奖励 + AI 专属夸奖 |

### 4.3 三层网格自由建造系统（含防卡死连通性守卫）
将单层 `10×10` 升级为 **`12 × 12`（每格 `0.5m`，房间净尺寸 `6m × 6m`）三层逻辑容器**，全量可序列化为 JSON 存档：

1. **地面层 `FloorGrid`（`12×12`）**：床、书桌、矮背椅、床头柜、衣柜、茶几、地毯（带 `walkable: true` 不阻挡寻路）。支持 90° 旋转（`R` 键）与实时绿/红占格预览。
2. **墙面层 `WallGrid`（左后墙 + 右后墙）**：鲸鱼海报、深蓝布艺挂毯、壁挂书架、窗户（锁定不可删）。不占用地面寻路格。
3. **顶面插槽层 `SurfaceSlots`**：挂接在父家具上的具名插槽（如 `nightstand.top` 放台灯、`desk.center` 放电脑、`desk.left/right` 放手办/盆栽），**随父家具同步平移和旋转**，收起父家具时自动安全回收到背包。
4. **多候选交互锚点 + A\* 连通性守卫**：
   - 大件交互家具（如床）配置多组候选锚点（左侧 / 右侧 / 床尾），寻路时自动挑选可达锚点；
   - 建造落位校验时，除检查网格重叠外，**必须校验核心床铺至少保留 1 个可从角色当前位置 A\* 到达的交互锚点**，阻止把角色或床彻底堵死，并给出友好中文提示；
   - 若把家具直接放到角色当前站立格，角色自动寻路避让至最近空位。

---

## 五、可配置 AI 智能大肥鱼大脑（OpenAI 兼容架构）

- **用户自带 URL / Key 接入**：
  - 在游戏设置面板提供 `Base URL`（如 `https://api.deepseek.com/v1` 或任意 OpenAI 兼容中转站）、`API Key`、`Model Name`（如 `deepseek-chat`）配置项及「测试连接」按钮；
  - 所有凭证仅保存在当前浏览器 `localStorage`，严禁硬编码或上报至第三方服务器；
  - **解决本地跨域（CORS）**：在 `vite.config.ts` 中提供一个无状态本地开发转发中间件 `/api/ai-proxy`（读取请求头中的目标 URL 与 Authorization 原样转发），界面提供「本地代理 / 浏览器直连」开关。
- **情境感知 + 结构化行为驱动**：
  - 每次发消息或番茄专注结束时，将房间实时快照（星期时间、氛围时段、4 项数值、舒适度、当前状态、最近投喂/互动）注入 System Prompt；
  - 要求模型返回轻量 JSON（带健壮容错提取器，解析失败自动回退纯文本）：
    ```ts
    interface AiReplyPayload {
      reply: string;          // 60字以内，温柔俏皮的 DeepSeek 蓝鲸女仆口吻
      moodDelta: number;      // -5 ~ +15，实时作用于 mood 与 social
      emotion: 'happy' | 'shy' | 'sleepy' | 'thinking' | 'hungry';
      suggestedAction?: 'roam' | 'sleep' | 'work' | 'eat';
    }
    ```
  - **零报错离线降级**：未填 Key、超时（10s）或网络异常时，自动无缝切换为按状态/时段分组的本地大肥鱼人设语录库，保证所有交互 100% 可用。
  - **省 Token 保护**：主动聊天即时触发；后台自主 AI 念叨默认关闭（可在设置开启并限制最小间隔 >= 3 分钟）。

---

## 六、轻盈磨砂玻璃 HUD 布局规范

借鉴 [room_reference_day.jpg](file:///d:/cpc/test/game/deep_blue_cabin/docs/room_reference_day.jpg) 的玻璃拟态美学，并修正原 PDF 按钮重名问题（所有 HUD 叠加层与 3D 画布彻底解耦，`CSS2DRenderer` 气泡本体设 `pointer-events: none` 防遮挡 3D 点击）：

- **左上角（时间与氛围胶囊）**：天气太阳/月亮图标 + 星期时间（如 `周一 08:15`）+ **`暂停 ||` / `1x ▶` / `3x ▶▶`** 模拟人生变速条 + 氛围快捷切换（`自动 / 晴昼 / 黄昏 / 深夜`）。
- **右上角（工具圆形图标组）**：双视角切换（全景 / 陪伴特写）、音效/棱晶开关、设置（AI URL/Key 配置、JSON 存档导入导出与重置）。
- **左下角（主角档案卡）**：大肥鱼圆形人设头像 + 动态情绪徽章（`心情：平静 / 开心 / 困倦`）+ 金币与舒适度小星星徽章。
- **右下角（2×2 需求卡 + 精简操作坞）**：
  - 2×2 磨砂进度条卡片：**精力 / 饱食 / 陪伴 / 心情**；
  - 5 个职责清晰的操作按钮：**「建造/布置」「商店」「投喂/背包」「番茄专注」「聊一聊」**。

---

## 七、推荐技术栈、模块化分层与工程红线

- **技术栈（100% 免费开源 MIT 生态）**：`Vite + TypeScript (strict) + 原生 Three.js + React 19 (HUD) + Tailwind CSS + lucide-react + Vitest`。
- **五层严格物理隔离（严禁循环依赖，单文件严格控制在 150–450 行，禁止出现 >800 行巨型文件）**：
  ```text
  src/
  ├── data/        # 声明式配置表：furnitureCatalog / foodCatalog / dialogueBank / defaultRoom
  ├── core/        # 纯 TypeScript 模拟逻辑（严禁 import three 或 react！）
  │   ├── types.ts / gridSystem.ts / pathfinding.ts / characterFsm.ts
  │   ├── timeSystem.ts / saveSystem.ts / simulation.ts
  │   └── ai/aiClient.ts
  ├── bridge/      # 轻量化发布-订阅 Store（useSyncExternalStore 驱动 React，避免 60fps 无效重绘）
  ├── engine/      # Three.js 渲染与资产管线
  │   ├── assets/modelRegistry.ts & furnitureFactory.ts
  │   ├── textures/textureFactory.ts
  │   ├── scene/roomBuilder.ts & lightingRig.ts
  │   ├── character/characterController.ts（加载 dafeiyu.glb + AnimationMixer + 棱晶 + 睡眠切换）
  │   ├── interactionController.ts（正交限位 + 双视角 + Raycaster 悬停高亮 + 三层建造拖拽）
  │   └── sceneManager.ts
  └── ui/          # React 磨砂玻璃 HUD 组件（TopBar / StatusPanel / ActionDock / BuildShopDrawer / AiChatModal / PomodoroWidget）
  tests/           # Vitest 单元测试（网格旋转/插槽/A*连通性守卫/FSM/经济舒适度/存档/AI降级）
  ```

---

## 八、分阶段开发顺序与验收标准（供后续审查核对）

接手开发 AI 建议按以下 4 个里程碑依次推进并逐项自测：

1. **M1 — 纯逻辑核心 + 单元测试**：搭建 Vite+TS+React+Three+Vitest 脚手架，完成 `src/data` 与 `src/core` 全部纯逻辑并跑通 Vitest 单元测试（网格碰撞、旋转、墙面/桌面插槽、A\* 寻路与防堵守卫、6 态 FSM、舒适度倍率、存档序列化、AI JSON 解析与降级）。
2. **M2 — 3D 切面小屋 + 现成 6 件家具 + 双氛围光影**：构建 L 型切面房间、补齐配角软装与 Canvas 手绘贴图、接入全部 6 件 `.glb` 家具、三时段光影切换、Blob AO 假阴影及三层网格拖拽建造交互。
3. **M3 — 接入 V3.1 终版 `dafeiyu.glb` + 演出闭环**：接入 19 骨骼 `Idle / Walk / Wave / Sit` 动画平滑过渡、头顶变色棱晶、双视角切换、“盖被睡觉”零穿模替换态（隐藏 `Quilt_Flat` + `sleeping_quilt.glb` 呼吸与露尾慢摆 + 床边脱鞋）、CSS2D 浮空气泡与点击抚摸粒子。
4. **M4 — 磨砂玻璃 HUD + AI 大脑 + 联调验收**：完成全部 React HUD、商店/投喂/番茄专注、自定义 AI URL/Key 设置与 `/api/ai-proxy` 代理；确保 `pnpm typecheck`、`pnpm test`、`pnpm build` 全部 0 报错，并在浏览器实机逐项验证深夜/晴昼视觉、建造防堵、睡眠零穿模、刷新存档持久化与 AI 对话降级。
