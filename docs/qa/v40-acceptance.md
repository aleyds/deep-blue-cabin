# Deep Blue Cabin V4.0 Windows 桌面端验收

## 1. 改动摘要

- `electron/main.ts`、`windowBounds.ts`、`preload.ts` 和 `desktopBridge.ts` 提供单实例中文窗口、大肥鱼系统托盘、`420×620` 迷你置顶窗与完整窗恢复。标题栏关闭按钮把窗口收起到托盘，「退出大肥鱼」结束应用。
- `electron/protocolHandler.ts` 以 `cabin://app/` 提供路径受限的静态资源、MIME、HEAD 和字节分片。AI 代理与现有 Vite 代理通过 `server/aiCompletion.ts` 共用重定向与超时预算，Fish TTS 固定目标并按白名单透传请求头。preload 桥启用上下文隔离与沙箱，IPC 校验主框架来源。
- `src/ui/RoomHud.tsx` 和窄窗样式通过桌面桥启用「迷你陪伴窗」按钮。`scripts/generate-desktop-icon.py` 生成应用 PNG、多层 ICO、托盘 PNG 与验收预览。
- `package.json` 升至 `0.4.0`，Electron、electron-builder、esbuild 位于开发依赖。`electron-builder.yml` 配置 NSIS 安装、单文件便携和解包版。`release-desktop.yml` 在手动触发或 `v*` 标签推送时构建，上传两个 EXE 到 GitHub Actions 产物。[桌面端技术规范](../V4_0_DESKTOP_CLIENT_SPEC.md)

## 2. 验证记录

本机为 Windows 11 x64（`10.0.26200`），显示缩放 150%。构建使用 Node.js `25.7.0` 与 pnpm `12.11.2`。解包客户端报告内置 Electron `45.7.0`、Chromium `156.0.8078.129` 与 Node.js `24.23.0`。

| 命令 | 退出码 | 结果 |
| --- | ---: | --- |
| `python scripts/generate-desktop-icon.py` | 0 | 重复生成前后，各图标及原始肖像的哈希均一致 |
| `pnpm install --frozen-lockfile` | 0 | 冻结锁文件安装通过 |
| `pnpm typecheck` | 0 | 前端、桌面端与测试的 TypeScript 检查通过 |
| `pnpm test` | 0 | 29 套 456 项通过，含原有 28 套 408 项与新加的 48 项协议测试 |
| `pnpm desktop:build` | 0 | 最终 Windows x64 NSIS、便携与解包版产出 |
| `node $desktopSmoke $playwrightPath '.\release\win-unpacked\大肥鱼的深蓝小屋.exe'` | 0 | 真实打包客户端启动、操作、重启与退出通过 |
| `node $desktopSmoke $playwrightPath '.\release\win-unpacked\大肥鱼的深蓝小屋.exe' --web` | 0 | Chrome 的 `1280×780` 和 `390×844` 视口中原有 8 项 HUD 工具、镜头切换与 Live2D 就绪均通过 |
| `python -X utf8 (Join-Path $desktopQa 'pe-icons.py')` | 0 | 三个 EXE 的 PE 图标资源均与源 ICO 七层像素一致 |

最终构建与实机冒烟的 PowerShell 调用如下。首次默认下载源停滞后结束该轮构建，`pnpm` 退出码 `1`。最终构建使用命令进程内的镜像变量。

```powershell
$desktopQa = Join-Path ([IO.Path]::GetTempPath()) 'deep-blue-cabin-v40-qa-b47d4be5425168'
$desktopBuildTmp = Join-Path $desktopQa 'builder-temp'
$env:TEMP = $desktopBuildTmp
$env:TMP = $desktopBuildTmp
$env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/'
$env:ELECTRON_BUILDER_BINARIES_MIRROR = 'https://npmmirror.com/mirrors/electron-builder-binaries/'
pnpm desktop:build
```

冒烟在单独的终端进程中运行。Playwright `_electron` 自动加上 `--inspect=0` 和 `--remote-debugging-port=0`，使用 `--user-data-dir` 隔离存档与窗口状态。

