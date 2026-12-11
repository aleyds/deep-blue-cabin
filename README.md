# 🐋 Deep Blue Cabin (`大肥鱼的深蓝小屋`)

**A Cozy Web 3D Single-Room Raising Sim, Branching Visual Novel & Embodied AI Companion Game**

`TypeScript` · `Three.js (WebGL2)` · `React 19` · `Vite` · `Web Audio API` · `25 Vitest Suites / 354 Unit Tests` · `Playwright E2E`

---

## ✨ Visual Showcase (Real In-Game Captures)

| Animated Title Screen & Interactive Touch | Cozy 3D Isometric Cabin & Storybook Enamel HUD |
| :---: | :---: |
| ![Title Screen](./docs/qa/playtest-title.jpg) | ![Daytime 3D Room](./docs/qa/playtest-day.jpg) |
| **3D Push-In Visual Novel & Real-Time RMS Lip-Sync** | **Animated Part-Time Work & Tactile Wax-Seal Settlement** |
| ![Galgame Dialogue](./docs/qa/playtest-galgame-dialogue.jpg) | ![Work Settlement](./docs/qa/playtest-work-stamp.jpg) |
| **V3.5 Live2D Cabin HUD & AI Chat** | **V3.5 Live2D Story Portrait** |
| ![Live2D avatars and emotion badge in AI chat](./docs/qa/playtest-v35-live2d-chat.jpg) | ![56-part Live2D portrait in the main story](./docs/qa/playtest-v35-story-live2d.jpg) |

---

## 🎮 Key Features & Technical Highlights

- **3D Isometric Cozy Room & Custom GLB Pipeline (`Three.js` / `WebGL2`)**:
  - Custom rigged chibi 3D whale-maid character (`dafeiyu.glb`, 19 bones, 4 animation clips) + 6 warm-oak furniture models, grid-based furniture placement with collision/bedside pathfinding guards, real-time day/dusk/night lighting & procedural sky transitions.
  - Procedural 3D facial expression rig (curved eyelid blink meshes, smooth mouth shading, two-handed IK snack cradling with connected-component sleeve weight fixes).
- **2.5D Visual Novel Stage & V3.5 Live2D**
  - A 3D camera push-in frames a **56-part SDK-free WebGL2 Live2D portrait** with three-keyframe eyelids, coupled pendulum physics, and five-parameter AIUEO lip-sync. The classic layered portrait is available in settings and serves as a fallback for reduced motion or WebGL2 failure.
  - 5 branching story chapters with full-screen event CG unlocks, Memory Gallery, and Galgame-style **independent `AUTO` + 4 Manual Save Slots** supporting exact mid-dialogue & pre-choice snapshot restore.
  - V3.4 used a `20×20` WebGL2 portrait mesh with cel-shaded mouth states and a dedicated blink frame. [V3.4 voice and lip-sync spec](./docs/V3_4_FULL_VOICE_AND_LIP_SYNC_SPEC.md)
- **Part-Time Job Vignettes & Raising-Sim "Game Juice" VFX**:
  - 4 dual-keyframe (`1672×941`) illustrated part-time jobs with crisp cel beat-bounce animation, left-pan non-blocking settlement framing, 3D wax-seal slam with shockwave & paper micro-recoil, Bézier flying coin bursts into the HUD wallet, and Bond Level-Up confetti & ribbons.
- **Full Local Voice Acting & Embodied AI Companion**:
  - **69 bundled local MP3 voice clips** covering all 45 visual-novel lines, 4 job settlements, 8 title-screen touch greetings, and 12 zero-quota emotion voice barks for free-form chat, driven by a single-instance `VoicePlayer` with Web Audio `AnalyserNode` RMS lip-sync and 25% BGM ducking.
  - **7 Embodied Cabin Tools (Function Calling + Offline Intent Engine)**: Chat naturally to toggle lamps, switch day/night weather, play BGM, serve snacks, rest, or arrange room furniture, with OpenAI-compatible tool-calling and automatic JSON fallback.
  - **AI performance direction** uses optional `live2d` instructions for `emotion`, `gesture`, `gaze`, and timed `beats`. The cabin HUD and chat drawer render the same model as live avatars. The chat drawer pairs its `62×62` desktop avatar with an emotion badge.
- **Offline Live2D Studio**. Open the standalone HTML in a WebGL2 browser to preview expressions and AIUEO shapes, inspect layers, adjust physics, and capture PNGs. [Studio](./live2d-preview.html) · [V3.5 technical spec](./docs/V3_5_LIVE2D_AND_AI_DIRECTOR_SPEC.md)
- **Automated Verification**:
  - **25 Vitest test suites / 354 unit tests** + **Playwright desktop (`1280×720`) & mobile (`390×844`) visual & interaction acceptance suites**.

## 🚀 Quick Start

