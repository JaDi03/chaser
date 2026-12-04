# Runs the fork replay of one window and width. The pool comes from backtest/windows.json, the RPC from
# config/networks/unichain.json unless REPLAY_RPC is set. Progress goes to fork/<window>-<pool>-w<width>-<run>.log.
# Usage: .\run-fork.ps1 -Window bear -Width 960 [-MaxSteps 3000] [-Run pilot]
param(
  [Parameter(Mandatory = $true)][string]$Window,
  [Parameter(Mandatory = $true)][int]$Width,
  [string]$Pool = 'c4f39378',
  [int]$MaxSteps = 0,
  [string]$Run = (Get-Date -Format 'yyyyMMdd-HHmm')
)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
New-Item -ItemType Directory -Force fork | Out-Null
$w = (Get-Content ..\windows.json -Raw | ConvertFrom-Json).windows | Where-Object { $_.id -eq $Window }
$p = $w.pools | Where-Object { $_.poolId.Substring(2, 8) -eq $Pool }
if (-not $p) { throw "No pool $Pool in window $Window" }
$cfg = Get-Content "..\..\config\networks\$($w.network).json" -Raw | ConvertFrom-Json
$env:REPLAY_WINDOW = $Window
$env:REPLAY_POOL = $Pool
$env:REPLAY_POOL_ID = $p.poolId
$env:REPLAY_CURRENCY0 = $p.currency0
$env:REPLAY_CURRENCY1 = $p.currency1
$env:REPLAY_FEE = "$($p.fee)"
$env:REPLAY_SPACING = "$($p.tickSpacing)"
$env:REPLAY_WIDTH = "$Width"
$env:REPLAY_RUN = $Run
if (-not $env:REPLAY_RPC) { $env:REPLAY_RPC = $cfg.rpcUrl }
if ($MaxSteps -gt 0) { $env:REPLAY_MAX_STEPS = "$MaxSteps" } else { Remove-Item Env:REPLAY_MAX_STEPS -ErrorAction SilentlyContinue }
forge test --match-test test_forkReplay -j 4 -vv