```powershell
$desktopQa = Join-Path ([IO.Path]::GetTempPath()) 'deep-blue-cabin-v40-qa-b47d4be5425168'
$desktopSmoke = Join-Path $desktopQa 'smoke.cjs'
$playwrightPath = python -c 'import playwright; from pathlib import Path; print(Path(playwright.__file__).parent / "driver" / "package")'
node $desktopSmoke $playwrightPath '.\release\win-unpacked\大肥鱼的深蓝小屋.exe'
```

- `cabin://app/` 处于安全上下文，桌面桥就绪。3D 画布与 Live2D HUD 头像通过 WebGL2 就绪检查，标题问候与第一段剧情语音通过实际播放路径验证。启动与交互阶段记录到 **0 条 console error、0 条 pageerror**。
- 69 条 MP3 逐条返回 `200`，SHA-256 与原资源一致。样本 `HEAD` 返回 `Content-Length: 33853`，响应体为空。发送 `Range: bytes=0-31` 返回 `206`、`Content-Range: bytes 0-31/33853` 和 32 字节响应体。桌面 AI 代理向回环测试网关成功转发一笔 JSON POST，返回 `200`。
- 修正 150% 缩放下原生窗框取整偏差后，实测完整窗 `1280×780`，工具按钮与 `Ctrl+Shift+M` 均可切到主屏右下角 `420×620` 置顶窗。快捷键经 Electron `webContents.sendInputEvent` 进入主进程键盘事件。恢复后位置、大小和置顶状态匹配切换前，窄窗工具与时钟区域无重叠。
- 关闭窗后再次启动唤醒并聚焦同一主进程。修改窗口到 `(46, 66, 1000, 680)` 后，重启恢复该矩形。写入屏幕外坐标后重启，恢复到主屏默认矩形。应用入口、二次启动和重启均正常退出。验收结束后临时脚本、隔离配置及下载残留已移到回收站，测试启动的 Electron 进程数为 `0`。

## 3. 产物核对

以下路径相对 `D:\cpc\test\game\deep_blue_cabin`。

| 文件 | 字节 | MiB | 图标 |
| --- | ---: | ---: | --- |
| `release/DeepBlueCabin-0.4.0-x64-nsis.exe` | 137,475,665 | 131.11 | `RT_GROUP_ICON` 103 |
| `release/DeepBlueCabin-0.4.0-x64-portable.exe` | 125,053,271 | 119.26 | `RT_GROUP_ICON` 103 |
| `release/win-unpacked/大肥鱼的深蓝小屋.exe` | 250,908,160 | 239.28 | `RT_GROUP_ICON` 1 |

`win-unpacked/` 全目录共 395,464,644 字节（377.14 MiB）。`resources/app.asar` 包含 9 个 GLB、57 个 Live2D 文件、69 条 MP3、前端和两个 `.cjs` 入口。现有 BGM 由 Web Audio 合成，静态 BGM 清单在本包中为空。

ICO 含 `16/24/32/48/64/128/256` 七层。应用 PNG 为 `512×512` RGBA（341,041 字节），托盘 PNG 为 `32×32` RGBA（3,086 字节）。源 WebP 的 SHA-256 为 `10AC5BCD0DDD49E7AAF36DD7463BA32DD9C2EF6DBF2F12B13158E75833F92FF7`。

- 主场景截图 `1899×1115`，216,387 字节。可见 3D 小屋、Live2D 头像和右上角的迷你窗按钮。[客户端实机图](./playtest-v40-desktop-app.jpg)
- 图标预览 `256×256` RGBA，108,624 字节。[大肥鱼图标](./playtest-v40-desktop-icon.png)

## 4. 已知限制与风险点

- 三个 EXE 的 Authenticode 状态均为 `NotSigned`。从外部下载后首次运行可能触发 SmartScreen 或杀软提示。
- 实机测试覆盖 Windows 11 x64 的解包客户端。安装向导、便携启动外壳、托盘菜单鼠标操作、GitHub Actions 在线运行和非 Windows 构建尚未实机执行。
- 在线 AI 使用本地兼容网关测试。Fish TTS 使用模拟上游覆盖方法、头白名单、响应流和错误路径，第三方账号的在线调用需要实际用户凭据。
