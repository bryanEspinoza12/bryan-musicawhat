@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Letra en tu estado

where node >nul 2>nul
if errorlevel 1 (
  echo Falta Node.js. Instalalo desde https://nodejs.org y vuelve a abrir este archivo.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Instalando dependencias, solo la primera vez...
  call npm install || (pause & exit /b 1)
)

set NEXT_DIST_DIR=.next-prod
rem Vuelve a preparar la web si el codigo cambio desde la ultima vez
for /f %%i in ('node scripts\needs-build.cjs') do set NEEDBUILD=%%i
if "%NEEDBUILD%"=="1" (
  echo Preparando la web con los ultimos cambios, tarda un par de minutos...
  call npx next build || (pause & exit /b 1)
)

if /i not "%1"=="noopen" start "" cmd /c "timeout /t 4 >nul & start http://127.0.0.1:3000"
echo.
echo  Letra en tu estado esta corriendo en http://127.0.0.1:3000
echo  Deja esta ventana abierta mientras la usas. Cierrala para apagar la web.
echo.
call npx next start -p 3000 -H 127.0.0.1
