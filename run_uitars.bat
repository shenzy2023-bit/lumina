@echo off
echo ========================================================
echo UI-TARS 1.5 7B Grounding Model (LMDeploy) Baslatiliyor...
echo Bu pencere acik kaldigi surece Agent-S koordinat alabilir.
echo ========================================================
.\.venv\Scripts\lmdeploy.exe serve api_server C:\models\UI-TARS-1.5-7B-GPTQ --server-port 8080
pause
