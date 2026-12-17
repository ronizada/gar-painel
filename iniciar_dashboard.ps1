$ErrorActionPreference = "Stop"

$rootDir = $PSScriptRoot
Set-Location -LiteralPath $rootDir

try {
    $Host.UI.RawUI.WindowTitle = "Dashboard Web GAR - 1º BPM"
} catch {
    # Ignora quando o host não suporta alterar o título da janela
}

$venvDir = Join-Path $rootDir ".venv"
$venvPython = Join-Path $venvDir "Scripts\python.exe"
$reqFile = Join-Path $rootDir "requirements.txt"
$apiEntry = Join-Path $rootDir "dashboard_api\main.py"
$distIndex = Join-Path $rootDir "dashboard\dist\index.html"

function Test-CommandSuccess {
    param(
        [Parameter(Mandatory = $true)][string]$FilePath,
        [string[]]$Arguments = @()
    )
    if (-not (Test-Path -LiteralPath $FilePath -PathType Leaf)) {
        if (-not (Get-Command -Name $FilePath -ErrorAction SilentlyContinue)) {
            return $false
        }
    }
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $global:LASTEXITCODE = 1
        & $FilePath @Arguments *> $null
        return ($LASTEXITCODE -eq 0)
    } catch {
        return $false
    } finally {
        $ErrorActionPreference = $prevEap
    }
}

function Test-VenvHealthy {
    param([Parameter(Mandatory = $true)][string]$PythonPath)
    if (-not (Test-Path -LiteralPath $PythonPath -PathType Leaf)) {
        return $false
    }
    if (-not (Test-CommandSuccess -FilePath $PythonPath -Arguments @("--version"))) {
        return $false
    }
    if (-not (Test-CommandSuccess -FilePath $PythonPath -Arguments @("-c", "import sys; assert sys.prefix != sys.base_prefix"))) {
        return $false
    }
    return $true
}

function Test-DashboardDependencies {
    param([Parameter(Mandatory = $true)][string]$PythonPath)
    return (Test-CommandSuccess -FilePath $PythonPath -Arguments @(
        "-c", "import fastapi, uvicorn, sqlalchemy, aiosqlite, dotenv, tzdata, aiohttp"
    ))
}

function Install-Requirements {
    param(
        [Parameter(Mandatory = $true)][string]$PythonPath,
        [Parameter(Mandatory = $true)][string]$RequirementsPath
    )
    if (-not (Test-Path -LiteralPath $RequirementsPath -PathType Leaf)) {
        throw "Arquivo requirements.txt não encontrado em: $RequirementsPath"
    }
    Write-Host "[INFO] Instalando dependências de requirements.txt..." -ForegroundColor Cyan
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $global:LASTEXITCODE = 1
        & $PythonPath -m pip install -r $RequirementsPath
        $pipExit = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevEap
    }
    if ($pipExit -ne 0) {
        throw "Falha ao instalar dependências (código: $pipExit)."
    }
}

function New-PortableVenv {
    param(
        [Parameter(Mandatory = $true)][string]$VenvPath,
        [Parameter(Mandatory = $true)][string]$PythonPath,
        [Parameter(Mandatory = $true)][string]$RequirementsPath
    )
    if (Test-Path -LiteralPath $VenvPath) {
        Write-Host "[AVISO] Ambiente virtual .venv inválido ou incompatível com este PC. Removendo e recriando..." -ForegroundColor Yellow
        Remove-Item -LiteralPath $VenvPath -Recurse -Force
        if (Test-Path -LiteralPath $VenvPath) {
            throw "Não foi possível remover a pasta .venv antiga. Feche processos Python e tente novamente."
        }
    } else {
        Write-Host "[INFO] Ambiente virtual .venv não encontrado. Criando automaticamente..." -ForegroundColor Cyan
    }

    $candidates = @(
        @{ Label = "python"; Command = "python"; Prefix = @() },
        @{ Label = "py -3"; Command = "py"; Prefix = @("-3") }
    )

    $created = $false
    foreach ($candidate in $candidates) {
        $probeArgs = @($candidate.Prefix + @("-c", "import sys"))
        if (-not (Test-CommandSuccess -FilePath $candidate.Command -Arguments $probeArgs)) {
            continue
        }

        if (Test-Path -LiteralPath $VenvPath) {
            Remove-Item -LiteralPath $VenvPath -Recurse -Force
        }

        Write-Host "[INFO] Criando .venv usando `"$($candidate.Label)`"..." -ForegroundColor Cyan
        $venvArgs = @($candidate.Prefix + @("-m", "venv", $VenvPath))
        $prevEap = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        try {
            $global:LASTEXITCODE = 1
            & $candidate.Command @venvArgs
            $createExit = $LASTEXITCODE
        } catch {
            $createExit = 1
        } finally {
            $ErrorActionPreference = $prevEap
        }

        if ($createExit -eq 0 -and (Test-VenvHealthy -PythonPath $PythonPath)) {
            $created = $true
            break
        }
    }

    if (-not $created) {
        throw "Não foi possível criar um .venv funcional com `"python`" nem `"py -3`". Verifique se o Python 3 está instalado."
    }

    Install-Requirements -PythonPath $PythonPath -RequirementsPath $RequirementsPath
}

Write-Host "==========================================" -ForegroundColor White
Write-Host "      INICIANDO DASHBOARD WEB G.A.R.      " -ForegroundColor White
Write-Host "==========================================" -ForegroundColor White
Write-Host ""

$exitCode = 0
try {
    if (-not (Test-VenvHealthy -PythonPath $venvPython)) {
        New-PortableVenv -VenvPath $venvDir -PythonPath $venvPython -RequirementsPath $reqFile
    }

    if (-not (Test-DashboardDependencies -PythonPath $venvPython)) {
        Write-Host "[INFO] Dependências do dashboard ausentes ou incompletas. Instalando requirements.txt..." -ForegroundColor Yellow
        Install-Requirements -PythonPath $venvPython -RequirementsPath $reqFile
        if (-not (Test-DashboardDependencies -PythonPath $venvPython)) {
            throw "As dependências do dashboard continuam indisponíveis após a instalação."
        }
    }

    if (-not (Test-Path -LiteralPath $apiEntry -PathType Leaf)) {
        throw "Módulo dashboard_api\main.py não encontrado em: $apiEntry"
    }

    if (-not (Test-Path -LiteralPath $distIndex -PathType Leaf)) {
        Write-Host "[AVISO] Build de produção do frontend (dashboard\dist) não encontrado." -ForegroundColor Yellow
        Write-Host "        A API responderá normalmente em http://127.0.0.1:8000/api/..." -ForegroundColor Yellow
        Write-Host "        Para a interface web, gere o build em dashboard\ (npm run build)." -ForegroundColor Yellow
        Write-Host ""
    }

    Write-Host "[INFO] Dashboard G.A.R disponível em: http://127.0.0.1:8000" -ForegroundColor Green
    Write-Host "[INFO] Pressione Ctrl+C nesta janela para encerrar o servidor." -ForegroundColor Cyan
    Write-Host ""

    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $global:LASTEXITCODE = 1
        & $venvPython -m uvicorn dashboard_api.main:app --host 127.0.0.1 --port 8000
        $exitCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevEap
    }

    Write-Host ""
    Write-Host "[INFO] O servidor do Dashboard foi encerrado (código: $exitCode)." -ForegroundColor Yellow
} catch {
    Write-Host ""
    Write-Host "[ERRO] $($_.Exception.Message)" -ForegroundColor Red
    $exitCode = 1
}

Read-Host "Pressione Enter para fechar"
exit $exitCode
