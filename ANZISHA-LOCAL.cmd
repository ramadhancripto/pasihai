@echo off
REM ==============================================================
REM  PasiHai - kuanzisha local server (mock mode, data ya majaribio)
REM  Haigusi Supabase ya mtandaoni. Funga dirisha hili kusimamisha.
REM ==============================================================
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [KOSA] Node.js haijasakinishwa. Pakua LTS kutoka https://nodejs.org kisha jaribu tena.
  pause
  exit /b 1
)

if not exist node_modules\.bin\vite.cmd (
  echo Inasakinisha dependencies kwa mara ya kwanza ^(npm install^)...
  call npm install
  if errorlevel 1 ( echo [KOSA] npm install imeshindwa. & pause & exit /b 1 )
)

REM Faili ya mock mode (inaunda mara moja tu; .env.local ya live haiguswi)
if not exist .env.mock.local (
  > .env.mock.local echo # PasiHai - mock mode ya ndani. Inatumika na: npx vite --mode mock
  >> .env.mock.local echo VITE_SUPABASE_MODE=mock
  >> .env.mock.local echo VITE_SUPABASE_URL=
  >> .env.mock.local echo VITE_SUPABASE_PUBLISHABLE_KEY=
)

echo.
echo  PasiHai inaanza kwenye  http://localhost:5173
echo  (Mock mode - data ya majaribio, hakuna mtandao unaohitajika)
echo.
start "" http://localhost:5173
call npx vite --mode mock --host 127.0.0.1
pause
