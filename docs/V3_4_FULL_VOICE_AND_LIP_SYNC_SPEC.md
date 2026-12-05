# 《大肥鱼的深蓝小屋》V3.4 全剧情/兼职/摸头本地配音 + 零额度情绪短语音（Voice Bark）与声波口型同步规范

> **文档定位**：在 V3.3 绘本手账 UI 与我方刚亲自根治的 **「赛璐璐三态无重影立绘嘴眼（含 `dafeiyu_blink.webp`）+ 无重影兼职节拍动画（`celActionFrameAt`）」** 基础上，正式接入已入库的 **69 条高表现力中文少女本地语音包（`public/assets/voice/*.mp3`，总计仅 `2.86 MB`，100% 本地永久免额度！）**，实现 Galgame 全语音演出、兼职结算语音、标题摸头语音、自由 AI 聊天「零额度情绪短语音 + 可选按需单句点播」以及 `AnalyserNode` 真实声波口型联动！
>
> **🚨 严禁覆盖/回退红线**：
> - 我方刚刚直接修复了 `src/ui/story/portraitFrames.ts`、`src/ui/story/portraitMesh.ts`、`src/ui/story/LivePortrait.tsx`（8 帧含 `dafeiyu_blink.webp`，消除嘴部遮罩截断与 50% 半透明双嘴/双瞳重影）以及 `src/ui/work/workStageMotion.ts`、`src/ui/work/WorkStageCanvas.tsx`、`src/ui/work/work-stage.css`（消除双头四臂半透明重影与结算右缘留白）——**请在保留上述全部修复代码的基础上增量接入语音驱动（`audioLevel?: number` 可选参数），切勿把嘴眼或兼职动画改回旧版 `mix()` 透明交叉淡化！**
> - 严禁用读图工具打开 `public/assets/ui/main_menu_bg.png`（`2.02 MB`）与 `docs/design_proposal.pdf`（`4.55 MB`）。

---

## 一、已入库 69 条零额度本地语音资产清单（`public/assets/voice/*.mp3`）

所有音频均为 `64kbps` 高清净噪 MP3（单条 `15 KB ~ 72 KB`，总包 `2.86 MB`），**运行时 `0ms` 本地直读、消耗 0 API 额度、无任何跨域限制**：

1. **5 章 Galgame 剧情全语音（45 条，确定性文件名映射）**：
   - 开场节点（`opening[0..3]`）：`/assets/voice/{chapterId}_open_{0..3}.mp3`
   - 分支回答（`answers[0|1].reply`）：`/assets/voice/{chapterId}_reply_{0|1}.mp3`
   - 结尾节点（`ending[0..2]`）：`/assets/voice/{chapterId}_end_{0..2}.mp3`
   - *覆盖章节*：`ch01_morning`、`ch02_desk_cocoa`、`ch03_payday_parfait`、`ch04_rainy_quilt`、`ch05_starlight_promise`（共 `5 × 9 = 45` 条，100% 逐句对应 `storyChapters.ts`）。
2. **4 份兼职结算专属台词（4 条）**：
   - `/assets/voice/job_aquarium_proofread.mp3`
   - `/assets/voice/job_jellyfish_radio.mp3`
   - `/assets/voice/job_seabed_illust.mp3`
   - `/assets/voice/job_tide_patisserie.mp3`
3. **8 句主标题页摸头互动语音（8 条）**：
   - 普通摸头问候（严格对应 `petFeedback.ts` 中 `greetings[0..6]` 的原始下标）：`/assets/voice/title_greet_{0..6}.mp3`
   - 连续摸头害羞彩蛋（对应 `shyGreeting`）：`/assets/voice/title_shy.mp3`
4. **12 条自由 AI 聊天 & 局内互动「零额度情绪短语音（Voice Bark）」**：
   - 开心：`/assets/voice/bark_happy_0.mp3`、`bark_happy_1.mp3`
   - 轻笑/受夸：`/assets/voice/bark_laugh_0.mp3`、`bark_laugh_1.mp3`
   - 日常倾听：`/assets/voice/bark_normal_0.mp3`、`bark_normal_1.mp3`
   - 害羞：`/assets/voice/bark_shy_0.mp3`、`bark_shy_1.mp3`
   - 惊讶：`/assets/voice/bark_surprised_0.mp3`
   - 困倦：`/assets/voice/bark_sleepy_0.mp3`
   - 投喂吃点心：`/assets/voice/bark_eat_0.mp3`
   - 局内摸头撒娇：`/assets/voice/bark_pet_0.mp3`

---

## 二、统一语音播放器与声波能量包络（`src/engine/audio/voicePlayer.ts` + `soundManager.ts`）

1. **独立语音音轨与音量控制（`voiceVolume`）**：
   - 在 `soundManager`（及 `AudioSettings` / 系统设置）中新增独立 **`voiceVolume`（角色语音音量，默认 `0.88`，跟随全局 `muted` 静音开关，持久化至 `localStorage`）**，并在播放语音期间将 BGM 柔和闪避压低 `25%`（Audio Ducking，语音结束后 `400ms` 恢复），让人声清晰温润。
2. **单实例切断规则（Galgame 标准防叠音）**：
   - 同一时刻全局只允许播放 **1 条角色语音**！玩家点击下一句、快进、关闭面板或切换场景时，立即停止/快速 `40ms` 淡出上一句，绝不允许两条语音叠在一起同时说话。
