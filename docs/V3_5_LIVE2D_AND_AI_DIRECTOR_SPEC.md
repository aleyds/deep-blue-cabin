# 《大肥鱼的深蓝小屋》V3.5 56 部件 Live2D 立绘、AI 演出导演与实时头像规范

> **文档定位**　V3.5 将大肥鱼的 56 部件 WebGL2 模型接入主线剧情、小屋 HUD 和聊天抽屉，并用 AI 演出指令驱动表情、动作与视线。剧情声波口型、本地情绪短语音和按需朗读沿用 V3.4 的播放契约。[V3.4 语音与口型规范](V3_4_FULL_VOICE_AND_LIP_SYNC_SPEC.md)

---

## 一、56 部件零 SDK WebGL2 立绘

1. **模型与图层**　`rig.json` 版本为 `2`，使用 `960 × 960` 模型坐标，记录身体、颈部和头部枢轴、眼帘曲线以及各部件的纹理路径、边界、网格密度、层级和遮罩配置。56 张透明 WebP 分为面部 35 张、头部 1 张、头发 7 张、身体 6 张和配件 7 张，合计 383,704 字节。引擎直接使用浏览器 WebGL2，按 `zIndex` 绘制变形网格，以身体 → 颈部 → 头部的骨架、三次 Bézier 网格变形和分层视差形成 2.5D 姿态。模板缓冲区（stencil）裁切虹膜、眼高光和口腔内层，并限定额头上的刘海投影和刘海区域内透出的眉眼范围。[模型配置](../public/assets/live2d/dafeiyu/rig.json) · [WebGL2 渲染器](../src/ui/story/live2d/webglRenderer.ts)
2. **三关键帧斜轴眼帘**　`eyeGuides.L` 与 `eyeGuides.R` 分别记录眼部的横向采样范围 `xStart` / `xEnd`，以及睁眼的 `upperOpen`、半睁的 `upperHalf`、闭眼的 `upperClosed` 三条上眼帘曲线与 `lowerOpen` 下缘曲线。渲染器按横向位置计算各曲线的二次插值，并以开眼量 `0.46` 为半睁节点分段混合上眼帘曲线，使两眼沿各自斜轴闭合。上睫毛与眼白上缘随眼帘变形，眼白的模板范围裁切虹膜和高光。[眼帘配置](../public/assets/live2d/dafeiyu/rig.json) · [眼部变形与遮罩](../src/ui/story/live2d/webglRenderer.ts)
3. **Physics3 耦合摆锤**　`DafeiyuPhysicsRig` 从头身角速度、视线位移速率、眨眼和呼吸变化取得惯性输入。各摆段以阻尼弹簧向目标角回正，并将自身角度和摆速传递给下游摆段，驱动头发、呆毛、鲸耳、鲸尾、裙摆、蝴蝶结、虹膜双轴抖动、睫毛与饰件。胸口随二维欠阻尼弹簧运动。求解器以 `1/60 s` 固定子步插值输入和输出，单测覆盖 30、60、120、165 Hz 下的摆动一致性。[物理求解器](../src/ui/story/live2d/physics.ts) · [摆锤耦合](../src/ui/story/live2d/bezierWarp.ts) · [Live2D 单测](../tests/live2dPortrait.test.ts)

## 二、五维 AIUEO 口型与剧情立绘

1. **口型参数**　每帧以 `mouthOpenY`（开口）、`mouthForm`（嘴角和形态）、`mouthFunnel`（圆口）、`mouthPucker`（收唇）和 `mouthX`（横移）控制口部网格。AIUEO 的 A / I / U / E / O 与静息 `REST` 预设给出前四维的目标值，戳脸交互单独驱动横移。渲染器结合台词字符和说话进度选择口形，语音 RMS 包络决定开口幅度，过零率和频谱亮度估计值可调整元音形态。语音波形不可用时，按说话状态采用程序生成的开口包络。[口形映射](../src/ui/story/live2d/viseme.ts) · [表情参数](../src/ui/story/live2d/expressions.ts) · [语音采样](../src/engine/audio/voicePlayer.ts)
2. **剧情接线与降级**　`StoryStage` 从每句台词生成本地演出指令，以已显示字数除以台词长度提供节拍进度。正在播放的本句配音继续驱动口型，跳过打字机动画时也保持声波联动。初始化期间展示原画，加载完成后由 `LivePortrait` 内的 WebGL2 Canvas 接管。选择分层模式、开启系统减弱动态效果、无法初始化 WebGL2 或丢失上下文时，改用分层原画与嘴眼遮罩。[剧情舞台](../src/ui/story/StoryStage.tsx) · [立绘与分层降级](../src/ui/story/LivePortrait.tsx)

