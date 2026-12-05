# 《大肥鱼的深蓝小屋》AI 3D 建模实测方案书

> **目的**：用 **4 个最具代表性的“试金石资产”** 测试外部 AI 3D 建模工具或建模 Agent（混元 3D / Tripo3D / Meshy / Rodin / Blender AI 等）的实际产出效果，快速验证：**风格统一度、二次元 Q 版还原度、自动绑骨可行性与包体面数**。

---

## 0. 参考图与本地文件地址清单（可直接读取）

| 资源名称 | 用途说明 | 本地绝对路径（Windows） | 相对路径（相对本文档） |
| :--- | :--- | :--- | :--- |
| **大肥鱼正视图（已去字对齐）** | 主角 3D 多视图输入 — **Front 正面**（1024×1024 纯白底） | `D:\cpc\test\game\deep_blue_cabin\docs\character_views\dafeiyu_front.png` | `./character_views/dafeiyu_front.png` |
| **大肥鱼左侧视图（已去字对齐）** | 主角 3D 多视图输入 — **Left 左侧**（面朝左，1024×1024 纯白底） | `D:\cpc\test\game\deep_blue_cabin\docs\character_views\dafeiyu_side.png` | `./character_views/dafeiyu_side.png` |
| **大肥鱼背视图（已去字对齐）** | 主角 3D 多视图输入 — **Back 背面**（1024×1024 纯白底） | `D:\cpc\test\game\deep_blue_cabin\docs\character_views\dafeiyu_back.png` | `./character_views/dafeiyu_back.png` |
| **主角完整原画设定图（含特写）** | 眼部、蝴蝶结、围裙鲸鱼徽章、鞋袜细节参考（**勿直接整图投喂 3D 生成器**） | `D:\cpc\test\game\deep_blue_cabin\docs\character_sheet.jpg` | `./character_sheet.jpg` |
| **目标深蓝小屋实机参考图（深夜氛围）** | 深夜暖台灯/深蓝月光氛围、L型切面布局与睡眠态参考 | `D:\cpc\test\game\deep_blue_cabin\docs\room_reference.jpeg` | `./room_reference.jpeg` |
| **目标深蓝小屋实机参考图（晴昼清晨）** | 浅橡木晴昼光影、大鲸鱼床头抱枕、鲸鱼布艺挂毯、圆形鲸鱼地毯与茶几玩偶参考 | `D:\cpc\test\game\deep_blue_cabin\docs\room_reference_day.jpg` | `./room_reference_day.jpg` |
| **原设计方案书 PDF** | 完整玩法与视觉方向原文 | `D:\cpc\test\game\deep_blue_cabin\docs\design_proposal.pdf` | `./design_proposal.pdf` |

### 参考图预览

**主角三视图（已裁剪去字、去除脚底阴影并统一等高对齐）：**

![大肥鱼正视图](./character_views/dafeiyu_front.png)
![大肥鱼左侧视图](./character_views/dafeiyu_side.png)
![大肥鱼背视图](./character_views/dafeiyu_back.png)

**目标房间风格参考（深夜微光基准 + 晴昼通透基准，含大鲸鱼抱枕、鲸鱼挂毯与家具比例）：**

![目标深蓝小屋深夜参考图](./room_reference.jpeg)
![目标深蓝小屋晴昼参考图](./room_reference_day.jpg)

**主角局部细节参考（眼睛、蝴蝶结、鲸鱼徽章、鞋袜）：**

![主角完整原画设定图](./character_sheet.jpg)

---

## 一、实测前必须避开的 3 个大坑

1. **角色多视图上传槽位别放错**：
   - 使用 `dafeiyu_front.png`、`dafeiyu_side.png`、`dafeiyu_back.png` 三张裁剪好的纯白底图，**不要直接上传整张 `character_sheet.jpg`**。
   - `dafeiyu_side.png` 中大肥鱼**面朝左侧**，请放进多视图模型的 **左视图（Left View）** 槽位。
2. **家具必须按交互部件拆开生成，严禁打包生成**：
   - **书桌和椅子必须拆开**（合在一起会导致角色坐不进去，且无法独立摆放电脑）。
   - **床头柜和台灯必须拆开**（否则台灯无法发光或单独移动）。
   - **不要让 AI 生成整个房间壳体**（整间房拓扑粘连、无法自由拖拽建造，房间地板和双面墙由 Three.js 精准生成效果更干净）。
3. **统一锁定风格关键词，关闭写实材质与烘焙黑影**：
   - 全部家具统一保持 `stylized hand-painted texture, cozy miniature diorama, smooth rounded edges, soft matte finish, no baked harsh shadows`，确保风格与 `room_reference.jpeg` 一致。

