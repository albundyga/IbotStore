[CmdletBinding()]
param(
    [string]$Version,
    [switch]$IncludeLogo,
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

    $branch = (& git rev-parse --abbrev-ref HEAD).Trim()
    if ($branch -ne 'main') {
        Write-Warning "Rama actual: $branch (se recomienda desplegar desde main)."
    }

    $outRoot = Join-Path $repoRoot 'deploy\dashnex'
    $outDir = [System.IO.Path]::GetFullPath((Join-Path $outRoot $Version))
    $allowedPrefix = [System.IO.Path]::GetFullPath($outRoot) + [System.IO.Path]::DirectorySeparatorChar
    if (-not $outDir.StartsWith($allowedPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw 'La ruta de salida no esta dentro de deploy\dashnex.'
    }

    if (Test-Path -LiteralPath $outDir) {
        Remove-Item -LiteralPath $outDir -Recurse -Force
    }
    $siteDir = Join-Path $outDir 'upload'
    New-Item -ItemType Directory -Path $siteDir -Force | Out-Null

    $jsFolderName = "js-$Version"
    $jsSrc = Join-Path $repoRoot 'js'
    $jsDest = Join-Path $siteDir $jsFolderName
    Copy-Item -LiteralPath $jsSrc -Destination $jsDest -Recurse -Force

    $htmlNames = @('index.html', 'catalogo.html', 'cliente.html')
    foreach ($name in $htmlNames) {
        $src = Join-Path $repoRoot $name
        $html = [System.IO.File]::ReadAllText($src, [System.Text.Encoding]::UTF8)
        $html = $html.Replace('./js/', "./$jsFolderName/")
        [System.IO.File]::WriteAllText(
            (Join-Path $siteDir $name),
            $html,
            (New-Object System.Text.UTF8Encoding($false))
        )
    }

    if ($IncludeLogo) {
        Copy-Item -LiteralPath (Join-Path $repoRoot 'logo.png') -Destination (Join-Path $siteDir 'logo.png') -Force
    }

    $files = Get-ChildItem -LiteralPath $siteDir -Recurse -File | Sort-Object FullName
    $manifest = New-Object System.Collections.Generic.List[string]
    $manifest.Add("Dashnex deploy $Version")
    $manifest.Add("Commit: $commit")
    $manifest.Add("Generado: " + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
    $manifest.Add("Incluye logo: $IncludeLogo")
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

    $assetsZip = Join-Path $outDir "dashnex-assets-$Version.zip"
    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    if (Test-Path -LiteralPath $assetsZip) {
        Remove-Item -LiteralPath $assetsZip -Force
    }
    $zip = [System.IO.Compression.ZipFile]::Open(
        $assetsZip,
        [System.IO.Compression.ZipArchiveMode]::Create
    )
    try {
        $jsFiles = Get-ChildItem -LiteralPath $jsDest -Recurse -File | Sort-Object FullName
        foreach ($file in $jsFiles) {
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

    $zip = [System.IO.Compression.ZipFile]::OpenRead($assetsZip)
    $entries = @($zip.Entries | ForEach-Object { $_.FullName })
    $zip.Dispose()
    $firstEntries = ($entries | Select-Object -First 5) -join ', '

    $fullZip = Join-Path $outDir "dashnex-full-$Version.zip"
    if (Test-Path -LiteralPath $fullZip) {
        Remove-Item -LiteralPath $fullZip -Force
    }
    $zip = [System.IO.Compression.ZipFile]::Open(
        $fullZip,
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

    $readmeTemplate = @'
# Despliegue Dashnex {{VERSION}}

Commit: {{COMMIT}}
Generado: {{DATE}}

## Archivos

- `dashnex-assets-{{VERSION}}.zip`: carpeta `{{JSFOLDER}}/` completa (1 archivo para Source Hosting).
- `dashnex-full-{{VERSION}}.zip`: los tres HTML + la carpeta `{{JSFOLDER}}/`. Sirve para intentar una sola subida si tus HTML son archivos de Source Hosting. Si el panel no actualiza las paginas con este ZIP, usar el ZIP de assets y los HTML individuales.
- `upload/index.html`, `upload/catalogo.html`, `upload/cliente.html`: paginas HTML con las referencias al JS versionado.
- `manifest.txt`: hashes SHA-256 de los archivos del paquete.

## Pasos

1. En Dashnex, abrir Website Settings -> Source Hosting.
2. Opcion rapida: subir `dashnex-full-{{VERSION}}.zip` y verificar que se actualicen los tres HTML y la carpeta `{{JSFOLDER}}/`.
3. Si el panel solo acepta assets en el ZIP (o no actualiza las paginas): subir `dashnex-assets-{{VERSION}}.zip`, esperar a que extraiga/guarde la carpeta `{{JSFOLDER}}/` y luego actualizar las tres paginas existentes (sin crear paginas nuevas):
   - `/index.html` con `upload/index.html`
   - `/catalogo.html` con `upload/catalogo.html`
   - `/cliente.html` con `upload/cliente.html`
   Si son Custom Pages, reemplazar el contenido HTML de cada pagina existente. Si son archivos de Source Hosting, subir los tres HTML.
4. Verificar que responda 200: `https://ibotstore.san.co.ve/{{JSFOLDER}}/clienteApp.js`.
5. No cambiar la pagina de inicio: la raiz `/` debe seguir sirviendo `catalogo.html`.
6. Opcional: purgar cache de Cloudflare para `/`, `/index.html`, `/catalogo.html` y `/cliente.html`; luego recargar con Ctrl+F5.

## Notas

- Subir primero el ZIP de JS y despues los HTML. Asi las paginas nunca apuntan a una carpeta que aun no existe.
- No borrar la carpeta vieja `js/` todavia: paginas viejas en cache de navegadores pueden seguir usandola.
- El logo no se incluye salvo que se haya usado `-IncludeLogo`. Produccion ya tiene un `logo.png` optimizado.
- La carpeta `deploy/` no se sube a Git; se regenera con `tools/deploy/build-dashnex.ps1`.
'@
    $readme = $readmeTemplate.Replace('{{VERSION}}', $Version).Replace('{{COMMIT}}', $commit).Replace('{{DATE}}', (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')).Replace('{{JSFOLDER}}', $jsFolderName)
    [System.IO.File]::WriteAllText(
        (Join-Path $outDir 'README-DEPLOY.md'),
        $readme,
        (New-Object System.Text.UTF8Encoding($false))
    )

    Write-Host "OK version=$Version"
    Write-Host "Output=$outDir"
    Write-Host "AssetsZip=$assetsZip ($($entries.Count) files)"
    Write-Host "ZipRootEntries=$firstEntries"
    Write-Host "HTMLPages=$($htmlNames -join ', ')"
}
finally {
    Pop-Location
}
