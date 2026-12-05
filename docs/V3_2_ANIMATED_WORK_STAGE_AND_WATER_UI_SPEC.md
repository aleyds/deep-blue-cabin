# 《大肥鱼的深蓝小屋》V3.2 兼职真·动态剧场与全屏去卡片化水镜审美重塑规范

> **文档定位**：V3.2 兼职 `WorkStageCanvas`（A↔B 双帧动作循环 + WebGL2 `28×16` 局部软骨骼 + 全屏无框舞台）已验收通过！**🔥 最新 V3.3 已将 UI 视觉层从“半透明毛玻璃”全面升级为「蓝鲸女仆绘本手账 × 搪瓷糖果风 + 左画右笺不糊脸结算 + 5 大养成微特效」，请保留本规范的 `WorkStageCanvas` 动画渲染器，UI 样式与结算交互统一以最新的 [V3_3_STORYBOOK_UI_AND_JUICE_VFX_SPEC.md](./V3_3_STORYBOOK_UI_AND_JUICE_VFX_SPEC.md) 为准！**

> [!CAUTION]
> **🚨 AI 读图防崩溃硬性红线（单图 `< 1 MB` 限制继续严格执行！）**
> - 严禁用读图工具打开 `public/assets/ui/main_menu_bg.png`（`2.02 MB`）与 `docs/design_proposal.pdf`（`4.55 MB`）。
> - **V3.2 新增入库运行资产（已做亚像素背景配准锁死，直接通过字符串路径引用，禁止修改覆盖）**：
>   - 每份兼职现均拥有 **帧 A（专注起始态）+ 帧 B（动作/表情差分态）** 共 8 张 `1672×941` 高清 WebP（单张 `241 KB ~ 304 KB`，两帧之间背景书架、窗户、桌面摆件 **100% 像素静止对齐**，仅大肥鱼自身做动作与表情变化！）：
>     1. 海洋馆图鉴校对：`/assets/jobs/job_aquarium_proofread.webp`（帧 A：睁眼举放大镜看图鉴） ↔ `/assets/jobs/job_aquarium_proofread_b.webp`（帧 B：眯眼 `^ ^` 微笑落羽毛笔写批注）
>     2. 水母助眠电台代班：`/assets/jobs/job_jellyfish_radio.webp`（帧 A：捧稿轻声播音） ↔ `/assets/jobs/job_jellyfish_radio_b.webp`（帧 B：抬手轻扶蓝鲸耳机幸福闭眼哼唱）
>     3. 深海绘本插画约稿：`/assets/jobs/job_seabed_illust.webp`（帧 A：执画笔点亮星空） ↔ `/assets/jobs/job_seabed_illust_b.webp`（帧 B：抬笔后仰开心露小虎牙端详画作）
>     4. 潮汐甜品屋试吃报告：`/assets/jobs/job_tide_patisserie.webp`（帧 A：举小勺张嘴喂泡芙） ↔ `/assets/jobs/job_tide_patisserie_b.webp`（帧 B：空勺停在脸旁、鼓起粉腮 `^w^` 幸福嚼嚼）
> - **可安全读取的双帧对比预览图**：`docs/v3_previews/jobs_ab_animation_preview.jpg`（`296 KB`）。
> - **Playwright 验收截图**：统一保存为 `JPEG (quality: 80, < 350 KB)`。

---

## 一、核心重塑 1：让兼职画面真正“鲜活小动起来”（A↔B 动作帧循环 + WebGL2 局部软骨骼）

### 1.1 彻底废弃旧版偷懒做法
- **立即删除** `work-stage.css` 中给整张图加 `translateY(-4px)` 的 `.work-bop`（禁止让背景里的书架、窗户、甜点台跟着人物像硬纸板一样上下乱抖！）；
- **立即删除** 用纯文本字符 `✓` / 普通字体符号直出乱飘的粗糙粒子（之前甚至有生硬的 `✓` 字叠在大肥鱼尾巴上！）。

### 1.2 标准实现方案：WebGL2 局部软骨骼双帧剧场渲染器（`src/ui/work/WorkStageCanvas.tsx`）
参考 `StoryStage` 中 `portraitMesh.ts` 的成熟做法，为 `1672×941` 兼职画卷建立 **`28×16` WebGL2 平面网格渲染器**（当 `prefers-reduced-motion: reduce` 或无 WebGL2 时自动回退为双层 `<img>` `opacity` 柔和交替，确保双保险稳健）：

