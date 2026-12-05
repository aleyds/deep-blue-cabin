# 《大肥鱼的深蓝小屋》V3.3「去 AI 玻璃味」蓝鲸女仆绘本手账 × 搪瓷糖果 UI 焕新与主流养成微特效规范

> **文档定位**：针对当前全局 UI（HUD、抽屉面板、兼职结算单、Galgame 对话框、存读档记忆簿与主菜单）普遍存在的 **「深灰半透明毛玻璃 + `1px` 细白边 + 全大写英文眉标 + 平面细线图标 = 浓重 AI 网页 SaaS 仪表盘味」** 痛点，全面转向《火山的女儿》《动物森友会》《蔚蓝档案》《炼金工房》式的 **「海盐奶油绘本手账 × 藏青镶金女仆丝带 × 立体搪瓷糖果按键」** 游戏美术语言，并同步实装主流精品养成游戏的 **5 大高爽感微演出特效（Game Juice VFX）**！
>
> **严正保留基线**：V3.1 / V3.2 已通过的满屏 3D 剧情推镜、立绘三态自然口型、兼职 `WorkStageCanvas`（`28×16` WebGL2 局部软骨骼 + A↔B 双帧动作）、7 项 AI 具身工具、昼夜生活合理性、独立 `AUTO` 与手动 4 槽对话存读档逻辑 **100% 保持不回退**，所有既有 `aria-label`、`role`、`data-testid`、`data-slot`、`data-phase` 语义契约完整保留。

> [!CAUTION]
> **🚨 AI 读图防崩溃硬性红线（单图 `< 1 MB` 限制继续严格执行！）**
> - **严禁用读图工具打开**：`public/assets/ui/main_menu_bg.png`（`2.02 MB`）与 `docs/design_proposal.pdf`（`4.55 MB`）。
> - **V3.3 新增入库手绘高光透明 UI 精灵包（均已完成去白边净空抠图，单张仅 `9 KB ~ 35 KB` RGBA WebP，代码中直接通过 `/assets/ui/sprites/*.webp` 引用，禁止覆盖修改）**：
>   1. `/assets/ui/sprites/seal_whale_complete.webp`（`320×320`，`29.8 KB`）：立体浮雕海盐蓝鲸火漆蜡封章（普通委托达成盖章专用）
>   2. `/assets/ui/sprites/seal_whale_great.webp`（`320×320`，`34.2 KB`）：立体浮雕皇冠小蓝鲸鎏金红宝火漆蜡封章（灵感大爆发 / 大成功盖章专用）
>   3. `/assets/ui/sprites/icon_whale_coin.webp`（`160×160`，`9.5 KB`）：圆胖厚边高光手绘小鲸鱼金币（HUD 钱包、商店标价、兼职报酬与**抛物线飞币特效**专用）
>   4. `/assets/ui/sprites/icon_bond_heart.webp`（`160×160`，`9.8 KB`）：藏青金边蝴蝶结果冻粉心徽章（HUD 羁绊胶囊、羁绊进度条与**羁绊升级飘心特效**专用）
>   5. `/assets/ui/sprites/badge_maid_bow.webp`（`320×214`，`22.8 KB`）：大肥鱼同款藏青镶金边蓝宝石女仆蝴蝶结顶饰（抽屉/弹窗丝带铭牌、结算手账笺、Gal 角色名牌装饰专用）
>   6. `/assets/ui/sprites/cursor_mini_whale.webp`（`192×192`，`11.2 KB`）：金星喷水笑脸小蓝鲸吉祥物（Galgame 对话句末呼吸摇尾游标、空状态与轻提示角标专用）
> - **可安全读取的视觉基准预览图（均 `< 180 KB`）**：
>   - 6 枚手绘 UI 精灵双底色总览：`docs/v3_previews/ui_storybook_sprites_preview.jpg`（`92 KB`）
>   - 兼职结算「左画右笺·绝不糊脸 + 火漆盖章飞币」目标设计稿：`docs/ui_references/storybook_settlement_concept.jpg`（`171 KB`，**开写前请务必先用读图工具查看本图对齐构图与质感！**）
> - **Playwright 验收截图**：统一保存为 `JPEG (quality: 80, < 350 KB)`。

---

## 一、去“AI 网页前端味”四条铁律（全局审美总纲）

