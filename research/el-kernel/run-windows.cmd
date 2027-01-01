@echo off
setlocal
set "QEMU=%ProgramFiles%\qemu\qemu-system-x86_64.exe"
if not exist "%QEMU%" (
  set "QEMU="
  for %%I in (qemu-system-x86_64.exe) do set "QEMU=%%~$PATH:I"
)
if not defined QEMU (
  echo QEMU was not found. Install QEMU for Windows from https://www.qemu.org/download/ and reopen this launcher.
  pause
  exit /b 1
)
if not exist "%~dp0el-kernel.elf" (
  echo Extract the complete ZIP first. el-kernel.elf must be next to this launcher.
  pause
  exit /b 1
)
"%QEMU%" -machine pc -accel tcg -cpu qemu64 -m 128 -smp 1 -nic none -monitor none -display none -serial stdio -no-reboot -kernel "%~dp0el-kernel.elf" -device isa-debug-exit,iobase=0xf4,iosize=0x04
if "%ERRORLEVEL%"=="33" exit /b 0
echo QEMU ended unexpectedly. See the message above.
pause
exit /b 1
