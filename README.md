# 大肥鱼的深蓝小屋

双击 [启动小屋.cmd](./启动小屋.cmd) 打开 V3.4（程序版本 0.3.4）。默认地址为 [http://127.0.0.1:5186/](http://127.0.0.1:5186/)。首次启动需要本机有 Node.js 和 pnpm。

「新的开始」创建新小屋，后台只写独立的 AUTO 自动记忆；四个手动槽位仅在主动存入或导入时写入，旧版槽位原样保留。「继续陪伴」读取 AUTO 与手动槽中时间戳最新的进度。日常右上角和剧情顶栏均可存档、读档：对话途中或分支选项前存盘后，可直接在剧情里读档回退重选。存档卡附带台词或日常情境摘要，旧版单槽仍会迁入槽位 1。

## 游玩

- 标题画面里轻点大肥鱼，指尖会散出晨光微尘并拨响五声音阶风铃。2.5 秒内连点三下会弹出一句害羞的问候。
- 右下角的「兼职」可接四种委托。接取后进入约 4.6 秒的全屏双帧工作剧场；角色、鳍耳和尾巴局部微动，背景保持稳定，可快进至蓝鲸印章结算；25% 概率获得 +25% 金币加成。每日 06:00–21:00 开放委托，3D 书桌自由工作仍然保留。左下角的爱心徽章打开「羁绊手账」，显示下一级所需经验及五章故事的开启条件。
- 新建小屋约 2.5 秒后进入序章。故事可选两种回答，可在「设置 → 画面与小屋」切换动态网格或经典原画。剧情期间小屋暂停，按 Esc 可随时离开。
- 五章故事共 45 句本地自动配音；小喇叭可重听当前句，自动模式等语音结束后再翻页。提前显示全文时仍保留语音与口型，手动翻页会切断上一句。兼职结算、标题摸头和房间投喂/摸头也有本地语音。
- 标题菜单的「回忆画廊」汇集同一浏览器、同一地址下四个槽位收集的 CG，可全屏鉴赏、重温或设为标题背景。点击当前背景的「恢复默认」即可换回晨光卧室。
- 房间里轻点大肥鱼可以抚摸。点击床让她走回床边闭眼入睡，再轻点她会蹭枕头、拍两下尾巴。白天精力达到 90 时会提示已睡饱，22:00–06:00 满精力也会安稳睡觉。「唤醒」和夜间「☀️ 睡到天亮」在左下角心情徽章旁，可一键推进至清晨 07:00。饱食达到 96 时投喂不消耗库存。点击电脑或书桌可以工作赚金币。
- 在商店购买零食，在背包投喂。专注面板可选 15、25 或 45 分钟。倒计时按真实时间计算，游戏暂停或刷新后仍沿用原截止时间。
- 在底部建造船坞选择家具，在房间内拖到地面、墙面或桌面插槽。按 R 或点旋转钮转动，点家具旁的勾确认摆放。占格冲突或堵住床边时，船坞上方会显示原因。
- 点左上角天气图标可以选择自动、晴昼、黄昏和深夜。右上角相机按钮切换陪伴近景，拖动可调整角度，滚轮或双指缩放可以看清闭眼和手里的点心。
- 第一次触摸或按键后可播放音乐。五套内置原创编曲会随标题、日常、建造与商店、黄昏、深夜与专注切换。设置中的「音频与 BGM」支持分开调节音量、锁定曲目和导入本机音乐试听。[标准本地音轨文件名](./public/assets/audio/README.md)
- 聊天支持七项小屋工具；无密钥也能用「关灯，切夜晚，把多肉摆出来，吃蛋糕」等口令实际改变房间，并显示动作徽章。在线支持 OpenAI tools 连调和 400/422/501 JSON 降级。若要接入自己的 OpenAI 兼容服务，在设置的「AI 连接」页保存 Base URL、密钥和模型名称，再测试连接。本地代理随启动脚本开启，浏览器直连依赖服务端允许跨域。游戏存档只包含游玩进度，凭证单独保存在当前浏览器。
- 聊天回复默认配本地情绪短语音，不调用在线语音服务。「音频与 BGM」可独立调节角色语音音量，默认 88%；说话时背景音乐柔和压低 25%。可选 Fish Audio 点播默认关闭，填写配置并启用后，主动点回复旁的「朗读」才合成整句（最多 120 字）；同句在当前页面内缓存重听。Fish 密钥与音量设置独立保存在浏览器，不进入游戏存档。

手机需要通过同一局域网访问时，可在项目目录运行 `pnpm exec vite --host 0.0.0.0`，然后在手机浏览器打开终端列出的局域网地址。聊天面板最多显示 300 字，角色头顶只显示摘要。

## 开发与验证

在项目根目录使用下列命令。

```powershell
pnpm install --frozen-lockfile
pnpm dev
pnpm typecheck
pnpm test
pnpm build
```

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

V3.1 已通过 187 项单元测试、生产构建、桌面及 390×844 触屏实机验收。六类验收截图各含桌面与手机版本，统一 JPEG 质量 80、每张低于 350 KB。[V3.1 实机报告](./docs/qa/v31-acceptance.json) · [独立存读档](./docs/qa/playtest-manual-save.jpg) · [工作小剧场](./docs/qa/playtest-work-vignette.jpg) · [鲸章结算](./docs/qa/playtest-work-stamp.jpg) · [AI 工具](./docs/qa/playtest-ai-tools.jpg)

V3.2 兼职剧场使用四组 A/B 关键帧、28×16 WebGL2 局部网格与双层回退。演出改为全屏无框画卷，结算保留完整 B 帧并叠加冰海水镜面板；竖屏采用完整画卷与模糊氛围衬底。原有剧情、口型、AI 工具、存读档和昼夜作息保持原实现。[V3.2 实机报告](./docs/qa/v32-acceptance.json) · [渲染器与回退验证](./docs/qa/v32-renderer.json)

V3.3 将 HUD、抽屉、建造栏、剧情对话、记忆簿与主菜单换为暖奶白绘本纸面、藏青镶金丝带和厚底糖果按钮，接入六枚手绘透明精灵。兼职结算采用桌面左画右笺、手机上画下笺，保留清晰完整的 B 帧笑颜；火漆盖章、贝塞尔飞币、羁绊彩带飘心、点击星花和句末小鲸游标配合三种新增合成音效。收下报酬立即接续游戏，特效层独立结束；系统减少动态效果偏好会简化演出。

V3.3 全量 20 个测试文件、223 项单测和生产构建通过。桌面 1280×720、手机 390×844 覆盖原有存读档、剧情接续、昼夜与 AI 工具行为，以及真实购买、专注到期、盖章飞币和羁绊升级；正常、减动及无 Popover 回退专项均无控制台错误，特效卸载后计时器和 RAF 清零。24 张验收 JPG 使用质量 80、每张低于 350 KB。[V3.3 验收报告](./docs/qa/v33-acceptance.json) · [特效专项](./docs/qa/v33-juice.json) · [桌面结算](./docs/qa/playtest-work-stamp.jpg) · [手机结算](./docs/qa/playtest-work-stamp-mobile.jpg)

V3.4 全量 24 个测试文件、344 项单测及生产构建通过。浏览器解码全部 69 条 MP3，逐句播放五章 45 句台词，覆盖四份兼职、八句标题互动、真实 RMS 口型、重听与 AUTO 结束停顿；桌面和手机均无控制台错误。投喂、摸头与满饱拒绝通过真实房间交互验证，既有赛璐璐嘴眼 shader、绘稿函数及兼职节拍代码保留。16 张验收 JPG 均为质量 80、低于 350 KB。Fish 点播以本地 MP3 模拟服务验证零自动请求、缓存重听和关闭取消，未实连付费服务。[V3.4 验收报告](./docs/qa/v34-acceptance.json) · [语音设置](./docs/qa/playtest-voice-settings.jpg) · [聊天点播](./docs/qa/playtest-chat-voice.jpg)