3. **实时声波 RMS 口型能量读取（零重影接入 `LivePortrait`）**：
   - 通过 Web Audio `AnalyserNode`（若浏览器尚未解锁 AudioContext 或解码受限则优雅回退至 `<audio>` 播放状态 + 原有音节包络）实时计算当前语音归一化能量 `voiceLevel ∈ [0, 1]`；
   - 当 `StoryStage` 正在播放本句语音时：
     - 即使打字机文字已经提前显示完毕（例如玩家按了一下跳过打字机看全句文字），**只要本句语音还在播放，大肥鱼的嘴巴就继续跟随真实语音波形 `voiceLevel` 自然张合（驱动现有的 `0 / 1 / 2` 赛璐璐三态口型），直到语音播完瞬间干净利落地闭嘴微笑**！

---

## 三、四大场景语音交互规范

### 3.1 Galgame 剧情全语音演出（`StoryStage.tsx`）
1. **逐句自动配音**：每进入一句台词（含分支选择后的 `reply` 与读档恢复到的当前句），自动播放对应的 `/assets/voice/{chapterId}_{part}_{idx}.mp3`。
2. **对话框新增「🔊 重听语音」按钮**：在角色名牌右侧或右上快捷栏旁提供一个精致小巧的奶油糖果小喇叭按钮（`aria-label="重听本句语音"`，播放中显示灵动声波小跳柱），玩家随时可重听当前这句台词。
3. **智能 `AUTO` 自动推进对齐语音**：开启「自动」模式时，若当前句有语音在播，**必须等待语音自然播放完毕 + `420ms` 呼吸停顿后再自动进入下一句**（静音或无音频时保持原文字时长逻辑），彻底告别“话才说一半就被强制翻页”！

### 3.2 兼职结算与标题摸头语音（`WorkStageModal.tsx` + `LivingIllustration.tsx` + `Cabin.tsx`）
1. **兼职结算**：进入结算手账笺（`result` 出现、火漆盖章后约 `220ms`），自动温柔念出本份兼职的完成台词 `/assets/voice/job_{work.id}.mp3`，并在结算台词框旁附一个小喇叭重听图标。
2. **标题页摸头**：点击主标题页大肥鱼触发问候气泡时，同步播放对应的 `/assets/voice/title_greet_{idx}.mp3`（害羞彩蛋播 `/assets/voice/title_shy.mp3`）。
3. **局内房间投喂与摸头**：在房间里成功喂大肥鱼吃零食时轻播 `bark_eat_0.mp3`；在房间里点击大肥鱼互动撒娇时轻播 `bark_pet_0.mp3` / `bark_happy_*`。

### 3.3 自由 AI 聊天「零额度情绪短语音 + 按需点播」（`CompanionPanels.tsx` + `vite.config.ts`）
为了 **100% 保护玩家的云端 TTS 额度，绝不在后台自动消耗一分钱 API 额度**：
1. **默认零额度 Voice Bark 回应（开箱即用、永久免费）**：
   - 当局内 `ChatPanel` 收到大肥鱼的新一条 AI（或离线陪伴）回复时，根据回复文本/工具情绪匹配（例如含 `哈哈/嘿嘿/开心` → `bark_laugh_*`，含 `谢谢/好呀/棒` → `bark_happy_*`，含 `害羞/唔` → `bark_shy_*`，含 `困/晚安/睡` → `bark_sleepy_0`，含 `？！/哇` → `bark_surprised_0`，其余日常 → `bark_normal_*`），自动播放 1 条本地 `1~2s` 情绪短语音！
2. **可选「🔊 念出整句」按需点播按钮（不点绝不调接口 + 内存缓存防重复扣费）**：
   - 在「系统设置 → 语音/AI」中提供可选的 **在线语音合成（Fish Audio TTS）配置项**（开关默认关闭，可填 API Key、模型默认 `s2.1-pro-free`、声线 ID 默认 `79b9954c15f24deeab2319ec5f44f3b0`）；
   - 在 `vite.config.ts` 的 `server.proxy` 与 `preview.proxy` 中配置同源转发代理 `/api/fish-tts` → `https://api.fish.audio/v1/tts`（自动透传 `Authorization` 与 `model` 请求头，完美解决浏览器 `OPTIONS 404` CORS 拦截！）；
   - 当玩家填写了 TTS Key 时，每条 AI 回复气泡右下角显示一枚小巧的 **「🔊 朗读」按钮**——**只有玩家主动点击该按钮时**才发起单句合成（单次上限 120 字，且合成后的 `Blob URL` 按文本哈希缓存在内存中，同一句反复点重听 **0 重复请求**！）。

---

## 四、测试与自验收要求

1. **完整性与单测核验**：
   - 新增 `tests/voicePack.test.ts`：遍历 `storyChapters` 全部 45 句、`jobCatalog` 全部 4 句、`petFeedback` 全部 8 句及 12 条 `bark_*`，断言 `public/assets/voice/` 下 **69 个 `.mp3` 文件 100% 存在且文件头有效（非空）**；
   - 测试语音单实例切断、静音联动、`AUTO` 等待语音结束推进，以及自由聊天「未点击朗读按钮时 `fetch('/api/fish-tts')` 调用次数严格为 `0`」与点击后同句缓存命中不二次请求；
   - 保持现有全部 20 个测试文件与我方刚修复的立绘/兼职动画单测 100% 全绿通过。
2. **Playwright 实机验收（截图均 `< 350 KB` JPG）**：
   - 更新 `docs/qa/playtest-galgame-dialogue.jpg`（展示新增重听语音小喇叭按钮 + 修复后的自然立绘嘴眼）、`docs/qa/playtest-work-stamp.jpg`（核验修复右缘留白后的满屏结算画面 + 台词语音小喇叭）及聊天/语音设置截图，输出 `docs/qa/v34-acceptance.json`。
