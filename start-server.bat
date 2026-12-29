@echo off
cd /d "%~dp0"
set "IDF_PS_PROFILE=C:\Espressif\tools\Microsoft.v6.0.2.PowerShell_profile.ps1"
if exist "%IDF_PS_PROFILE%" (
    powershell.exe -NoExit -ExecutionPolicy Bypass -NoProfile -Command "& { . $env:IDF_PS_PROFILE; node server/index.mjs }"
) else (
    node server/index.mjs
    pause
)
