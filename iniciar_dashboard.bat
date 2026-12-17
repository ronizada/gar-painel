@echo off
setlocal EnableExtensions
chcp 65001 >nul
title Dashboard Web GAR - 1o BPM

set "ROOT_DIR=%~dp0"
if "%ROOT_DIR:~-1%"=="\" set "ROOT_DIR=%ROOT_DIR:~0,-1%"
cd /d "%ROOT_DIR%"
if not "%ERRORLEVEL%"=="0" (
    echo [ERRO] Nao foi possivel acessar o diretorio do script.
    pause
    exit /b 1
)

set "VENV_DIR=%ROOT_DIR%\.venv"
set "VENV_PYTHON=%VENV_DIR%\Scripts\python.exe"
set "REQ_FILE=%ROOT_DIR%\requirements.txt"
set "API_ENTRY=%ROOT_DIR%\dashboard_api\main.py"
set "DIST_INDEX=%ROOT_DIR%\dashboard\dist\index.html"

echo ==========================================
echo       INICIANDO DASHBOARD WEB G.A.R.
echo ==========================================
echo.

call :check_venv
if not "%ERRORLEVEL%"=="0" (
    call :recreate_venv
    if errorlevel 1 goto :fail
)

call :check_deps
if not "%ERRORLEVEL%"=="0" (
    echo [INFO] Dependencias do dashboard ausentes ou incompletas. Instalando requirements.txt...
    call :install_reqs
    if errorlevel 1 goto :fail
    call :check_deps
    if errorlevel 1 (
        echo [ERRO] As dependencias do dashboard continuam indisponiveis apos a instalacao.
        goto :fail
    )
)

if not exist "%API_ENTRY%" (
    echo [ERRO] Modulo dashboard_api\main.py nao encontrado no diretorio do projeto.
    goto :fail
)

if not exist "%DIST_INDEX%" (
    echo [AVISO] Build de producao do frontend ^(dashboard\dist^) nao encontrado.
    echo         A API respondera normalmente em http://127.0.0.1:8000/api/...
    echo         Para a interface web, gere o build em dashboard\ ^(npm run build^).
    echo.
)

echo [INFO] Dashboard G.A.R disponivel em: http://127.0.0.1:8000
echo [INFO] Pressione Ctrl+C nesta janela para encerrar o servidor.
echo.

"%VENV_PYTHON%" -m uvicorn dashboard_api.main:app --host 127.0.0.1 --port 8000
set "DASH_EXIT=%ERRORLEVEL%"

echo.
echo [INFO] O servidor do Dashboard foi encerrado (codigo: %DASH_EXIT%).
pause
exit /b %DASH_EXIT%

:check_venv
if not exist "%VENV_PYTHON%" exit /b 1
"%VENV_PYTHON%" --version >nul 2>&1
if not "%ERRORLEVEL%"=="0" exit /b 1
"%VENV_PYTHON%" -c "import sys; assert sys.prefix != sys.base_prefix" >nul 2>&1
if not "%ERRORLEVEL%"=="0" exit /b 1
exit /b 0

:check_deps
"%VENV_PYTHON%" -c "import fastapi, uvicorn, sqlalchemy, aiosqlite, dotenv, tzdata, aiohttp" >nul 2>&1
if not "%ERRORLEVEL%"=="0" exit /b 1
exit /b 0

:recreate_venv
if exist "%VENV_DIR%" (
    echo [AVISO] Ambiente virtual .venv invalido ou incompativel com este PC. Removendo e recriando...
    rmdir /s /q "%VENV_DIR%"
    if exist "%VENV_DIR%" (
        echo [ERRO] Nao foi possivel remover a pasta .venv antiga. Feche processos Python e tente novamente.
        exit /b 1
    )
) else (
    echo [INFO] Ambiente virtual .venv nao encontrado. Criando automaticamente...
)

set "VENV_CREATED=0"
call :try_create_venv python
if "%VENV_CREATED%"=="0" call :try_create_venv py -3

if "%VENV_CREATED%"=="0" (
    echo [ERRO] Nao foi possivel criar o .venv com "python" nem "py -3". Verifique se o Python 3 esta instalado.
    exit /b 1
)

call :check_venv
if not "%ERRORLEVEL%"=="0" (
    echo [ERRO] O ambiente virtual .venv foi criado, mas o executavel Python nao esta saudavel.
    exit /b 1
)

call :install_reqs
exit /b %ERRORLEVEL%

:try_create_venv
if exist "%VENV_DIR%" rmdir /s /q "%VENV_DIR%"
%* -c "import sys" >nul 2>&1
if not "%ERRORLEVEL%"=="0" exit /b 1
echo [INFO] Criando .venv usando "%*"...
%* -m venv "%VENV_DIR%"
if not "%ERRORLEVEL%"=="0" exit /b 1
set "VENV_CREATED=1"
exit /b 0

:install_reqs
if not exist "%REQ_FILE%" (
    echo [ERRO] Arquivo requirements.txt nao encontrado no diretorio do projeto.
    exit /b 1
)
echo [INFO] Instalando dependencias de requirements.txt...
"%VENV_PYTHON%" -m pip install -r "%REQ_FILE%"
if not "%ERRORLEVEL%"=="0" (
    echo [ERRO] Falha ao instalar dependencias.
    exit /b 1
)
exit /b 0

:fail
echo.
pause
exit /b 1
