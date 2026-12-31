$ErrorActionPreference='Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
if (-not (Test-Path -LiteralPath 'node_modules/miniflare/package.json')) {
  $cachedRuntime='C:\Projects\Aspiraa-Autopilot\node_modules\miniflare'
  $cachedFrontend='C:\Projects\aspiraa-v2\node_modules'
  if (-not (Test-Path -LiteralPath "$cachedRuntime/package.json") -or -not (Test-Path -LiteralPath "$cachedFrontend/esbuild/package.json")) { throw 'Dependencies missing. Run npm install from QueueLens first.' }
  $env:QL_MINIFLARE=$cachedRuntime
  $env:QL_NODE_MODULES=$cachedFrontend
}
if (-not (Test-Path -LiteralPath 'public/app.js')) { node scripts/build.mjs; if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' } }
node scripts/preview-local.mjs