1. **废除大面积灰蓝毛玻璃（`rgba(44,68,110,.58) + blur(18px)`）与 `1px` 冷白细线框**：
   - 把原本死气沉沉的深灰蓝半透明后台面板，全面替换为有实体厚度的 **「暖奶白水彩手账纸（`#FFFDF6`）+ 海盐浅蓝立体底边（`box-shadow: 0 4px 0 #8DB4DC`）+ 内圈车缝虚线装饰（`1.5px dashed #CFE2F6`）」**。
   - 深夜模式（`.cabin[data-phase="night"]`）下，纸面柔和暖化为 **「月光暖象牙白（`#F5F2E9`）」** 配深海蓝立体底边（`#5B7BA6`），既温润护眼又绝不退回灰暗网页玻璃。
2. **清零所有假洋气 SaaS 全大写英文眉标**：
   - 删除 `WorkStageModal` 中的 `SEA BREEZE COMMISSION` 与 `DEEP BLUE · COMPLETED`；
   - 将 `TitleScreen` 主菜单按钮右侧生硬的 `CONTINUE / NEW GAME / LOAD / GALLERY / SETTINGS` 替换为温暖治愈的中文小签（`继续旅程` / `初入小屋` / `水镜手账` / `0/5 珍藏` / `偏好与AI`），保留全部 `aria-label` 不变。
3. **藏青镶金女仆丝带顶栏（Maid Ribbon Header）统一统领所有手账面板**：
   - 所有抽屉面板（`RoomDrawer`）、存读档弹窗（`SaveLoadModal`）、标题子面板（`TitleSubpanel`）、兼职结算单（`.work-receipt`）与剧情回顾（`.story-log`）顶部统一佩戴 **藏青镶金边女仆丝带横幅**（`linear-gradient(135deg, #243E73, #365A9E)`，`2px solid #F3C96B` 金线描边，`0 3px 0 #182B52` 立体底座），左侧镶嵌手绘女仆蝴蝶结 `/assets/ui/sprites/badge_maid_bow.webp`。
4. **所有可点击主次按钮升级为「物理厚底 + 左上白色高光豆」的Ｑ弹果冻/搪瓷按键**：
   - 主行动按钮采用海盐晴空蓝糖果渐变（`linear-gradient(180deg, #63B8F6, #3D93DE)`）或暖蜜金糖果渐变，带 `2px solid #FFFFFF` 内圈亮边、`0 4px 0 #2667A8` 实色立体底唇与左上角椭圆高光点；
   - `:hover` 轻微浮起 `translateY(-2px)` 并扫过斜向流光；`:active` 真实下沉 `translateY(3px)` 并将底唇压缩至 `0 1px 0`！

---

## 二、核心视觉重塑分模块规范

### 2.1 全局绘本手账色彩与材质变量（`src/ui/cabin.css`）
在 `:root` 中建立统一的绘本手账与糖果按键设计令牌（替代原 `--glass-*` 灰玻璃主基调）：
- `--paper-bg: linear-gradient(180deg, #FFFDF7 0%, #F6FAFF 100%)`（深夜 `[data-phase="night"]` 下为 `linear-gradient(180deg, #F6F3EA 0%, #EAEFF8 100%)`）
- `--paper-border: 2.5px solid #B6D4F0`
- `--paper-lip: 0 4px 0 #8BB3DA, 0 14px 32px rgba(20, 42, 78, 0.18)`
- `--ink-primary: #21395C`（主深藏青墨水字，清晰温润、零白字刺眼阴影）
- `--ink-secondary: #5B7599`（辅助灰蓝墨水字）
- `--ribbon-bg: linear-gradient(135deg, #233D72 0%, #365A9E 100%)`
- `--ribbon-gold: #F3C96B`
- `--candy-blue-bg: linear-gradient(180deg, #65BAF7 0%, #3E94DF 100%)`
- `--candy-blue-lip: #2666A6`
- `--candy-pink-bg: linear-gradient(180deg, #FF9EBB 0%, #F0749B 100%)`
- `--candy-gold-bg: linear-gradient(180deg, #FFD670 0%, #F2A93B 100%)`
- `.toast` 轻提示条同步改为**暖奶油贴纸胶囊**（左侧带小巧的 `/assets/ui/sprites/cursor_mini_whale.webp` `22×22` 图标，深藏青文字 `#21395C`，带果冻弹入动画）。