## 三、AI `live2d` 演出指令

AI 可在回复 JSON 中附带可选 `live2d` 对象，解析器也兼容 `expression` 别名。对象随 `reply`、`emotion` 和 `moodDelta` 返回，进入现有的 AI 回复与聊天记录链路。演出参数只驱动角色表现，小屋操作仍通过 `cabinTools` 的 7 项工具执行。[回复解析与模型提示](../src/core/ai/aiClient.ts) · [小屋工具](../src/core/ai/cabinTools.ts)

| 字段 | 演出含义与有效取值 |
| --- | --- |
| `emotion` | 基础表情，支持 `normal`、`happy`、`laugh`、`shy`、`surprised`、`sleepy`。缺失或无效时从外层 AI 情绪映射，`thinking` 映射为 `normal`，`hungry` 映射为 `sleepy`。 |
| `gesture` | `none`、`tilt` 歪头、`nod` 点头、`shake` 摇头、`cheer` 欢呼、`shy_look_away` 害羞侧头、`drowsy_nod` 困倦点头、`ear_perk` 抬头提神。 |
| `gaze` | `center`、`left`、`right`、`up`、`down`、`shy_away`，与光标输入共同影响眼球偏移。 |
| `blush`、`eyeStarry`、`tear`、`joy` | 可选强度，有限数值钳制在 `[0, 1]`。分别控制脸红、星星眼、泪光和欢快强度。 |
| `beats` | AI 数组最多检查前四项。每项包含归一进度 `at`、有效 `emotion` 以及可选的动作、视线和强度。有效项按 `at` 升序排列，进度到达后采用最近一项，缺省字段继承主指令。 |

```json
{
  "reply": "哇，海边的烟花真好看！唔，再陪我看一会儿吧。",
  "moodDelta": 5,
  "emotion": "happy",
  "live2d": {
    "emotion": "surprised",
    "gesture": "ear_perk",
    "gaze": "up",
    "eyeStarry": 0.8,
    "beats": [{ "at": 0.56, "emotion": "shy", "gesture": "shy_look_away", "gaze": "shy_away", "eyeStarry": 0, "blush": 0.9 }]
  }
}
```

`gameStore` 合并有效的结构化指令、回复文本推断和工具执行记录。AI 显式字段优先，缺省的动作、视线与节拍可由中文分句推断，专注奖励和吃点心等活动可补充欢快强度。离线答复使用同一套本地推断。`expressions.ts` 将当前节拍转换为头部动作、视线和表情强度，配合呼吸、眨眼与摆锤更新模型。[导演指令校验与求值](../src/ui/story/live2d/emotionDirector.ts) · [共享状态](../src/bridge/gameStore.ts) · [表情合成](../src/ui/story/live2d/expressions.ts)

## 四、小屋 HUD、聊天双端联动与离线 Studio

