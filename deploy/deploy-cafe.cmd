@echo off
chcp 65001 >nul
rem ============================================================
rem  카페 사이트 반영 (관리자 권한 명령 프롬프트에서 실행)
rem  1) 최신 소스 받기  2) IIS 중지  3) API 게시  4) 화면 파일 복사  5) IIS 시작 + 확인
rem  appsettings.Production.json 은 건드리지 않는다.
rem ============================================================
setlocal
set "REPO=%~dp0.."
set "API_OUT=D:\new_web\server\api"
set "WEB_OUT=D:\new_web\web"
set "HEALTH=http://localhost:8080/api/health"

echo [1/5] 최신 소스 받기
git -C "%REPO%" pull || goto :fail

echo [2/5] IIS 중지
iisreset /stop
taskkill /IM dotnet.exe /F >nul 2>&1

echo [3/5] API 게시
dotnet publish "%REPO%\apps\cafe-api" -c Release -o "%API_OUT%" || goto :fail

echo [4/5] 화면 파일 복사
robocopy "%REPO%\apps\cafe-web" "%WEB_OUT%" /E /NFL /NDL /NJH /NJS
if errorlevel 8 goto :fail

echo [5/5] IIS 시작
iisreset /start
timeout /t 3 /nobreak >nul
echo 연결 확인: %HEALTH%
curl -s "%HEALTH%"
echo.
echo 완료. 브라우저에서 Ctrl+F5 로 새로고침하세요.
exit /b 0

:fail
echo.
echo 실패했습니다. 위의 오류 메시지를 확인하세요. IIS 는 다시 시작합니다.
iisreset /start
exit /b 1
