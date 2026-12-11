# V4.0 Windows 桌面客户端

## 安装与游玩

- `release/DeepBlueCabin-0.4.0-x64-nsis.exe` 安装版带中文快捷方式，支持自选安装目录，创建桌面与开始菜单入口。
- `release/DeepBlueCabin-0.4.0-x64-portable.exe` 便携版由一个 EXE 启动，运行时会解包到临时目录。
- `release/win-unpacked/大肥鱼的深蓝小屋.exe` 可从解包目录直接启动，移动时需保留同级运行时文件与 `resources/`。

三个入口随包提供 Chromium（WebGL2）、Node.js、游戏前端、3D 模型、Live2D 资源和 69 条本地语音。现有原创配乐由 Web Audio 合成。开发机的 Node.js 和 pnpm 仅用于构建。可选的 OpenAI 兼容网关与 Fish Audio 点播仍依赖网络和用户配置的凭据。

## 窗口与托盘

完整小屋默认 `1280×780`，最小 `380×520`。上次完整窗位置与大小保存在 `app.getPath('userData')` 下的 `window-state.json`。启动时按当前显示器工作区校验和调整位置。重复启动会唤醒同一用户数据目录下的已有客户端。

房间右上角的「迷你陪伴窗」、窗口内 `Ctrl+Shift+M` 和托盘菜单均可切换。迷你窗以 `420×620` 打开，贴靠主屏工作区右下角，进入时开启置顶。恢复完整窗时恢复原有大小、位置与置顶状态。在托盘中可单独勾选「窗口置顶」。

标题栏关闭按钮将窗口收起到托盘。单击大肥鱼图标可显示并聚焦窗口，右键菜单的「退出大肥鱼」会结束客户端。桌面端使用独立的 Chromium 用户数据目录，网页版进度可通过小屋的存档导出与导入功能迁移。

## 版本更新公告

桌面版启动时比较上次确认的版本号与 `APP_VERSION`。两者不同时自动打开当前公告，涵盖首次启动和旧版本覆盖安装后的启动。网页版进入标题页后可手动查看，未读时入口显示圆点。

标题页的「更新公告」和小屋「设置 → 画面与小屋」的「版本更新公告」都能打开历史记录，设置入口同时显示当前版本号。托盘的「查看更新公告」会唤醒并聚焦主窗口，再通过 IPC 打开公告。渲染层用 `window.cabinDesktop.onOpenReleaseNotes` 订阅该事件，并在卸载时调用返回的取消订阅函数。

「我知道啦」、右上角关闭按钮和 `Esc` 都会关闭公告。即使正在查看历史条目，确认时也会将当前 `APP_VERSION` 写入独立的 `localStorage` 键 `deep-blue-cabin.seen-version`。桌面端的已读记录归属当前 Chromium 用户数据目录，网页版归属当前浏览器来源。

## 进程与资源

- 主进程把 Vite 产物挂载在 `cabin://app/`，客户端启动无需监听 HTTP 端口。静态资源支持 `GET`、`HEAD`、MIME 与单段字节 Range。路径解析与实际文件路径都受 `dist/` 限制。缺失的资源返回 404，应用路由可回退到入口 HTML。
- `/api/ai-proxy` 对来源、JSON POST、网关地址、Bearer 请求头、96 KiB 请求体和模型参数做校验，沿用网页版的重定向限制和超时预算。上游请求由主进程的 Node.js `fetch` 发起。
- `/api/fish-tts` 只接受同源 POST，固定向 Fish Audio TTS 接口转发，透传 `Authorization`、`model`、`Content-Type`，在 30 秒内流式返回音频。目标服务的重定向会被拒绝。
- 渲染器启用上下文隔离与沙箱。`cabinDesktop` 桥提供窗口模式查询、迷你窗切换、置顶切换、窗口状态及公告打开事件监听。主进程检查 IPC 是否来自内置页面的主框架，HTTP(S) 外链交由系统浏览器。

## 图标与构建

`pnpm desktop:icon` 调用 Python Pillow，从原始大肥鱼肖像生成 `electron/assets/icon.png`、七层 `icon.ico` 与 `32×32` 托盘图标。ICO 用于 Windows 主程序及安装向导，PNG 用作其他平台的窗口图标及验收预览源。

```powershell
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm desktop:build
```

使用 Windows x64、Node.js 22.12+ 与 pnpm 构建。`desktop:compile` 用 esbuild 将 TypeScript 主进程、协议处理逻辑和 preload 编译到 `dist-electron/` 下的 CommonJS 入口。`desktop:pack` 只构建解包目录，`desktop:dev` 用本地构建结果启动桌面窗。图标已随源码提供，常规构建无需 Python。

发布新版本时，将 `package.json` 的 `version` 与 `src/data/changelog.ts` 的 `APP_VERSION` 更新为同一版本号，并在 `RELEASE_NOTES` 顶部追加该版本条目。公告按版本倒序维护。打包前运行 `pnpm test` 校验三个版本号一致。

GitHub Actions 的 `Windows desktop release` 工作流可以手动触发，也会在推送 `v*` 标签时触发。Windows runner 通过冻结锁文件安装并构建，将两个 EXE 上传为该次运行的产物。产物默认使用本机构建的签名配置，未配置证书时生成未签名版。
