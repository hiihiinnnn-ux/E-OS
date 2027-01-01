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
pushd "%~dp0" || exit /b 1
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $p=[IO.Path]::Combine((Get-Location).Path,'el-notes.img'); if (-not [IO.File]::Exists($p)) { [IO.File]::Copy([IO.Path]::Combine((Get-Location).Path,'blank.img'),$p,$false) }; $item=Get-Item -LiteralPath $p -Force; if ($item.Length -ne 1048576 -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.LinkType -eq 'HardLink') { throw 'Expected a private 1 MiB el-notes.img regular file.' }"
if errorlevel 1 (
  popd
  echo Cannot prepare el-notes.img. Check that the extracted folder is writable.
  pause
  exit /b 1
)
"%QEMU%" -machine pc -accel tcg -cpu qemu64 -m 128 -smp 1 -nic none -monitor none -display none -serial stdio -no-reboot -kernel "%~dp0el-kernel.elf" -blockdev driver=file,node-name=backing,filename=el-notes.img -blockdev driver=raw,file=backing,node-name=notes -device ide-hd,drive=notes,bus=ide.0,unit=0,serial=ELNOTES0000000000001 -device isa-debug-exit,iobase=0xf4,iosize=0x04
set "LABSTATUS=%ERRORLEVEL%"
popd
if "%LABSTATUS%"=="33" exit /b 0
echo QEMU ended unexpectedly. See the message above.
pause
exit /b 1
