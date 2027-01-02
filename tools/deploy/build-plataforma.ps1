[CmdletBinding()]
param(
    [string]$Version,
    [switch]$AllowDirty
)

$ErrorActionPreference = 'Stop'
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Split-Path -Parent (Split-Path -Parent $scriptDir)

Push-Location $repoRoot
try {
    if (-not (Test-Path -LiteralPath (Join-Path $repoRoot '.git'))) {
        throw 'No se encontro .git en la raiz del repo.'
    }

    $statusText = (& git status --porcelain 2>$null | Out-String).Trim()
    if ($LASTEXITCODE -ne 0) { throw 'git status fallo.' }
    if ($statusText -and -not $AllowDirty) {
        throw 'Hay cambios sin commit. Haz commit/push o usa -AllowDirty solo para una prueba local.'
    }

    $shortHash = (& git rev-parse --short HEAD).Trim()
    $commit = (& git rev-parse HEAD).Trim()
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo leer el commit actual de Git.' }

    if (-not $Version) {
        $Version = $shortHash
        if ($statusText) {
            $Version = "$shortHash-dirty-" + (Get-Date -Format 'yyyyMMdd-HHmmss')
        }
    }
    if ($Version -notmatch '^[A-Za-z0-9][A-Za-z0-9._-]*$') {
        throw "Version invalida: $Version"
    }

    $sourceDir = Join-Path $repoRoot 'platform'
    foreach ($name in @('index.html', 'app.js', 'supabase.js')) {
        if (-not (Test-Path -LiteralPath (Join-Path $sourceDir $name))) {
            throw "Falta platform/$name."
        }
    }

    $outRoot = Join-Path $repoRoot 'deploy\plataforma'
    $outDir = [System.IO.Path]::GetFullPath((Join-Path $outRoot $Version))
    $allowedPrefix = [System.IO.Path]::GetFullPath($outRoot) + [System.IO.Path]::DirectorySeparatorChar
    if (-not $outDir.StartsWith($allowedPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw 'La ruta de salida no esta dentro de deploy\plataforma.'
    }

    if (Test-Path -LiteralPath $outDir) {
        Remove-Item -LiteralPath $outDir -Recurse -Force
    }
    $siteDir = Join-Path $outDir 'upload'
    $assetsDirName = "plataforma-$Version"
    $assetsDir = Join-Path $siteDir $assetsDirName
    New-Item -ItemType Directory -Path $assetsDir -Force | Out-Null

    $html = [System.IO.File]::ReadAllText(
        (Join-Path $sourceDir 'index.html'),
        [System.Text.Encoding]::UTF8
    )
    if (-not $html.Contains('src="./app.js"')) {
        throw 'platform/index.html no referencia ./app.js.'
    }
    $html = $html.Replace('src="./app.js"', "src=`"./$assetsDirName/app.js`"")
    [System.IO.File]::WriteAllText(
        (Join-Path $siteDir 'index.html'),
        $html,
        (New-Object System.Text.UTF8Encoding($false))
    )

    foreach ($name in @('app.js', 'supabase.js')) {
        Copy-Item -LiteralPath (Join-Path $sourceDir $name) -Destination (Join-Path $assetsDir $name) -Force
    }

    $files = Get-ChildItem -LiteralPath $siteDir -Recurse -File | Sort-Object FullName
    $manifest = New-Object System.Collections.Generic.List[string]
    $manifest.Add("Panel de plataforma san.co.ve $Version")
    $manifest.Add("Commit: $commit")
    $manifest.Add("Generado: " + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
    $manifest.Add("")
    foreach ($file in $files) {
        $relative = $file.FullName.Substring($siteDir.Length + 1)
        $hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash
        $manifest.Add("$hash  $relative")
    }
    [System.IO.File]::WriteAllLines(
        (Join-Path $outDir 'manifest.txt'),
        $manifest,
        (New-Object System.Text.UTF8Encoding($false))
    )

    $zipPath = Join-Path $outDir "san-co-ve-panel-$Version.zip"
    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    if (Test-Path -LiteralPath $zipPath) {
        Remove-Item -LiteralPath $zipPath -Force
    }
    $zip = [System.IO.Compression.ZipFile]::Open(
        $zipPath,
        [System.IO.Compression.ZipArchiveMode]::Create
    )
    try {
        foreach ($file in $files) {
            $relative = $file.FullName.Substring($siteDir.Length + 1).Replace('\', '/')
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $zip,
                $file.FullName,
                $relative,
                [System.IO.Compression.CompressionLevel]::Optimal
            ) | Out-Null
        }
    }
    finally {
        $zip.Dispose()
    }

    $zip = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
    $entries = @($zip.Entries | ForEach-Object { $_.FullName })
    $zip.Dispose()

    $readmeTemplate = @'
# Panel de plataforma san.co.ve {{VERSION}}

Commit: {{COMMIT}}
Generado: {{DATE}}

## Contenido

- `san-co-ve-panel-{{VERSION}}.zip`: `index.html` en la raiz y la carpeta versionada `{{ASSETS}}/` con `app.js` y `supabase.js`.
- `upload/index.html`: pagina de entrada del panel.
- `upload/{{ASSETS}}/`: JavaScript del panel.
- `manifest.txt`: hashes SHA-256 de los archivos.

El panel es independiente del sitio de las tiendas. No reemplaza el contenido de
`ibotstore.san.co.ve` ni el de otros subdominios.

## Publicacion

1. En Dashnex, crear o ubicar el sitio que servira el dominio raiz `san.co.ve`
   (y `www.san.co.ve` si aplica). No subir estos archivos al sitio de las tiendas.
2. Subir `san-co-ve-panel-{{VERSION}}.zip` como Source Hosting / contenido estatico
   de ese sitio. Si el panel pide los archivos por separado, subir `upload/index.html`
   y la carpeta `upload/{{ASSETS}}/` completa.
3. Mapear `san.co.ve` (y `www.san.co.ve`) al sitio en Dashnex y crear el registro DNS
   correspondiente si Dashnex lo indica.
4. Abrir `https://san.co.ve/` e iniciar sesion con un usuario de `plataforma_admins`.
   El acceso se valida dos veces: en la interfaz y en Supabase.
5. Si se actualiza el panel, generar un paquete nuevo y reemplazar el `index.html`
   y la carpeta versionada. La URL del JavaScript cambia con la version, por lo que
   no hace falta purgar la cache de los archivos JS.

## Alcance funcional

- Crear tiendas con su administrador exclusivo, configuracion inicial, grupo
  "Por Asignar" y venta inicial pendiente de pago.
- Registrar ventas y renovaciones con concepto, monto, moneda y duracion definidos
  por el superadmin. No hay planes ni precios fijos.
- Marcar una venta como pagada desde el panel: activa la tienda y calcula el
  vencimiento (extiende desde la fecha de vencimiento vigente si la tienda ya estaba
  activa).
- Suspender una tienda: su catalogo deja de ser publico.
- Ver el listado de tiendas y el historial de ventas.

No hay cobro automatico ni expiracion automatica de tiendas: el pago se registra
manualmente y la activacion se hace al confirmarlo.

## Requisitos de backend

- Tabla y RPCs del parche `supabase/patches/20270102_multitienda_12_plataforma_ventas.sql`.
- Edge Function `plataforma-tiendas` desplegada.
- Al menos un usuario en `public.plataforma_admins` (por defecto el superadmin global).
'@
    $readme = $readmeTemplate.Replace('{{VERSION}}', $Version).Replace('{{COMMIT}}', $commit).Replace('{{DATE}}', (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')).Replace('{{ASSETS}}', $assetsDirName)
    [System.IO.File]::WriteAllText(
        (Join-Path $outDir 'README-DEPLOY.md'),
        $readme,
        (New-Object System.Text.UTF8Encoding($false))
    )

    Write-Host "OK version=$Version"
    Write-Host "Output=$outDir"
    Write-Host "Zip=$zipPath ($($entries.Count) files)"
    Write-Host "ZipEntries=$($entries -join ', ')"
}
finally {
    Pop-Location
}
