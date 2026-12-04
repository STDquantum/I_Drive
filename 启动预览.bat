@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0" || exit /b 1

echo 正在启动本地预览，关闭此窗口即可停止。
call pnpm.cmd develop --open
if errorlevel 1 (
    echo 预览启动失败，请查看上方提示。
    pause
    exit /b 1
)