```bash
pnpm install --frozen-lockfile
pnpm dev          # Start local dev server (http://127.0.0.1:5173)
pnpm typecheck    # TypeScript strict check
pnpm test         # Run all 354 unit tests across 25 suites
pnpm build        # Production bundle
```

---

## 中文说明（大肥鱼的深蓝小屋 V3.5）

双击启动脚本打开 V3.5（程序版本 0.3.4）。首次启动需要本机有 Node.js 和 pnpm。[启动小屋.cmd](./启动小屋.cmd) · [默认本地地址](http://127.0.0.1:5186/)

「新的开始」创建新小屋，后台只写独立的 AUTO 自动记忆；四个手动槽位仅在主动存入或导入时写入，旧版槽位原样保留。「继续陪伴」读取 AUTO 与手动槽中时间戳最新的进度。日常右上角和剧情顶栏均可存档、读档：对话途中或分支选项前存盘后，可直接在剧情里读档回退重选。存档卡附带台词或日常情境摘要，旧版单槽仍会迁入槽位 1。

### 游玩

- 标题画面里轻点大肥鱼，指尖会散出晨光微尘并拨响五声音阶风铃。2.5 秒内连点三下会弹出一句害羞的问候。
- 右下角的「兼职」可接四种委托。接取后进入约 4.6 秒的全屏双帧工作剧场；角色随节拍轻盈弹跳，背景保持稳定，可快进至蓝鲸火漆印章结算；25% 概率获得 +25% 金币加成。每日 06:00–21:00 开放委托，3D 书桌自由工作仍然保留。左下角的爱心徽章打开「羁绊手账」，显示下一级所需经验及五章故事的开启条件。
- 新建小屋约 2.5 秒后进入序章。主线使用 **56 部件零 SDK WebGL2 Live2D 立绘**，支持三关键帧眼帘、耦合摆锤和五维 AIUEO 口型。可在「设置 → 画面与小屋」切换动态网格或经典原画，开启减弱动态效果或 WebGL2 渲染失败时自动降级。故事可选两种回答，剧情期间小屋暂停，按 Esc 可随时离开。
- 五章故事共 45 句本地自动配音；小喇叭可重听当前句，自动模式等语音结束后再翻页。提前显示全文时仍保留语音与口型，手动翻页会切断上一句。兼职结算、标题摸头和房间投喂/摸头也有本地语音。
- 标题菜单的「回忆画廊」汇集同一浏览器、同一地址下四个槽位收集的 CG，可全屏鉴赏、重温或设为标题背景。点击当前背景的「恢复默认」即可换回晨光卧室。
- 房间里轻点大肥鱼可以抚摸。点击床让她走回床边闭眼入睡，再轻点她会蹭枕头、拍两下尾巴。白天精力达到 90 时会提示已睡饱，22:00–06:00 满精力也会安稳睡觉。「唤醒」和夜间「☀️ 睡到天亮」在左下角心情徽章旁，可一键推进至清晨 07:00。饱食达到 96 时投喂不消耗库存。点击电脑或书桌可以工作赚金币。
- 在商店购买零食，在背包投喂。专注面板可选 15、25 或 45 分钟。倒计时按真实时间计算，游戏暂停或刷新后仍沿用原截止时间。
- 在底部建造船坞选择家具，在房间内拖到地面、墙面或桌面插槽。按 R 或点旋转钮转动，点家具旁的勾确认摆放。占格冲突或堵住床边时，船坞上方会显示原因。
- 点左上角天气图标可以选择自动、晴昼、黄昏和深夜。右上角相机按钮切换陪伴近景，拖动可调整角度，滚轮或双指缩放可以看清闭眼和手里的点心。
- 第一次触摸或按键后可播放音乐。五套内置原创编曲会随标题、日常、建造与商店、黄昏、深夜与专注切换。设置中的「音频与 BGM」支持分开调节音量、锁定曲目和导入本机音乐试听。[标准本地音轨文件名](./public/assets/audio/README.md)
- 聊天支持七项小屋工具；无密钥也能用「关灯，切夜晚，把多肉摆出来，吃蛋糕」等口令实际改变房间，并显示动作徽章。在线支持 OpenAI tools 连调和 400/422/501 JSON 降级。若要接入自己的 OpenAI 兼容服务，在设置的「AI 连接」页保存 Base URL、密钥和模型名称，再测试连接。本地代理随启动脚本开启，浏览器直连依赖服务端允许跨域。游戏存档只包含游玩进度，凭证单独保存在当前浏览器。
- 聊天回复默认配本地情绪短语音，不调用在线语音服务。「音频与 BGM」可独立调节角色语音音量，默认 88%；说话时背景音乐柔和压低 25%。可选 Fish Audio 点播默认关闭，填写配置并启用后，主动点回复旁的「朗读」才合成整句（最多 120 字）；同句在当前页面内缓存重听。Fish 密钥与音量设置独立保存在浏览器，不进入游戏存档。
- AI 可通过 `live2d` 指令指定表情 `emotion`、动作 `gesture`、视线 `gaze` 与句中节拍 `beats`。小屋左下角 HUD 与聊天抽屉共用同一模型，分别实时渲染头像。桌面聊天头像为 `62×62`，旁边显示情绪徽章。[V3.5 小屋实时头像与聊天](./docs/qa/playtest-v35-live2d-chat.jpg) · [V3.5 主线立绘](./docs/qa/playtest-v35-story-live2d.jpg)
- 在支持 WebGL2 的浏览器中打开仓库根目录的 `live2d-preview.html`，即可离线预览表情与 AIUEO 口型、调试图层和物理参数、导出 PNG 快照。[离线 Studio](./live2d-preview.html) · [V3.5 技术规范](./docs/V3_5_LIVE2D_AND_AI_DIRECTOR_SPEC.md)

手机需要通过同一局域网访问时，可在项目目录运行 `pnpm exec vite --host 0.0.0.0`，然后在手机浏览器打开终端列出的局域网地址。聊天面板最多显示 300 字，角色头顶只显示摘要。

### 开发与验证

在项目根目录使用下列命令。

```powershell
pnpm install --frozen-lockfile
pnpm dev
pnpm typecheck
pnpm test
pnpm build
```

当前 Vitest 共 **25 个测试文件 / 354 项单测**。

桌面 Chrome 和触屏模拟覆盖了主菜单、四槽迁移、跨标签页存档保护、两种镜头、角色六态、建造防堵和离线聊天。浏览器从实际 3D 画布采集 320×180 WebP 存档缩略图。专注奖励使用接近到期的导入存档验证，只结算一次。[浏览器结果](./docs/qa/browser-verification.json) · [存档验收](./docs/qa/title-memory-verification.json) · [水镜布局验收](./docs/qa/water-mirror-verification.json)

[标题点击](./docs/qa/playtest-title-touch.jpg) · [熟睡近景](./docs/qa/playtest-sleep.jpg) · [开心捧食](./docs/qa/playtest-happy-eat.jpg) · [建造船坞](./docs/qa/playtest-build-ribbon.jpg) · [四槽记忆](./docs/qa/playtest-memory.jpg) · [晴昼 HUD](./docs/qa/playtest-day.jpg) · [深夜 HUD](./docs/qa/playtest-night.jpg) · [双列商店](./docs/qa/playtest-shop.jpg)

[兼职面板](./docs/qa/playtest-work-panel.jpg) · [剧情双选](./docs/qa/playtest-galgame-dialogue.jpg) · [纪念 CG](./docs/qa/playtest-event-cg.jpg) · [回忆画廊](./docs/qa/playtest-title-gallery.jpg) · [V3 实机验收](./docs/qa/v3-work-gallery.json)

生产构建使用本机 OpenAI 兼容测试服务验证了代理和直连，逐项核对情境请求、结构化回复、凭证排除和超时降级。实际第三方账号及其计费服务需要用自己的密钥连接。[AI 联调结果](./docs/qa/ai-transport.json)

已有 Python Playwright、Pillow、NumPy 和 Chrome 时，可复跑以下交互测试。角色与配乐脚本连接开发服务。配乐脚本另需 FFmpeg，用于在临时目录生成测试音频。

```powershell
python tests/e2e/cabin_browser.py http://127.0.0.1:5173
python tests/e2e/audio_menu.py --url http://127.0.0.1:5173
python tests/e2e/title_touch.py http://127.0.0.1:5186
python tests/e2e/memory_title.py http://127.0.0.1:5186
python tests/e2e/water_mirror.py http://127.0.0.1:5186
python tests/e2e/ai_transport.py http://127.0.0.1:5186
python tests/e2e/v32_acceptance.py http://127.0.0.1:5186
python tests/e2e/v32_renderer.py http://127.0.0.1:5192
python tests/e2e/v33_acceptance.py http://127.0.0.1:5186
python tests/e2e/v33_juice.py http://127.0.0.1:5192
python -X utf8 tests/e2e/v34_acceptance.py http://127.0.0.1:5186
python tests/e2e/v31_online_tools.py http://127.0.0.1:5186
python tests/e2e/story_camera.py http://127.0.0.1:5173
python tests/e2e/story_stage.py http://127.0.0.1:5173
```

V3.4 全量 24 个测试文件、344 项单测及生产构建通过。浏览器解码全部 69 条 MP3，逐句播放五章 45 句台词，覆盖四份兼职、八句标题互动、真实 RMS 口型、重听与 AUTO 结束停顿；桌面和手机均无控制台错误。投喂、摸头与满饱拒绝通过真实房间交互验证，既有赛璐璐嘴眼 shader、绘稿函数及兼职节拍代码保留。16 张验收 JPG 均为质量 80、低于 350 KB。[V3.4 验收报告](./docs/qa/v34-acceptance.json) · [语音设置](./docs/qa/playtest-voice-settings.jpg) · [聊天点播](./docs/qa/playtest-chat-voice.jpg)
