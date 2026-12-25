$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
& node (Join-Path $PSScriptRoot 'watchdog.js') | Out-Null