### 2.2 兼职结算「左画右笺、绝不糊脸」构图重塑（`WorkStageModal.tsx` + `work-stage.css`）
严格对照目标概念稿 `docs/ui_references/storybook_settlement_concept.jpg` 执行：
1. **彻底取消糊脸毛玻璃，桌面端丝滑左推镜留出右侧手账位**：
   - **删除** `.work-stage.is-settled .work-stage-shade` 上的 `backdrop-filter: blur(7px)`！结算时底层大肥鱼的 `Frame B` 笑颜原画必须保持 **100% 清晰锐利不打码**！
   - 桌面宽屏（`min-width: 860px`）进入 `.is-settled` 时，`.work-stage-art` 通过 `transition: transform .52s cubic-bezier(.22,.84,.26,1)` 平滑左移推镜：`transform: scale(1.14) translateX(-10.5%)`（`scale(1.14)` 预留充足出血位，绝不露边），让大肥鱼完整的笑脸、金丝眼镜、羽毛笔、蓝鲸耳机或泡芙稳稳落在**屏幕左侧 `0% ~ 58%` 黄金视觉区**！`.work-stage-shade` 仅在最右侧卡片背后铺一层极柔和的暖海蓝侧向暗角（`linear-gradient(90deg, transparent 54%, rgba(18,36,68,.38) 100%)`）。
   - 竖屏移动端（`max-width: 859px`）进入 `.is-settled` 时，上方 `42%` 区域清晰完整展示无模糊的 `Frame B` 大肥鱼笑脸原画，下方 `58%` 停靠奶油委托手账卡，同样绝不糊脸盖章。
2. **右侧「海风委托手账笺」（`.work-receipt`，保留 `aria-label="海风委托结算单"`）**：
   - 桌面端定位在右侧：`position: absolute; right: clamp(22px, 3.4vw, 46px); top: 50%; transform: translateY(-50%); width: min(440px, 40vw)`；
   - 卡片主体采用暖奶白水彩纸 `--paper-bg` + `3px solid #B6D4F0` + `0 6px 0 #8BB3DA` 立体纸厚底边 + 内圈 `2px dashed #CFE2F6` 车缝虚线装饰；
   - 顶部骑跨 **藏青镶金女仆丝带横幅**（左侧贴 `badge_maid_bow.webp`，主标题「海风委托手账笺」或「海风委托结算单」，副标题显示 `{job.name} · 今日出勤记录`，**彻底移除 `SEA BREEZE COMMISSION`**）；
   - 金币报酬区：暖米金票券底框（`#FFF5D8`，描边 `#F2CE84`），左侧展示手绘高光鲸鱼金币 `<img src="/assets/ui/sprites/icon_whale_coin.webp" alt="" />`（`42×42`），琥珀金大字滚动跳出 `+{count.coins}`；
   - 右上盖章区（`WhaleSeal`）：直接渲染手绘立体火漆蜡封章图片（普通达成用 `/assets/ui/sprites/seal_whale_complete.webp`，`greatSuccess` 用 `/assets/ui/sprites/seal_whale_great.webp`，尺寸约 `108×108`，微倾 `-10deg`，下方配精致小胶囊签「委托达成」/「超完美达成！」，移除 `DEEP BLUE · COMPLETED`）；
   - 羁绊经验条：左侧配手绘果冻粉心 `<img src="/assets/ui/sprites/icon_bond_heart.webp" alt="" />`（`26×26`），右侧樱粉胶囊 `Lv.{result.levelAfter}`，进度条改为带白色高光条与末端四角金星游标的 **14px 糖果果冻进度槽**；
   - 大肥鱼台词签：浅海盐水彩便签底（`#F2F8FF`），深藏青清晰字；
   - 底部「收下报酬」按钮：立体晴空蓝糖果大按钮（配 `icon_bond_heart.webp` 小图标），拥有 `0 5px 0 #2666A6` 物理厚底与高光豆！
3. **兼职演出期悬浮件同步绘本化**：
   - 左上角标题胶囊（`.work-stage-head h2`）、右上角「快进结算」（`.work-skip`）与底部实况字幕条（`.work-live-caption`）同步改为温润奶白海盐搪瓷胶囊（左上角嵌小号 `badge_maid_bow.webp`），告别灰黑毛玻璃。

