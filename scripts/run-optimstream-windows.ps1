$ErrorActionPreference = 'Stop'
& node (Join-Path $PSScriptRoot 'optimization-replay.mjs') @args
exit $LASTEXITCODE