---

## 二、4 个核心“试金石”建模任务清单（可直接复制使用）

### 试金石 1（最关键）：主角「大肥鱼」站立 A-Pose 角色
- **输入参考图**：
  - Front：`D:\cpc\test\game\deep_blue_cabin\docs\character_views\dafeiyu_front.png`
  - Left：`D:\cpc\test\game\deep_blue_cabin\docs\character_views\dafeiyu_side.png`
  - Back：`D:\cpc\test\game\deep_blue_cabin\docs\character_views\dafeiyu_back.png`
  - 细节补充参考：`D:\cpc\test\game\deep_blue_cabin\docs\character_sheet.jpg`
- **推荐工具**：**混元 3D（多视图还原二次元脸部最稳）** + **Tripo3D（测内置 Auto-Rig 自动绑骨走路）**
- **核心要求**：双臂保持原图微张的 **A-Pose**（严禁手臂贴紧身体），双脚自然分开站直，**头发与鲸鱼尾保持清晰分界不粘连**。

```text
[English Prompt - 推荐用于 Tripo / Meshy / Rodin]
Cute 2.5-head chibi anime whale maid girl in symmetrical A-pose, standing straight with arms slightly open away from body. Deep blue to sky blue wavy long hair with a single curved ahoge on top, white ruffled maid headband, dark blue whale fin ears with sky blue bows on both sides, big sparkling starry blue anime eyes, cheerful smile. Wearing a dark navy blue starry maid dress with golden trim, white frilly apron with a small blue whale emblem, white frilly socks and navy Mary Jane shoes. Thick smooth blue whale tail curving out cleanly from behind the dress without merging into hair. Clean game-ready 3D character, stylized hand-painted anime texture, smooth shading, flat even lighting, no base pedestal, pure white background.

[中文 Prompt - 推荐用于混元 3D]
Q版二次元2.5头身蓝鲸女仆少女，对称A-Pose自然站立，双臂微微张开远离身体不粘连。深蓝到浅蓝渐变大波浪长发，头顶单根弯月呆毛，白色荷叶边女仆发箍，两侧深蓝白底鲸鱼鳍耳配天蓝蝴蝶结，星辰渐变蓝大眼睛，开心微笑。身穿深蓝星空金纹连衣女仆裙，白色花边围裙印有小蓝鲸徽章，白花边短袜和深蓝玛丽珍小皮鞋。身后伸出粗壮圆润的蓝色渐变鲸鱼尾巴，与长发和裙摆分界清晰不粘连。游戏级3D模型，手绘二次元平涂贴图质感，无底座，干净纯白背景。
```

---

### 试金石 2（核心卖点）：单人鲸鱼主题木床（拆分为 2 个模型测）
- **风格参考图**：`D:\cpc\test\game\deep_blue_cabin\docs\room_reference.jpeg`

#### 2A：暖木单人床（带平整海洋鲸鱼被）
```text
[English Prompt]
Cozy stylized single wooden bed for an isometric miniature dollhouse game. Warm honey oak rounded wooden headboard and bed frame, plump white pillow with soft curves, neatly laid deep blue and sky blue ocean wave quilt with cute little whale patterns. Chunky rounded edges, low-poly friendly clean silhouette, hand-painted illustration texture, soft matte finish, no floor, no background, front facing +Z.

[中文 Prompt]
治愈系等轴测微缩娃娃屋风格的暖木单人床。蜂蜜色圆润倒角实木床头板与床架，蓬松柔软的白色枕头，平整铺着深蓝至浅蓝海浪渐变被子，被面有可爱小鲸鱼手绘图案。圆角简洁剪影，低模友好，手绘插画平涂贴图，柔和哑光无反光，无地板底座。
```

#### 2B（可选加测）：睡眠态鼓起鲸鱼被 + 露尾包
```text
[English Prompt]
A standalone puffy ocean-blue quilt blanket tucked on a mattress with a cozy sleeping bump in the middle, and a cute smooth blue whale tail peeking out from the bottom end of the blanket. Stylized anime cozy game asset, hand-painted matte texture, clean rounded geometry, no bed frame, no character head.
```

---

### 试金石 3（高频交互家具）：暖木书桌 + 矮背云朵椅（分开生成）
- **风格参考图**：`D:\cpc\test\game\deep_blue_cabin\docs\room_reference.jpeg`
- **防穿模说明**：大肥鱼拥有超大波浪长发与粗鲸鱼尾，椅子改用**低矮圆弧无高靠背椅**，彻底避免长发与鱼尾穿透椅背。