### 2.3 局内房间 HUD、抽屉面板与建造丝带焕新（`RoomHud.tsx`、`room-hud.css`、`room-panels.css`、`work.css`、`build.css`）
1. **左上天气时钟、右上圆形工具键、左下大肥鱼档案卡、右下需求卡与 6 枚操作坞按钮**：
   - 全面换上 **暖奶白海盐搪瓷底（`rgba(255, 253, 246, 0.94)`）+ `#B7D5F1` 描边 + `0 3px 0 #8BB3DA` 立体小厚底 + 深藏青墨水字 `#21395C`**；
   - 左下档案卡（`.profile`）：金币数值旁换用真实手绘小鲸鱼金币 `/assets/ui/sprites/icon_whale_coin.webp`（`18×18`）并标记 `data-hud="coins"`（供飞币特效精准锁定终点！）；羁绊按钮（`.hud-bond`）左侧换用 `/assets/ui/sprites/icon_bond_heart.webp`（`18×18`）并标记 `data-hud="bond"`，采用樱粉糖果立体小胶囊；
   - 右下 4 项需求条（精力/饱食/陪伴/心情）：进度槽加高至 `10px`，带内凹浅蓝奶油槽底与顶部白色果冻高光亮线；
   - 右下 6 枚操作坞按钮（建造/商店/背包/兼职/专注/聊天）：做成圆润可爱的 **马卡龙糖果色块小方垫**（各自拥有柔和的暖杏、海盐蓝、薄荷绿、蜂蜜黄、薰衣草、樱花粉圆底图标托盘与 `0 4px 0 #8BB3DA` 物理按压厚底，激活态 `aria-pressed="true"` 切换为晴空蓝立体糖果面）。
2. **右侧绘本手账抽屉（`RoomDrawer`：商店 / 背包 / 兼职 / 羁绊 / 专注 / 聊天 / 设置）与建造底栏（`BuildRibbon`）**：
   - 抽屉入场带轻微绘本明信片翻落动效（`translateY(14px) rotate(-0.8deg) scale(0.97) → none`）；
   - 抽屉头部 `.drawer-header` 升级为 **藏青镶金女仆丝带顶栏**（左侧配 `badge_maid_bow.webp` `40×27` 徽章，标题暖白字 `#FFF9EC`，右侧关闭键为圆润奶白糖果圆钮）；
   - 商店与背包商品卡（`.item-card`）、兼职条目卡（`.job-entry`）改为 **暖白拍立得小画片**（`#FFFFFF` 底 + `#D5E6F7` 描边 + `0 3px 0 #BFD6EE` 轻厚底），价格与金币报酬统一展示手绘 `icon_whale_coin.webp`！
   - 聊天面板（`ChatPanel`）：大肥鱼回复气泡为奶白蓝边绘本便签（`#FFFFFF`），玩家气泡为晴空蓝糖果气泡（`#4A9EE8` 白字），AI 工具执行回执胶囊保留清爽薄荷绿贴纸质感。

### 2.4 Galgame 剧情舞台与记忆簿/主标题页同步去玻璃味（`story.css`、`StoryStage.tsx`、`save-load.css`、`memory.css`、`title.css`）
1. **Galgame 对话框（`.story-dialogue`）与选项签（`.story-choices`）**：
   - 对话框主体告别深灰蓝毛玻璃，升级为 **「海盐奶油镶金边女仆绘本对话匣」**（`linear-gradient(180deg, rgba(255,253,247,.95), rgba(244,250,255,.95))`，外框 `2.5px solid #9EC5EA`，内嵌 `1.5px dashed #CFE2F6` 蕾丝车缝线，底部 `0 6px 0 #7CA8D4, 0 16px 36px rgba(18,38,72,.24)`，台词采用清晰温润的深藏青色 `#1E3557`，字号 `19px` 极易阅读！注：`.story-climax` 全屏事件 CG 高潮态可保持 `0.90` 柔白通透度）；
   - 左上角色名牌（`.story-name`）升级为微翘 `-1.5deg` 的 **藏青镶金女仆丝带名牌**，左侧缀 `badge_maid_bow.webp`（`38×25`），暖白金字写 `大肥鱼 · DeepSeek`；
   - 右下角句末推进按钮（`.story-next`）：当本句打字完成（`complete === true`）时，内部展示上下轻盈呼吸摇尾的 **手绘小蓝鲸游标 `/assets/ui/sprites/cursor_mini_whale.webp`**（带 `story-whale-bob` 动画），比冷冰冰的 `>` 箭头可爱十倍！
   - 分支选项按钮（`.story-choices button`）与右上快捷胶囊（`自动 / 存档 / 读档 / 回顾 / 赏图 / 跳过本章`）统一换上奶油搪瓷立体厚底按键质感。
