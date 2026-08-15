@echo off
rem Bucle que mantiene vivo el bot. Ojo: este archivo tiene que quedar en CRLF, con LF cmd.exe se come caracteres.

cd /d "%~dp0"

set NODE=C:\nvm4w\nodejs\node.exe
if not exist "%NODE%" set NODE=node

:loop
"%NODE%" --env-file=.env src\index.js
set CODIGO=%ERRORLEVEL%

rem 9 = ya habia otra instancia corriendo, no tiene sentido reintentar
if "%CODIGO%"=="9" goto fin

timeout /t 15 /nobreak >nul
goto loop

:fin