1. **两个实时头像**　小屋左下角的 `RoomHud` 和聊天抽屉顶部的 `ChatPanel` 分别挂载 `LiveAvatar`，桌面外框分别为 `72 × 72` 和 `62 × 62` CSS 像素。聊天头像在视口宽度 `≤ 700px` 时缩为 `54 × 54`，`390 × 844` 视口的 HUD 头像实测为 `48 × 48`。两端复用同一模型配置及已解码部件缓存，各自创建 WebGL2 Canvas，使用相同的面部近景取景。选择分层模式、减弱动态效果或渲染失败时显示对应表情的静态原画。剧情或兼职遮挡小屋时暂停头像的渲染循环。[头像组件](../src/ui/LiveAvatar.tsx) · [HUD](../src/ui/RoomHud.tsx) · [HUD 样式](../src/ui/room-hud.css) · [聊天面板](../src/ui/CompanionPanels.tsx) · [面板样式](../src/ui/room-panels.css)
2. **表情、语音与徽章**　两处头像从同一房间快照读取思考状态、房内气泡与有效的演出指令，同时订阅 `voicePlayer` 的聊天语音状态及音频特征。表现优先级为思考、正在播放的聊天语音、有效的房间指令、房间角色状态。当前回复的两个头像以共用的指令时钟驱动台词进度，并按 `120 ms` 更新；聊天头像在按需朗读时可取对应消息的指令。聊天名牌旁的情绪徽章调用同一套表情解析逻辑；回复触发本地 Voice Bark，已配置的在线语音按玩家点击发起。[模式与表情解析](../src/ui/story/live2d/emotionDirector.ts) · [头像更新](../src/ui/LiveAvatar.tsx) · [聊天语音与徽章](../src/ui/CompanionPanels.tsx)
3. **离线 Studio**　仓库根目录的 `live2d-preview.html` 内联渲染代码、`rig.json` 和 56 张 WebP，可在支持 WebGL2 的浏览器中直接打开进行模型调试。提供光标跟随、自动演示、手动参数、图层和物理调节、AIUEO 预设、线框与 PNG 快照。本地面捕和麦克风功能取决于浏览器支持及用户授权，并提供隐私点云预览。[独立 Studio](../live2d-preview.html) · [Studio 入口源码](../src/ui/story/live2d/previewEntry.ts) · [本地面捕](../src/ui/story/live2d/faceTracker.ts)

## 五、测试与实机验收

- **资产核对**　56 条模型部件记录与 56 张 WebP 一一对应，Studio 内嵌模型配置与全部部件纹理和游戏资产一致。
- **类型、单测与构建**　`pnpm typecheck`、`pnpm test`、`pnpm build` 均通过。Vitest 为 25 个测试文件、354 项单测，其中 Live2D 专项 10 项，覆盖模型资产、摆锤、嘴眼参数与导演指令。
- **剧情与语音**　`story_stage.py` 连接 Vite dev，跑通五章十条路线，核对一次加载的 56 张部件纹理，以及减弱动态效果、无 WebGL2、上下文丢失三种降级。空闲眨眼提示实测 115 ms，WebGL2 绘制回调 CPU 耗时中位数 1.1 ms、P95 2.0 ms。生产预览的 `v34_acceptance.py` 通过桌面和移动视口回归，桌面解码 69 条 MP3、播放五章 45 句配音，两个视口均无控制台错误。
- **AI 传输**　生产预览的 `ai_transport.py` 通过本机测试服务校验代理、浏览器直连、凭证隔离和降级。215 字回复完整显示，房内气泡显示 58 字摘要，超时于 30.6 秒后切回本地陪伴。
- **头像与导演联动**　Chrome 在 `1280 × 720` 与 `390 × 844` 视口验证本地 OpenAI 兼容服务返回的 `live2d` 节拍。两个 WebGL2 头像随回复进入“害羞”再回到“开心”，情绪徽章同步更新。桌面头像区域有实际像素变化，移动视口开启减弱动态效果后，两处头像切换到静态原画。两次运行均无控制台错误。
- **离线 Studio**　Chrome 在离线模式通过 `file://` 打开独立 HTML，模型完成渲染并通过线框切换检查，控制台错误为 0。
- **展示截图**　两张均为 `1280 × 720`、JPG 质量 82。聊天截图为 100,519 字节，主线截图为 96,564 字节。[小屋实时头像与 AI 聊天](qa/playtest-v35-live2d-chat.jpg) · [主线剧情 Live2D](qa/playtest-v35-story-live2d.jpg)
