$ErrorActionPreference = 'Stop'
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$Frontend = Join-Path $ProjectRoot 'frontend'

Write-Host '=== MedFamily: verificación local ===' -ForegroundColor Cyan
$node = node --version
Write-Host "Node: $node"
if ([version]($node.TrimStart('v')) -lt [version]'22.0') {
  throw 'Se requiere Node.js 22 o superior.'
}

Push-Location $Frontend
try {
  if (-not (Test-Path '.env')) {
    Write-Warning 'No existe frontend/.env. Copia .env.example y configura URL + clave publicable de Supabase.'
  }
  Write-Host 'Instalando dependencias reproducibles...' -ForegroundColor Yellow
  npm.cmd ci
  if ($LASTEXITCODE -ne 0) { throw 'npm ci falló.' }

  Write-Host 'Ejecutando comprobación TypeScript y compilación Vite...' -ForegroundColor Yellow
  npm.cmd run build
  if ($LASTEXITCODE -ne 0) { throw 'La compilación falló. Revisa los errores anteriores.' }
  if (-not (Test-Path 'dist/index.html')) { throw 'No se generó frontend/dist/index.html.' }
  Write-Host 'COMPILACIÓN CORRECTA. Revisa ahora PRUEBAS.md y PRUEBAS_CLINICAS.md.' -ForegroundColor Green
}
finally {
  Pop-Location
}