2. **水镜手账弹窗（`SaveLoadModal` + `MemorySlots`）与主标题页（`TitleScreen`）**：
   - `SaveLoadModal` 与 `TitleSubpanel` 同步采用绘本手账纸底 + 藏青镶金丝带顶栏；记忆槽行（`.memory-row`）改为拍立得相纸插槽风格（`AUTO · 自动记忆` 带薄荷金星邮戳边，手动槽 `01~04` 带相纸白框缩略图与手绘 `icon_whale_coin.webp` / `icon_bond_heart.webp` 徽章）；
   - 主标题页左侧菜单：主按钮（`.title-primary`）升级为 **藏青皇家蓝 × 晴空蓝镶金立体糖果主铭牌**（左侧点缀 `badge_maid_bow.webp` 或高光星标，`0 5px 0 #1E3F73` 厚底），次级按钮（`.title-secondary`）升级为 **暖奶白海盐搪瓷长胶囊**（深藏青字 `#21395C` + 中文治愈副签 + `0 4px 0 #8BB3DA` 立体底边），瞬间与右侧阳光卧室原画及顶部手绘 Logo 融为一体！

---

## 三、主流养成游戏 5 大高爽感微特效系统（`src/ui/effects/UiJuiceLayer.tsx` + `arranger.ts`）

新建轻量级、零阻塞的全局 UI 演出特效层 `src/ui/effects/UiJuiceLayer.tsx`（及配套事件总线 `src/ui/effects/uiJuice.ts`，挂载于 `Cabin.tsx` 顶层，`pointer-events: none; z-index: 40`），并在 `prefers-reduced-motion: reduce` 下自动简化为温和无闪烁过渡：

### 3.1 特效 1：立体火漆蜡封「重压盖章 + 纸面微震 + 星尘冲击波」
- **触发时机**：兼职进入结算态（`result` 生成后约 `160ms`）。
- **视觉编排**：
  1. `WhaleSeal` 火漆章从 `scale(2.35) rotate(-24deg)`、`opacity: 0` 沿弹簧曲线 `cubic-bezier(0.22, 1.38, 0.36, 1)`（`340ms`）重重盖落在手账笺右上角，定格于 `scale(1) rotate(-10deg)`；
  2. 触纸瞬间（`+210ms`），整张 `.work-receipt` 产生一次真实的 **`2.5px` 纸面受压微震回弹**（`140ms`）；
  3. 蜡封四周同步炸开 **1 圈金色/海盐色扩散冲击波光环**（`scale(0.45 → 1.7)` 消散）与 **8~10 枚手绘四角星芒粒子**；
  4. 同步播放新增合成音效 `soundManager.play('stamp')`（温润低频纸面闷响 `135Hz→68Hz` 叠加清脆水晶铃音）。

### 3.2 特效 2：手绘鲸鱼金币「贝塞尔抛物线飞入钱包 + 滚字跳动 + 钱包Ｑ弹闪光」
- **触发时机**：
  - 兼职结算点击 **「收下报酬」** 按钮时（在关闭结算舞台瞬间，从点击坐标/报酬框发射 `8` 枚 `/assets/ui/sprites/icon_whale_coin.webp` 飞向左下角 HUD `[data-hud="coins"]`！注：`store.closeWork()` 正常立即执行切回房间或触发新章节，飞币层独立浮于 `UiJuiceLayer` 上空完成 `620ms` 飞行，绝不卡死或延迟状态机！）；
  - 番茄专注自然完成获得金币时（从屏幕中央发射 `6` 枚飞币至 `[data-hud="coins"]`）；
  - 商店购买零食/家具成功时（在所点购买按钮处向上轻快弹出 `2` 枚小金币高光星花 + `-价格` 漂浮小字）。
