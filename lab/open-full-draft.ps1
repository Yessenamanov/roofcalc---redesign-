$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$server = Join-Path $root 'prototype\serve-preview.mjs'
$chrome = Join-Path ${env:ProgramFiles} 'Google\Chrome\Application\chrome.exe'
$profile = Join-Path $env:LOCALAPPDATA 'RoofCalcFullDraftLab\Profile'
$port = 4282
try {
    if (-not (Test-Path -LiteralPath $server) -or -not (Test-Path -LiteralPath $chrome)) { throw 'Не найден калькулятор или Google Chrome.' }
    $listener = Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($listener) {
        $owner = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
        if ($owner.Name -ne 'node.exe' -or -not $owner.CommandLine.Contains($server)) { throw 'Порт локального калькулятора занят другой программой. Запуск остановлен.' }
    } else {
        Start-Process -FilePath (Get-Command node.exe).Source -ArgumentList @('"' + $server + '"', "$port") -WindowStyle Hidden | Out-Null
        $ready = $false
        for ($i = 0; $i -lt 40; $i++) {
            Start-Sleep -Milliseconds 150
            $listener = Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($listener) {
                $owner = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
                if ($owner.Name -eq 'node.exe' -and $owner.CommandLine.Contains($server)) { $ready = $true; break }
                throw 'Порт локального калькулятора занят другой программой. Запуск остановлен.'
            }
        }
        if (-not $ready) { throw 'Не удалось запустить локальный калькулятор.' }
    }
    Start-Process -FilePath $chrome -ArgumentList @('--user-data-dir="' + $profile + '"', '--no-first-run', '--no-default-browser-check', '--app=http://127.0.0.1:4282/lab/') | Out-Null
} catch {
    Add-Type -AssemblyName PresentationFramework
    [System.Windows.MessageBox]::Show($_.Exception.Message, 'RoofCalc — Redesign Lab') | Out-Null
    exit 1
}
