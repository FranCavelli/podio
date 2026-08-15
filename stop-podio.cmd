@echo off
rem Mata primero el bucle y despues Node: al reves, el bucle lo revive en 15s.

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$loops = @(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'cmd.exe' -and $_.CommandLine -like '*run-podio.cmd*' });" ^
  "foreach ($l in $loops) { Write-Host ('  cerrando bucle PID ' + $l.ProcessId); Stop-Process -Id $l.ProcessId -Force -ErrorAction SilentlyContinue };" ^
  "Start-Sleep -Milliseconds 500;" ^
  "$bots = @(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -like '*src?index.js*' });" ^
  "foreach ($b in $bots) { Write-Host ('  cerrando bot PID ' + $b.ProcessId); Stop-Process -Id $b.ProcessId -Force -ErrorAction SilentlyContinue };" ^
  "if ($loops.Count -eq 0 -and $bots.Count -eq 0) { Write-Host 'No habia nada corriendo.' } else { Write-Host 'Bot apagado.' }"
