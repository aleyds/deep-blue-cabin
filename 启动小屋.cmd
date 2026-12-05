@echo off
setlocal
cd /d "%~dp0"
node -e "fetch('http://127.0.0.1:5186/',{signal:AbortSignal.timeout(1200)}).then(async r=>process.exit((await r.text()).includes('deep-blue-cabin-app')?0:1)).catch(()=>process.exit(1))" >nul 2>nul
if not errorlevel 1 (
  start "" "http://127.0.0.1:5186/"
  exit /b 0
)
where pnpm.cmd >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js and pnpm, then run this file again.
  pause
  exit /b 1
)
if not exist "node_modules\.bin\vite.cmd" (
  call pnpm.cmd install --frozen-lockfile
  if errorlevel 1 goto :failed
)
if not exist "dist\index.html" (
  call pnpm.cmd build
  if errorlevel 1 goto :failed
)
call pnpm.cmd preview --port 5186 --open
if errorlevel 1 goto :failed
exit /b 0
:failed
pause
exit /b 1