- **视觉与音效编排**：
  - 每枚飞币（`28×28`）带微自转与星点拖尾，间隔 `45ms` 沿二次贝塞尔弧线飞抵 `[data-hud="coins"]`（若此时进入全屏剧情 `[data-hud="coins"]` 不可见，则优雅向上散开化作金星消散）；
  - 首枚与末枚金币命中钱包时，`[data-hud="coins"]` 触发 `.is-bouncing` 动画（`scale(1 → 1.24 → 0.94 → 1)` + 金色外发光脉冲），并播放清脆递增钢片琴叮当声 `soundManager.play('coin')`。

### 3.3 特效 3：羁绊升级「马卡龙彩带礼花 + 丝带果冻爱心升腾 + 顶栏珠光扫光」
- **触发时机**：兼职结算 `result.levelAfter > result.levelBefore`，或局内投喂/聊天使 `bondLevel(xp)` 提升时。
- **视觉与音效编排**：
  - `UiJuiceLayer` 在羁绊区/屏幕中上部洒下 **18~24 片海盐蓝、珊瑚粉、奶油金马卡龙小彩带（Confetti）** 随微风摇摆飘落（`1.4s`），同时升起 `5` 枚柔和放大的 `/assets/ui/sprites/icon_bond_heart.webp` 果冻爱心；
  - 藏青镶金女仆丝带顶栏扫过一道斜向珍珠金流光（`ribbon-sheen`）；
  - 播放欢快明亮的大九和弦琶音礼花音效 `soundManager.play('levelup')`。

### 3.4 特效 4：全局糖果按钮「按压星芒水泡微爆裂（Tap Sparkle Pop）」
- **触发时机**：玩家点击主菜单按钮、HUD 底部 6 大操作坞按钮、商店购买/背包投喂按钮、兼职接取/收下报酬按钮、Gal 分支选项按钮时。
- **视觉编排**：在指针点击坐标处（键盘触发则取按钮中心）生成 `4~5` 粒小巧可爱的四角星与海盐小水泡（`360ms` 向四周轻弹 `16~28px` 渐隐），配合按钮自身的厚底压缩回弹，指尖手感拉满！

### 3.5 特效 5：Galgame 句末「呼吸摇尾小蓝鲸」与手账翻页入场
- 对话打字机进行中 `.story-next` 半透明静候；本句显示完毕瞬间，`/assets/ui/sprites/cursor_mini_whale.webp` 轻巧弹入并做柔和的上下浮游与轻摆尾呼吸动画，提示玩家点击下一句。

---

## 四、测试与自验收要求

1. **新增与更新单测**：
   - 验证 `uiJuice` 事件派发（盖章 `stamp`、飞币 `coinBurst`、羁绊升级 `bondLevelUp`、点击星花 `tapSparkle`）在正常模式与 `prefers-reduced-motion` 下均安全运行且自动清理 DOM/计时器、无内存泄漏；
   - 验证 `arranger.ts` 新增音效（`'stamp' | 'coin' | 'levelup'`）在 Web Audio 下正常合成无报错；
   - 确保原有 18 个测试文件全部通过（零回归）。
2. **Playwright 实机验收截图更新（统一存为 `< 350 KB` JPG，严禁生成 `>= 1 MB` 大图）**：
   - 更新 `docs/qa/playtest-work-stamp.jpg` 及 `playtest-work-stamp-mobile.jpg`（重点核验：**左侧大肥鱼 `Frame B` 笑脸 100% 清晰无模糊不挡脸** + 右侧海盐奶油委托手账笺 + 藏青镶金女仆丝带 + 立体火漆蜡封章 + 无 `SEA BREEZE COMMISSION` 英文眉标）；
   - 更新 `docs/qa/playtest-day.jpg`、`docs/qa/playtest-night.jpg`、`docs/qa/playtest-shop.jpg`、`docs/qa/playtest-work-panel.jpg`（核验局内 HUD 搪瓷胶囊、手绘金币/粉心图标与右侧绘本手账抽屉）；
   - 更新 `docs/qa/playtest-galgame-dialogue.jpg`、`docs/qa/playtest-manual-save.jpg`、`docs/qa/playtest-title.jpg`（核验绘本风 Gal 对话框 + 小蓝鲸句末游标、拍立得风记忆簿与去英文眉标的糖果风主菜单）；
   - 输出 `docs/qa/v33-acceptance.json` 汇总构建、单测、零控制台报错与各截图体积核验结果。
