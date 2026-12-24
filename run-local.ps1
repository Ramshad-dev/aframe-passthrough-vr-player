<#
.SYNOPSIS
    Runs this A-Frame VR Player locally over HTTP.

.DESCRIPTION
    Serves the folder containing this script so the ES modules and A-Frame assets
    load in the browser (opening index.html directly with file:// will not work).

    By default it uses Python's http.server when available, and falls back to a
    small built-in .NET HTTP server (no installation needed) otherwise. The online
    build's "Choose videos" flow works as-is on this local static server.

    Use -Avrp if the companion avrp server is installed and you want the full
    server listing/folder mode (./list/, ./file/, ./thumb/). avrp serves HTTPS
    with a self-signed certificate, so accept the browser warning when prompted.

.EXAMPLE
    .\run-local.ps1

.EXAMPLE
    .\run-local.ps1 -Port 8765 -NoBrowser

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\run-local.ps1

.EXAMPLE
    .\run-local.ps1 -Avrp
#>
param(
    [int]$Port = 8000,
    [switch]$NoBrowser,
    [switch]$Builtin,
    [switch]$Avrp
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot

if ($Avrp -and -not $PSBoundParameters.ContainsKey('Port')) {
    $Port = 5000  # avrp's default port
}
if ($Port -lt 1 -or $Port -gt 65535) {
    throw "Port must be between 1 and 65535."
}
$url = if ($Avrp) { "https://127.0.0.1:$Port/" } else { "http://127.0.0.1:$Port/" }

if ($Avrp) {
    $avrpCmd = Get-Command avrp -ErrorAction SilentlyContinue
    if (-not $avrpCmd) {
        throw "avrp was not found on PATH. Install it from https://github.com/Ramshad-dev/avrp/releases, or run .\run-local.ps1 without -Avrp for the static build."
    }
    Write-Host "Starting avrp --dev in $root" -ForegroundColor Green
    Write-Host "Open $url in your browser (accept the self-signed certificate when prompted; Ctrl+C to stop)." -ForegroundColor DarkGray
    if (-not $NoBrowser) { Start-Process $url }
    Push-Location $root
    try { & $avrpCmd.Source --dev --port $Port } finally { Pop-Location }
    return
}

function Assert-PortFree([int]$portNumber) {
    $probe = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $portNumber)
    try {
        $probe.Start()
    } catch {
        throw "Port $portNumber is already in use. Run with -Port to pick another port."
    } finally {
        $probe.Stop()
    }
}

function Start-BuiltinServer([string]$rootPath, [int]$portNumber) {
    $mimeTypes = @{
        '.html' = 'text/html; charset=utf-8'
        '.htm'  = 'text/html; charset=utf-8'
        '.js'   = 'text/javascript; charset=utf-8'
        '.mjs'  = 'text/javascript; charset=utf-8'
        '.css'  = 'text/css; charset=utf-8'
        '.json' = 'application/json; charset=utf-8'
        '.png'  = 'image/png'
        '.jpg'  = 'image/jpeg'
        '.jpeg' = 'image/jpeg'
        '.gif'  = 'image/gif'
        '.svg'  = 'image/svg+xml'
        '.ico'  = 'image/x-icon'
        '.mp4'  = 'video/mp4'
        '.webm' = 'video/webm'
        '.ogg'  = 'video/ogg'
        '.mov'  = 'video/quicktime'
        '.m3u8' = 'application/vnd.apple.mpegurl'
        '.ts'   = 'video/mp2t'
        '.vtt'  = 'text/vtt'
        '.srt'  = 'text/plain; charset=utf-8'
        '.fnt'  = 'application/octet-stream'
        '.bin'  = 'application/octet-stream'
        '.gltf' = 'model/gltf+json'
        '.glb'  = 'model/gltf-binary'
        '.wasm' = 'application/wasm'
        '.woff' = 'font/woff'
        '.woff2'= 'font/woff2'
        '.ttf'  = 'font/ttf'
    }

    $rootFull = [IO.Path]::GetFullPath($rootPath).TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
    $listener = [System.Net.HttpListener]::new()
    $listener.Prefixes.Add("http://localhost:$portNumber/")
    $listener.Start()
    Write-Host "Using built-in PowerShell HTTP server." -ForegroundColor DarkGray

    try {
        while ($listener.IsListening) {
            $context = $null
            try {
                $context = $listener.GetContext()
                $urlPath = [Uri]::UnescapeDataString($context.Request.Url.AbsolutePath)
                $relative = $urlPath.TrimStart('/')
                if ([string]::IsNullOrEmpty($relative)) { $relative = 'index.html' }

                $fullPath = [IO.Path]::GetFullPath([IO.Path]::Combine($rootFull, $relative))
                if (-not $fullPath.StartsWith($rootFull, [StringComparison]::OrdinalIgnoreCase)) {
                    $context.Response.StatusCode = 403
                    $context.Response.Close()
                    continue
                }
                if ([IO.Directory]::Exists($fullPath)) {
                    $fullPath = [IO.Path]::Combine($fullPath, 'index.html')
                }
                if (-not [IO.File]::Exists($fullPath)) {
                    $context.Response.StatusCode = 404
                    $context.Response.Close()
                    continue
                }

                $bytes = [IO.File]::ReadAllBytes($fullPath)
                $ext = [IO.Path]::GetExtension($fullPath).ToLowerInvariant()
                $context.Response.ContentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { 'application/octet-stream' }
                $context.Response.ContentLength64 = $bytes.Length
                if ($context.Request.HttpMethod -eq 'HEAD') {
                    $context.Response.Close()
                } else {
                    $context.Response.OutputStream.Write($bytes, 0, $bytes.Length)
                    $context.Response.Close()
                }
            } catch {
                if ($context) {
                    try { $context.Response.Close() } catch { }
                }
                if (-not $listener.IsListening) { break }
            }
        }
    } finally {
        $listener.Stop()
        $listener.Close()
    }
}

Assert-PortFree $Port

$pythonCmd = if (-not $Builtin) { Get-Command python -ErrorAction SilentlyContinue }
$pyCmd = if (-not $Builtin -and -not $pythonCmd) { Get-Command py -ErrorAction SilentlyContinue }

if (-not $NoBrowser) { Start-Process $url }
Write-Host "Serving $root at $url" -ForegroundColor Green
Write-Host "Press Ctrl+C to stop." -ForegroundColor DarkGray

Push-Location $root
try {
    if ($pythonCmd) {
        Write-Host "Using $($pythonCmd.Source) (http.server)." -ForegroundColor DarkGray
        & $pythonCmd.Source -m http.server $Port --bind 127.0.0.1
    } elseif ($pyCmd) {
        Write-Host "Using Python launcher (http.server)." -ForegroundColor DarkGray
        & $pyCmd.Source -3 -m http.server $Port --bind 127.0.0.1
    } else {
        Start-BuiltinServer -rootPath $root -portNumber $Port
    }
} finally {
    Pop-Location
}