#### 3A：暖木电脑书桌（桌面留空，不带显示器与椅子）
```text
[English Prompt]
Cozy stylized miniature wooden study desk with two side drawers and tiny brass knobs, completely empty flat tabletop. Warm honey wood with rounded beveled edges, hand-painted storybook texture, soft matte finish, cute isometric game furniture asset, no chair, no computer, no clutter, pure white background.

[中文 Prompt]
治愈系微缩暖木电脑书桌，一侧带两个抽屉和金色小圆拉手，桌面完全平整留空不放任何杂物。蜂蜜暖木色，边缘圆润倒角，手绘绘本风贴图，柔和哑光质感，独立游戏家具资产，不带椅子和电脑。
```

#### 3B：矮背云朵书桌椅
```text
[English Prompt]
Cute stylized compact wooden desk chair with a very low curved backrest and a plump sky-blue cloud cushion seat. Designed for a chibi character with a big tail, open back gap, chunky rounded legs, warm wood and pastel blue hand-painted matte texture, cozy isometric game prop, isolated on white.
```

---

### 试金石 4（氛围细节锚点）：暖木床头柜 + 琥珀蘑菇小台灯（分开生成）
- **风格参考图**：`D:\cpc\test\game\deep_blue_cabin\docs\room_reference.jpeg`

#### 4A：暖木床头柜
```text
[English Prompt]
Cute compact stylized wooden nightstand table with one drawer and an open lower shelf, chunky rounded corners, warm honey oak hand-painted texture, flat empty top surface, soft matte game asset, isolated on white.
```

#### 4B：暖光琥珀小台灯
```text
[English Prompt]
Cute miniature cozy bedside table lamp with a rounded wooden base and a warm cream-amber pleated fabric lampshade, subtle whale charm hanging from the pull chain. Stylized hand-painted game prop, smooth rounded shapes, clean silhouette, isolated on white.
```

---

## 三、推荐导出参数与目标输出目录

| 参数项 | 大肥鱼角色 | 家具 / 摆件 |
| :--- | :--- | :--- |
| **导出格式** | `.glb` | `.glb` |
| **目标存放位置** | `D:\cpc\test\game\deep_blue_cabin\public\assets\models\character\dafeiyu.glb` | `D:\cpc\test\game\deep_blue_cabin\public\assets\models\furniture\<id>.glb` |
| **朝向与原点** | 正面朝 `+Z`，底面中心对齐 `(0,0,0)` | 正面朝 `+Z`，底面中心对齐 `(0,0,0)` |
| **目标面数** | `8,000 ~ 15,000` 面 | `1,000 ~ 3,000` 面 |
| **贴图分辨率** | `1024 × 1024`（哑光平涂，低金属度） | `512 × 512` 或 `1024 × 1024` |
| **骨骼绑定** | 若支持 Auto-Rig，额外导出带骨骼版验证走路/待机 | 无需骨骼 |

---

## 四、5 项快速验收打分表

拿到 `.glb` 后可拖入 `https://gltf-viewer.donmccurdy.com/` 预览或直接交给本代理做实测评估：

| 验收维度 | 合格标准 | 不合格表现 |
| :--- | :--- | :--- |
| **1. 五官与画风还原** | 眼睛星辰渐变清晰、脸颊圆润、斜 45° 俯视依然可爱 | 五官糊成一团、嘴角/眼眶有凹凸黑斑 |
| **2. 长发/裙摆/鱼尾分界** | 鲸鱼尾巴与长发、裙摆分界清晰 | 头发、蝴蝶结、尾巴融合成一整块石头 |
| **3. 家具风格一致性** | 4 件家具摆在一起像同一套绘本风美术 | 色调冷暖割裂、写实与卡通混搭 |
| **4. 角色绑骨可用性** | 走路/抬手自然，不拉扯长发和围裙 | 一抬手把半边头发和裙摆扯烂 |
| **5. 体积与性能** | 单件家具 `< 2MB`，角色 `< 6MB` | 单件动辄十几 MB、几十万面 |

- **全过关**：采用 AI 生成 GLB 资产为主 + Three.js 逻辑与光影管线。
- **家具棒但角色脸糊/绑骨崩**：房间家具用 AI `.glb` + 主角用精致程序化 Q 版 3D 或原画级 2.5D 立绘。
- **整体风格割裂**：采用全程序化圆角低模 + Canvas 手绘贴图起步，后期择优替换单件 `.glb`。
