@echo off
setlocal
if /i not "%~1"=="--check-node" title PasiHai Hosted Verification
set "BASH_EXE="
for %%G in ("%ProgramW6432%\Git\bin\bash.exe" "%ProgramFiles%\Git\bin\bash.exe" "%ProgramFiles(x86)%\Git\bin\bash.exe" "%LocalAppData%\Programs\Git\bin\bash.exe") do if not defined BASH_EXE if exist "%%~G" set "BASH_EXE=%%~G"
if not defined BASH_EXE for /f "delims=" %%G in ('where bash.exe 2^>nul') do if not defined BASH_EXE if exist "%%~dpG..\git-bash.exe" set "BASH_EXE=%%~G"
if not defined BASH_EXE (
  >&2 echo Git Bash not found. Use a Git Bash window or install Git for Windows.
  exit /b 2
)
pushd "%~dp0" || exit /b 2
"%BASH_EXE%" ./verify-hosted-interactive.sh %*
set "VERIFY_EXIT=%ERRORLEVEL%"
popd
if /i not "%~1"=="--check-node" (
  echo.
  echo Verification exit code: %VERIFY_EXIT%
  if defined LOCALAPPDATA echo Saved reports: "%LOCALAPPDATA%\PasiHai\verification"
  pause
)
exit /b %VERIFY_EXIT%
