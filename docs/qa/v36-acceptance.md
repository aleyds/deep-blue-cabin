# Deep Blue Cabin V3.6 阶段 1 验收报告

## 1. 改动摘要

- **AI 长期记忆与小屋日记**。新增 `src/core/memoryDiary.ts`，从明确的中文自我介绍、偏好和约定中提取记忆，统一称呼、记忆要点和日记条目的清洗与上限。修改 `src/core/types.ts`、`src/core/saveSystem.ts`、`src/core/simulation.ts` 和 `src/bridge/gameStore.ts`。玩家聊天与 AI 返回的简短记忆写入当前小屋的自动记忆，剧情完成、专注完成和兼职大成功生成事件日记。手动槽位可随玩家存档保存日记。
- **AI 与手账界面**。修改 `src/core/ai/aiClient.ts`，解析可选 `memory`，在原有小屋状态后附加称呼和记忆要点。修改 `src/ui/work/BondPanel.tsx`、`src/ui/work/work.css`，默认展示「羁绊与剧情」。「记忆日记」可保存或清空称呼、增删要点，日记按游戏日期和时间倒序展示。
- **配饰购买与佩戴**。新增 `src/data/accessoryCatalog.ts`、`src/ui/AccessoryArt.tsx`，修改 `src/ui/RoomPanels.tsx` 和共用的状态、存档、模拟、桥接模块。五件配饰支持购买扣费、所有权检查、同槽替换和卸下。商店和背包共用配饰绘图，购买和换装分别触发开心与害羞反馈。
- **跨场景 Live2D 换装**。新增 `src/ui/story/live2d/accessoryOverlays.ts`，修改同目录的 `webglRenderer.ts`、`types.ts`、`createLive2DPortrait.ts`，以及 `src/ui/Cabin.tsx`、`src/ui/RoomHud.tsx`、`src/ui/LiveAvatar.tsx`、`src/ui/story/StoryStage.tsx`、`src/ui/story/LivePortrait.tsx`。配饰采用 2× Canvas2D 纹理和 WebGL2 mipmap，依据 960×960 rig 的双眼、头饰、颈部定位。发夹、眼镜、耳机沿头部变换分别使用 0.90、0.86、0.48 视差权重，围巾沿身体变换使用 1.06。剧情、HUD、聊天头像和陪伴舞台读取同一组佩戴状态。
- **陪伴舞台与语音输入**。新增 `src/engine/audio/speechInput.ts`，修改 `src/ui/CompanionPanels.tsx`、`src/ui/room-panels.css` 和 `src/ui/LiveAvatar.tsx`。舞台沿用摸头、戳脸、AI 情绪导演及口型，消息区可独立滚动。麦克风通过浏览器识别 API 将中文中间和最终结果填入草稿，键盘输入、发送及离开聊天会释放识别会话。
- **契约与回归**。新增 `tests/v36Companion.test.ts` 的 17 项测试。全量测试覆盖 7 个 AI 工具 schema、旧回复精确结构和旧存档精确往返。实机确认房间里的 `canvas[data-ready=true]` 只匹配 3D 世界画布。新增运行时依赖 0 个。

## 2. 验证记录

命令均在 `D:\cpc\test\game\deep_blue_cabin` 运行。

| 命令 | 退出码 | 结果 |
| --- | ---: | --- |
| `pnpm typecheck` | 0 | `tsc --noEmit` 通过 |
| `pnpm test` | 0 | 26 个测试文件、371 项测试通过，含 17 项 V3.6 测试 |
| `pnpm build` | 0 | Vite 7.3.8 转换 1,725 个模块，生成 `dist` 生产构建 |
| `python (Join-Path $env:TEMP 'deep-blue-cabin-v36-playtest.py') --project . --port 4178 --output docs/qa` | 0 | 完成 6 组浏览器验收检查并生成 3 张 JPG |

Playwright Python 1.58.0 驱动本机 Chrome 158.0.8127.108。脚本启动一个预览服务，使用 `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4178 --strictPort`，桌面与移动端模拟共用该服务。桌面用例拦截两次 `POST /api/ai-proxy`，检查请求的工具数和续聊记忆摘要，并用可重复的识别事件测试听写开始、停止、中间结果和最终文本。

| 浏览器视口 | HTTP 响应 | 控制台 `error` | `pageerror` | HTTP 4xx/5xx | `requestfailed` |
| --- | ---: | ---: | ---: | ---: | ---: |
| 桌面 1440 × 900 | 170 | 0 | 0 | 0 | 0 |
| 移动端模拟 390 × 844 | 98 | 0 | 0 | 0 | 0 |

脚本在采集完毕后关闭浏览器并终止预览。Windows 终止进程记录为 `1`。随后确认预览 PID、子进程和 4178 端口监听均已释放，临时脚本已删除。

## 3. 产物核对

三张 JPG 均以质量 83 保存，逐张打开检查，体积均低于 350 KB。

| 验收图 | 尺寸 | 体积 | 关键断言 |
| --- | --- | ---: | --- |
| [配饰与 HUD](playtest-v36-wardrobe.jpg) | 1440 × 900 | 130,262 B | 商店显示五件配饰，购买发夹、眼镜和珍珠夹共扣 180 金币，已拥有按钮禁用。背包可替换同槽配饰和卸下，截图显示星海发夹和学院圆框镜同时佩戴，HUD 可见同一组合。WebGL2 探针确认纹理 mipmap 上传、HUD 的切换绘制及剧情立绘同步绘制。 |
| [大屏陪伴聊天](playtest-v36-chat-stage.jpg) | 1440 × 900 | 152,408 B | 聊天头像和舞台同步绘制星海发夹与圆框镜。舞台桌面 210 px、移动端 165 px，输入框保持可见。桌面两次点击命中立绘非透明像素，开心回复触发口型状态变化。麦克风中间与最终转写进入草稿，移动端模拟无 ASR 时按钮禁用，文字聊天仍可用。 |
| [记忆日记](playtest-v36-memory-diary.jpg) | 1440 × 900 | 136,978 B | 展示聊天提取的称呼和偏好、AI 返回的约定、手工记忆和序章事件日记。称呼编辑、要点新增和删除生效，重温序章保持同一条日记，刷新继续陪伴恢复记忆与配饰。 |

## 4. 已知限制与风险点

- 桌面使用本机 Chrome，移动端使用同一浏览器的触摸视口模拟。实体手机和其他浏览器的兼容性留待实测。
- ASR 识别质量取决于浏览器、麦克风权限及浏览器自带的识别服务。本次采用模拟识别事件及固定 AI 回复验证应用链路，真实麦克风、在线识别服务和配置的 AI 供应商尚未联调。
- 配饰绘制依赖 WebGL2 实时立绘。经典原画与静态降级路径展示基础角色图，佩戴状态仍随存档保存。
- 称呼和偏好按明确的中文句式识别。导入通过字段白名单移除结构化凭证，文本中的凭证清洗依赖已知格式。使用在线 AI 时，注入上下文的是称呼与记忆要点，日记正文留在本地存档。