1. **A ↔ B 双关键帧《火山的女儿》式工作节拍切换（Action Loop）**：
   - 在 `4.6s` 演出期内，按轻快治愈的工作节拍（周期约 `1.15s`）计算动作混合权重 `actionMix ∈ [0, 1]`：
     - 每个周期前 `52%` 停留在专注态 **`frameA`**，随后经 `130ms` 柔顺过渡（`smoothstep`）切入动作态 **`frameB`**（写字 / 扶耳机哼唱 / 抬笔得意笑 / 鼓腮嚼泡芙）保持约 `36%` 周期，再经 `130ms` 柔顺回到 `frameA`！
   - 当进度达到 `100%` 进入结算阶段时，`actionMix` 平滑定格在 `1.0`（即定格在大肥鱼最开心满足的 **`frameB`** 笑颜上作为结算背景！）。
2. **局部区域软骨骼微动（背景 100% 稳如泰山，仅角色与尾巴鲜活律动！）**：
   - 在 Vertex Shader 中对顶向下归一化坐标 `p = vec2(uv.x, 1.0 - uv.y)` 严格加边缘与背景保护遮罩：
     - **角色上半身工作呼吸与轻快微点律动**：限定在中央角色椭圆区 `u ∈ [0.34, 0.78], v ∈ [0.06, 0.86]`（四周羽化衰减至 `0`），施加柔和呼吸伸缩与随工作节拍的轻巧微晃（`dy = -2.4px * sin(clock * 2.75)`, `dx = 1.6px * sin(clock * 1.4)`）；
     - **双侧鳍耳轻扇**：左鳍耳 `(u ∈ [0.35, 0.48], v ∈ [0.24, 0.46])` 与右鳍耳 `(u ∈ [0.64, 0.79], v ∈ [0.18, 0.42])` 带相位差柔和微扇 `±2.2px`；
     - **右下角小蓝鲸尾巴独立欢快摇摆**：4 张兼职图的大肥鱼小蓝鲸尾巴均位于右下区域 `(u ∈ [0.78, 0.98], v ∈ [0.40, 0.88])`，围绕尾根枢轴 `(0.84, 0.80)` 做 `±3.8°` 的正弦摇尾摆动！
   - 视觉效果：**书架、水母缸、画架和甜点柜稳稳当当丝毫不动，只有画面里的大肥鱼一边欢快摇着蓝鲸尾巴、扇着鳍耳，一边做出看书↔写字、喂勺↔鼓腮嚼嚼的鲜活 Q 版循环动画**！
3. **光学柔焦星尘与气泡粒子（Canvas / CSS 光晕，拒绝文字字符）**：
   - 仅绘制半透明径向渐变柔光圆斑（Bokeh 微光水泡）、纤细四角星芒（SVG/Canvas 几何星芒）与柔和流光微粒，严禁渲染 `✓` 等生硬系统文字。

---

## 二、核心重塑 2：彻底去卡片化！全屏无框水镜舞台 + 通透星光结算面板

### 2.1 兼职演出阶段：拆掉 `780px` 带深色顶栏的老式弹窗框（Full-Screen Borderless Stage）
对比 `playtest-work-vignette.jpg` 与 `StoryStage` 的 CG 模式，**彻底移除居中 `780px` 的 `.work-theatre` 卡片盒子与顶部深铁青横条 `.work-stage-head`**，改为与全屏 CG 演出完全统一的**无框全屏沉浸画卷舞台**：
1. **画卷铺满全屏**：
   - 桌面横屏下，`WorkStageCanvas` 直接 `position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover` 铺满整个视口（带极轻柔 `scale 1.0 -> 1.025` 呼吸感），四周加一层极淡的海蓝柔光暗角，**彻底消灭弹窗外大片死气沉沉的灰蓝空底**！
   - 竖屏/窄屏（`@media (max-aspect-ratio: 4/3)`）下：底层铺同源放大模糊氛围层（`filter: blur(22px) brightness(0.72)`），中景展示完整无裁切圆润光影画卷，确保人物与桌面道具完整入镜。
2. **悬浮水镜轻胶囊 UI（与 Galgame 界面同源美学）**：
   - **左上角**：悬浮一枚精致半透明水镜胶囊铭牌 `🌊 海洋馆图鉴校对`（无整行背景横条！）；
   - **右上角**：悬浮一枚轻灵通透的水镜胶囊按钮 `⏩ 快进结算`；
   - **正上方（大成功触发时）**：绽放柔和星芒的半透明流光胶囊 `✦ 灵感大爆发 · 报酬 +25%`；
   - **底部居中**：悬浮一条与 `StoryStage` 对话框视觉一脉相承的 **通透深海水镜实况条**（最大宽度 `760px`，`border-radius: 26px`，`background: linear-gradient(115deg, rgba(28, 52, 86, 0.64), rgba(52, 86, 126, 0.50))` + `backdrop-filter: blur(18px) saturate(1.22)` + `1px solid rgba(228, 245, 255, 0.65)`），优雅展示当前工作实况小台词与海盐流光进度条。

