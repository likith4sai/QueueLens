$ErrorActionPreference='Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$env:XDG_CONFIG_HOME=Join-Path (Get-Location) '.wrangler/config'
$env:WRANGLER_LOG_PATH=Join-Path (Get-Location) '.wrangler/logs'
$env:WRANGLER_SEND_METRICS='false'
$env:WRANGLER_HIDE_BANNER='true'
$local=Join-Path (Get-Location) 'node_modules/wrangler/bin/wrangler.js'
$fallback='C:\Projects\Aspiraa-Autopilot\node_modules\wrangler\bin\wrangler.js'
if(Test-Path -LiteralPath $local){$cli=$local}elseif(Test-Path -LiteralPath $fallback){$cli=$fallback}else{throw 'Wrangler missing. Run npm install first.'}
if(-not(Test-Path -LiteralPath 'public/app.js')){throw 'Frontend bundle missing. Run npm run build first.'}
node $cli dev --local --ip 127.0.0.1 --port 8771 --var PHASE1A_LOCAL:1 --persist-to .wrangler/mvp-state
