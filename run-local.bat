@echo off
timeout /t 1 /nobreak >nul
start "" http://localhost:8000
node "%~dp0server.js"