### 2.2 兼职结算阶段：彻底废除“180px 截头图 + 实心米黄外卖小票方卡”！
观察 `playtest-work-stamp.jpg`：把原画压成 `180px` 截掉大肥鱼半张脸、底下塞一大块实心米黄色直角纸片的设计必须**彻底推翻重做**：
1. **原画保持全屏完整不裁切！**
   - 进入结算（`is-settled`）时，**底层全屏兼职画卷保持 100% 全屏尺寸不缩放、不截头**（定格在开心的 `Frame B` 笑脸），仅在画卷上方平滑浮起一层温柔的光学浅景深星雾遮罩（`backdrop-filter: blur(7px) saturate(1.12); background: radial-gradient(circle at 50% 45%, rgba(20, 40, 72, 0.28), rgba(12, 26, 52, 0.58))`），大肥鱼开心的笑脸在柔焦背景中依然温润可见！
2. **居中悬浮「深海水镜浮光结算徽章面板」（Water-Mirror Floating Glass Plaque）**：
   - 采用与主菜单 Hero 胶囊 / 水镜对话框完全统一的**半透明冰海毛玻璃质感**（最大宽度 `520px`，大圆角 `30px`，`background: linear-gradient(135deg, rgba(38, 68, 112, 0.62), rgba(24, 46, 82, 0.70))` + `backdrop-filter: blur(22px) saturate(1.3)` + `border: 1.5px solid rgba(226, 244, 255, 0.62)` + `box-shadow: inset 0 1px 0 rgba(255,255,255,0.38), 0 22px 64px rgba(10, 24, 52, 0.42)`，文字为清透冰白 `#f4faff` 与暖星金 `#ffe49e`，**严禁使用实心米黄底色与深灰呆板虚线**！）；
   - 右上角盖落的 **深海蓝鲸水纹印章（`WhaleSeal`）** 改为晶莹半透明发光冰海蓝水纹章（大成功时为璀璨星芒金发光章，`text-shadow` 与柔和外发光），保留 `scale(2.1) -> 1.0` 的清脆弹性盖章动效；
   - 底部居中或偏右放置一枚圆润水镜流光主按钮 `收下报酬 ✦`。

### 2.3 顺手统一优化 `SaveLoadModal`（水镜记忆簿去实心铁板感）
- 当前 `src/ui/title/save-load.css` 第 1 行使用了几乎完全不透明的 `#426789f5 / #2d4567f8`（`96%` 不透明度），显得像一块沉闷的实心蓝灰铁板；
- 请同步将其调优为真正的**通透深海水镜毛玻璃**（`background: linear-gradient(135deg, rgba(38, 66, 108, 0.64), rgba(24, 44, 78, 0.70)); backdrop-filter: blur(22px) saturate(1.28); -webkit-backdrop-filter: blur(22px) saturate(1.28); border: 1.5px solid rgba(224, 243, 255, 0.58)`），让底下柔和虚化的 3D 暖木小屋光影隐约透上来，实现全游戏 UI 审美的 100% 呼吸统一！

---

## 三、测试与自检交付要求（Definition of Done）

1. **工程与测试验证**：
   - 新增/更新针对兼职双关键帧（`frameA` + `frameB`）加载、动作混合曲线 `actionMix` 及 WebGL2 局部网格/降级回退的单元测试；
   - 确保 `pnpm typecheck`、`pnpm test`、`pnpm build` 100% 零错误通过。
2. **Playwright 实机截图核验（`< 350 KB` `JPEG quality: 80`）**：
   - **`docs/qa/playtest-work-vignette.jpg`（重点更新核验！）**：确认已彻底拆除 `780px` 灰色弹窗框与四周灰底，兼职动态画卷全屏沉浸铺满，左上/右上/底部均为通透轻灵的水镜悬浮胶囊，且无生硬文本字符 `✓`；
   - **`docs/qa/playtest-work-stamp.jpg`（重点更新核验！）**：确认已彻底废除 `180px` 截头压扁图与实心米黄外卖小票方卡，底层保留完整全屏 `Frame B` 开心笑颜柔焦画卷，中央悬浮通透冰海蓝水镜浮光结算面板与发光蓝鲸水纹印章；
   - **`docs/qa/playtest-manual-save.jpg`（同步更新核验）**：确认「水镜记忆簿」已具备通透毛玻璃光影质感（能隐约透出底层暖木房间柔焦色彩），同时更新对应的 `-mobile.jpg` 竖屏截图验证零溢出且全程 `consoleErrors` 为 `[]`。
