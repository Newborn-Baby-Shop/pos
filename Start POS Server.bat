@echo off
cd /d "%~dp0"
echo Starting NEWBORN Baby Shop LAN server...
echo Keep this window open while POS computers are in use.
echo If Node.js is not found, install Node.js LTS and try again.
node server.cjs
echo.
pause
