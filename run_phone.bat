@echo off
rem Serve PyViz to phones on the same Wi-Fi. Phones run edited code with in-browser Python.
cd /d "%~dp0"
python server.py --lan
pause
