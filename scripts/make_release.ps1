# SECURITY: This script handles sensitive data. Do not echo secrets.
# make_release.ps1 — Build all release artifacts and publish to GitHub Releases
# Default: dispatch CI with PowerShell, Git and GitHub CLI. Explicit keys retain local builds.
# Local build prerequisites: Go 1.27.5+, tar, Node.js, Python 3.10+ and Cosign.

param(
    [string]$Version,
    [switch]$Local
)

$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -and -not $Local -and -not $env:AURAGO_RELEASE_SIGNING_KEY) {
    & (Join-Path $PSScriptRoot 'start-release-ci.ps1') -Version $Version
    return
}
$env:GOTOOLCHAIN = 'go1.27.5' # Pin the compiler used by CI and release artifacts.

# ── Banner ────────────────────────────────────────────────────────────────
Write-Host ""
Write-Host "  +--------------------------------------------+" -ForegroundColor Cyan
Write-Host "  |  AuraGo Release Builder                     |" -ForegroundColor Cyan
Write-Host "  |  Builds + uploads all release artifacts   |" -ForegroundColor Cyan
Write-Host "  +--------------------------------------------+" -ForegroundColor Cyan
Write-Host ""

# ── Check prerequisites ──────────────────────────────────────────────────
Write-Host "[0/5] Checking prerequisites..." -ForegroundColor Yellow

# Go
try {
    $minGoVersion = [version]"1.27.5"
    $rawGoVersion = ((go version) -split '\s+')[2]
    $goVersionText = $rawGoVersion -replace '^go', ''
    $goVersion = [version]$goVersionText
    if ($goVersion -lt $minGoVersion) {
        throw "Go $minGoVersion or newer is required, found $rawGoVersion"
    }
    Write-Host "    Go: $rawGoVersion" -ForegroundColor Green
} catch {
    Write-Host "[ERROR] $_" -ForegroundColor Red
    Write-Host "        Install Go 1.27.5+ from https://go.dev/dl/" -ForegroundColor Yellow
    exit 1
}

# GitHub CLI
try {
    $ghVersion = (gh --version | Select-Object -First 1)
    Write-Host "    GitHub CLI: $ghVersion" -ForegroundColor Green
} catch {
    Write-Host "[ERROR] GitHub CLI (gh) not found. Install from https://cli.github.com" -ForegroundColor Red
    Write-Host "         Then run: gh auth login" -ForegroundColor Yellow
    exit 1
}

# tar
try {
    $null = tar --version 2>$null
    Write-Host "    tar: OK" -ForegroundColor Green
} catch {
    Write-Host "[ERROR] tar not found. Requires Windows 10 Build 17063 or later." -ForegroundColor Red
    exit 1
}

& (Join-Path $PSScriptRoot 'sign-release-checksums.ps1') -CheckPrerequisites
$releasePython = & (Join-Path $PSScriptRoot 'find-release-python.ps1')
Write-Host "    Python: $releasePython" -ForegroundColor Green
& $releasePython (Join-Path $PSScriptRoot 'build-release-verifier.py') --scripts-only --require-published
if ($LASTEXITCODE -ne 0) { throw 'The pinned bootstrap must be published before building an application release.' }

Write-Host ""

# ── Version tag ──────────────────────────────────────────────────────────
if ([string]::IsNullOrEmpty($Version)) {
    $dateStr = Get-Date -Format "yyyy.MM.dd"
    $Version = "v$dateStr"
    Write-Host "  Release tag [$Version]: " -NoNewline -ForegroundColor Cyan
    $input = Read-Host
    if (-not [string]::IsNullOrEmpty($input)) {
        $Version = $input
    }
}

Write-Host "  Release: $Version" -ForegroundColor Cyan
Write-Host ""

# ── Prepare output dirs ──────────────────────────────────────────────────
$scriptDir = Split-Path -Parent $PSScriptRoot
Set-Location $scriptDir

$buildID = (git rev-parse --verify HEAD).Trim()
$buildTime = (git show -s --format=%cI HEAD).Trim()
if ($LASTEXITCODE -ne 0 -or -not $buildID -or -not $buildTime) { throw 'Unable to resolve release source identity.' }
if (git status --porcelain --untracked-files=normal) { throw 'Refusing to build release artifacts from a dirty worktree.' }
$existingTag = git ls-remote --tags origin "refs/tags/$Version"
if ($LASTEXITCODE -ne 0) { throw 'Cannot check the remote release tag.' }
if ($existingTag) { throw "Release tag $Version already exists; choose a new version." }
$mainLdFlags = "-s -w -X aurago/internal/buildinfo.BuildID=$buildID -X aurago/internal/buildinfo.BuildVCSRevision=$buildID -X aurago/internal/buildinfo.BuildVCSTime=$buildTime -X aurago/internal/buildinfo.BuildVCSModified=false"
$hostGoOS = (go env GOHOSTOS).Trim()
$hostGoArch = (go env GOHOSTARCH).Trim()
$env:GOOS = $hostGoOS
$env:GOARCH = $hostGoArch

function Get-Sha256Hex {
    param([string]$Path)
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $stream = [IO.File]::OpenRead($Path)
    try {
        $bytes = $sha.ComputeHash($stream)
        return -join ($bytes | ForEach-Object { $_.ToString("x2") })
    } finally {
        $stream.Dispose()
        $sha.Dispose()
    }
}

$svgRuntimeInputs = @('windows-amd64', 'linux-amd64') | ForEach-Object {
    $name = "svg-runtime-$_.zip"
    $path = Join-Path $scriptDir "disposable/_svg-runtime-release/$name"
    if (!(Test-Path -LiteralPath $path -PathType Leaf)) {
        throw "Missing $name. Build the Vulkan packages with the native release workflow before publishing."
    }
    Get-Item -LiteralPath $path
}
$svgRuntimeAssets = @($svgRuntimeInputs | ForEach-Object { "deploy\$($_.Name)" })

# A GPL-3.0-incompatible module linked into the binary blocks the release (licences/AGENTS.md).
go test ./internal/audit -run 'TestLinkedGoModulesHaveGPL3CompatibleLicenses' -count=1
if ($LASTEXITCODE -ne 0) { throw 'A module linked into cmd/aurago, cmd/remote or cmd/config-merger has no reviewed GPL-3.0-compatible licence; nothing was built.' }

if (Test-Path "deploy") {
    Get-ChildItem -LiteralPath 'deploy' -Force |
        Where-Object { $_.Name -notin @('docker', 'dyndns', 'phonon') } |
        ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force }
}
New-Item -ItemType Directory -Force -Path "deploy" | Out-Null
foreach ($package in $svgRuntimeInputs) {
    Copy-Item -LiteralPath $package.FullName -Destination 'deploy'
    $platform = if ($package.Name -eq 'svg-runtime-windows-amd64.zip') { 'Windows' } else { 'Linux' }
    $checksum = Get-Sha256Hex $package.FullName
    $mainLdFlags += " -X aurago/internal/llamacpp.svgRuntime${platform}Vulkan=$($package.Length):$checksum"
}
$mainLdFlags += " -X aurago/internal/llamacpp.svgRuntimeRelease=$Version"
if (-not (Test-Path "bin")) {
    New-Item -ItemType Directory -Force -Path "bin" | Out-Null
}

# ── Step 1: Pack resources.dat ───────────────────────────────────────────
Write-Host "[1/5] Packing resources.dat ..." -ForegroundColor Yellow
& $releasePython (Join-Path $scriptDir 'scripts\prepare-phonon.py') --pack
if ($LASTEXITCODE -ne 0) { throw 'Pinned Phonon resources are missing or invalid; nothing was published.' }
$phononManifest = Get-Content -LiteralPath (Join-Path $scriptDir 'internal\phonon\manifest.json') -Raw | ConvertFrom-Json
$phononPackages = @('deploy\phonon-model.dat') + @($phononManifest.runtimes | ForEach-Object { 'deploy\phonon-runtime_' + $_.target + '.dat' })

$tmpStage = Join-Path $env:TEMP "aurago-release-$([guid]::NewGuid().ToString().Substring(0,8))"
try {
$stagingDirs = @(
    "agent_workspace\skills",
    "agent_workspace\tools",
    "agent_workspace\workdir\attachments",
    "assets\media_samples",
    "assets\mission_samples",
    "assets\cheatsheet_samples",
    "assets\skill_samples",
    "data\vectordb",
    "log",
    "prompts"
)

foreach ($dir in $stagingDirs) {
    $path = Join-Path $tmpStage $dir
    $null = New-Item -ItemType Directory -Force -Path $path
}

# Copy each source directory's contents into its pre-created staging directory.
# Copy-Item "dir" onto an existing "dir" nests it (dir\dir\...), so copy "dir\*".
$stagedSources = @(
    "agent_workspace\skills",
    "agent_workspace\tools",
    "agent_workspace\workdir\attachments",
    "assets\media_samples",
    "assets\mission_samples",
    "assets\cheatsheet_samples",
    "assets\skill_samples",
    "prompts"
)
foreach ($dir in $stagedSources) {
    if (Test-Path -LiteralPath $dir) {
        Copy-Item -Path (Join-Path $dir '*') -Destination (Join-Path $tmpStage $dir) -Recurse -Force
    }
}

# Strip skill credential files
$creds = @("client_secret.json", "client_secrets.json", "token.json")
foreach ($f in $creds) {
    $path = Join-Path $tmpStage "agent_workspace\skills\$f"
    if (Test-Path $path) {
        Remove-Item -Force $path
    }
}

# Fail before packaging if the first-run seeders would not find their manifests
# or any staged directory was nested into itself.
$requiredStagedFiles = @(
    "assets\media_samples\metadata.json",
    "assets\mission_samples\metadata.json",
    "assets\cheatsheet_samples\metadata.json",
    "assets\skill_samples\metadata.json",
    "agent_workspace\skills\aurago_tools.py",
    "prompts\tools_manuals"
)
foreach ($file in $requiredStagedFiles) {
    if (!(Test-Path -LiteralPath (Join-Path $tmpStage $file))) {
        throw "Staged resources are missing $file; resources.dat would not seed sample content."
    }
}
foreach ($dir in $stagedSources) {
    $leaf = Split-Path $dir -Leaf
    if ((Test-Path -LiteralPath (Join-Path $tmpStage "$dir\$leaf")) -and !(Test-Path -LiteralPath (Join-Path $dir $leaf))) {
        throw "Staged resources nested $dir into $dir\$leaf."
    }
}

# Copy data/vectordb and log (empty dirs already created)

# Strip sensitive values from config template
$configContent = Get-Content "config_template.yaml" -Raw
$configContent = $configContent -replace 'api_key: "sk-[^"]*"', 'api_key: ""'
$configContent = $configContent -replace 'bot_token: "[^"]*"', 'bot_token: ""'
$configContent = $configContent -replace 'access_token: "[^"]*"', 'access_token: ""'
Set-Content -Path (Join-Path $tmpStage "config.yaml") -Value $configContent

# GPL-3.0 combined work: the licence texts and notices travel with every binary.
Copy-Item -LiteralPath 'LICENSE', 'licences\THIRD_PARTY_NOTICES.md' -Destination $tmpStage -Force
$null = New-Item -ItemType Directory -Force -Path (Join-Path $tmpStage 'licences')
Copy-Item -LiteralPath 'licences\texts' -Destination (Join-Path $tmpStage 'licences') -Recurse -Force
Copy-Item -LiteralPath 'licences\linked-go-modules.tsv' -Destination (Join-Path $tmpStage 'licences') -Force

# Create tar.gz
node scripts/build-ui-bundles.js
if ($LASTEXITCODE -ne 0) { throw 'UI bundle generation failed.' }
go run ./cmd/assetpack -out deploy -stage (Join-Path $tmpStage 'assets/web') -release $Version
if ($LASTEXITCODE -ne 0) { throw 'Version-bound web asset packaging failed.' }
$assetLdFlags = (Get-Content -LiteralPath 'deploy/web-assets.ldflags' -Raw).Trim()
$assetArchive = (Get-Content -LiteralPath 'deploy/web-assets.name' -Raw).Trim()
$webReleaseAssets = @(('deploy\' + $assetArchive), 'deploy\web-assets.json')
$resourcesOut = Join-Path $scriptDir "deploy\resources.dat"
tar -czf $resourcesOut -C $tmpStage .
if ($LASTEXITCODE -ne 0) {
    throw "Failed to create deploy\resources.dat"
}
} finally {
    if (Test-Path -LiteralPath $tmpStage) {
        Get-ChildItem -LiteralPath $tmpStage -File -Force -Recurse -ErrorAction SilentlyContinue |
            ForEach-Object { $_.IsReadOnly = $false }
        Remove-Item -LiteralPath $tmpStage -Recurse -Force -ErrorAction Stop
    }
}

tar -tzf $resourcesOut | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw "deploy\resources.dat is not a readable tar.gz archive"
}
$resourceEntries = @(tar -tzf $resourcesOut)
foreach ($notice in @('./LICENSE', './THIRD_PARTY_NOTICES.md', './licences/texts/GPL-3.0-only.txt', './licences/linked-go-modules.tsv')) {
    if ($resourceEntries -notcontains $notice) { throw "resources.dat lacks $notice; nothing was published." }
}
Write-Host "    -> deploy\resources.dat" -ForegroundColor Green

# ── Step 2: Compile all binaries ─────────────────────────────────────────
Write-Host ""
Write-Host "[2/5] Compiling binaries (cross-compilation for all platforms)..." -ForegroundColor Yellow
Write-Host ""

$env:CGO_ENABLED = "0"

& $releasePython (Join-Path $scriptDir 'scripts\build-release-verifier.py') --check
if ($LASTEXITCODE -ne 0) { throw 'Release verifier bootstrap differs from reviewed pins; nothing was published.' }
$verifierPackages = @(Get-ChildItem -LiteralPath (Join-Path $scriptDir 'deploy/release-verifier') -Filter 'release-verifier_*')
if ($verifierPackages.Count -ne 6) { throw 'Expected six release verifier packages' }

# Build the pinned helper and embed its reviewed checksums before AuraGo.
go run ./scripts/build-gog.go -out deploy/gog
if ($LASTEXITCODE -ne 0) { throw "Managed gog build failed" }
$gogPackages = @(Get-ChildItem -LiteralPath (Join-Path $scriptDir 'deploy/gog') -Filter 'gog-*.zip')
if ($gogPackages.Count -ne 6) { throw "Expected six gog platform packages" }
# Helper function for building
function Build-Binary {
    param(
        [string]$Output,
        [string]$Target
    )
    $fullOutput = Join-Path $scriptDir $Output
    Write-Host "    -> $Output" -ForegroundColor Green
    $binaryFlags = "-s -w"
    if ($Target -eq "./cmd/aurago/") { $binaryFlags = "$mainLdFlags $assetLdFlags" }
    if ($Target -eq "./cmd/remote/") { $binaryFlags += " -X main.BuildVersion=$Version" }
    go build -buildvcs=false -trimpath "-ldflags=$binaryFlags" -o $fullOutput $Target
    if ($LASTEXITCODE -ne 0) {
        throw "Build failed for $Output"
    }
}

# Build portable servers before AuraGo. The signed release manifest covers
# the published files. The verified AuraGo binary pins each exact digest.
$wasbasAssets = @()
$wasbasPins = @($Version)
$env:CGO_ENABLED = "0"
foreach ($os in @('windows', 'darwin', 'linux')) {
    foreach ($arch in @('amd64', 'arm64')) {
        $env:GOOS = $os
        $env:GOARCH = $arch
        $targetName = "${os}_${arch}"
        $asset = "deploy\wasbas-server_$targetName"
        if ($os -eq 'windows') { $asset += '.exe' }
        Build-Binary -Output $asset -Target './cmd/wasbas-server/'
        $wasbasAssets += $asset
        $digest = (Get-FileHash -LiteralPath $asset -Algorithm SHA256).Hash.ToLowerInvariant()
        $wasbasPins += "$targetName=$digest"
    }
}
$mainLdFlags += " -X aurago/internal/server.wasbasRuntimePins=$($wasbasPins -join ',')"

# Pin the separate privileged service in the signed client before building it.
$diskServiceAssets = @()
$diskPins = @($Version)
foreach ($diskTarget in @('linux/amd64', 'linux/arm64', 'windows/amd64', 'windows/arm64')) {
    $env:GOOS, $env:GOARCH = $diskTarget.Split('/')
    $extension = if ($env:GOOS -eq 'windows') { '.exe' } else { '' }
    $diskAsset = "deploy\aurago-disk-service_$($env:GOOS)_$($env:GOARCH)$extension"
    Build-Binary -Output $diskAsset -Target './cmd/aurago-disk-service/'
    $diskServiceAssets += $diskAsset
    $digest = (Get-FileHash -LiteralPath $diskAsset -Algorithm SHA256).Hash.ToLowerInvariant()
    $diskPins += "$($env:GOOS)_$($env:GOARCH)=$digest"
}
$mainLdFlags += " -X aurago/internal/setup.diskServicePins=$($diskPins -join ',')"

# ── Linux amd64 ──
Write-Host "  Linux amd64..." -ForegroundColor Cyan
$env:GOOS = "linux"
$env:GOARCH = "amd64"
Build-Binary -Output "bin\aurago_linux" -Target "./cmd/aurago/"
Build-Binary -Output "bin\config-merger_linux" -Target "./cmd/config-merger/"
Build-Binary -Output "bin\aurago-remote_linux" -Target "./cmd/remote/"
# ── Linux arm64 ──
Write-Host "  Linux arm64..." -ForegroundColor Cyan
$env:GOOS = "linux"
$env:GOARCH = "arm64"
Build-Binary -Output "bin\aurago_linux_arm64" -Target "./cmd/aurago/"
Build-Binary -Output "bin\config-merger_linux_arm64" -Target "./cmd/config-merger/"
Build-Binary -Output "bin\aurago-remote_linux_arm64" -Target "./cmd/remote/"

# ── macOS amd64 ──
Write-Host "  macOS amd64..." -ForegroundColor Cyan
$env:GOOS = "darwin"
$env:GOARCH = "amd64"
Build-Binary -Output "deploy\aurago_darwin_amd64" -Target "./cmd/aurago/"
Build-Binary -Output "deploy\aurago-remote_darwin_amd64" -Target "./cmd/remote/"

# ── macOS arm64 ──
Write-Host "  macOS arm64..." -ForegroundColor Cyan
$env:GOOS = "darwin"
$env:GOARCH = "arm64"
Build-Binary -Output "deploy\aurago_darwin_arm64" -Target "./cmd/aurago/"
Build-Binary -Output "deploy\aurago-remote_darwin_arm64" -Target "./cmd/remote/"

# ── Windows amd64 ──
Write-Host "  Windows amd64..." -ForegroundColor Cyan
$env:GOOS = "windows"
$env:GOARCH = "amd64"
Build-Binary -Output "deploy\aurago_windows_amd64.exe" -Target "./cmd/aurago/"
Build-Binary -Output "deploy\aurago-remote_windows_amd64.exe" -Target "./cmd/remote/"

# ── Windows arm64 ──
Write-Host "  Windows arm64..." -ForegroundColor Cyan
$env:GOOS = "windows"
$env:GOARCH = "arm64"
Build-Binary -Output "deploy\aurago_windows_arm64.exe" -Target "./cmd/aurago/"
Build-Binary -Output "deploy\aurago-remote_windows_arm64.exe" -Target "./cmd/remote/"


node scripts/check-web-assets.mjs 'deploy/aurago_windows_amd64.exe' 'bin/aurago_linux'
if ($LASTEXITCODE -ne 0) { throw 'Release binary/resource budget verification failed.' }

# Copy install.sh
Copy-Item "install.sh" "deploy\install.sh" -Force
Copy-Item "update.sh" "deploy\update.sh" -Force
Copy-Item "repair-update.sh" "deploy\repair-update.sh" -Force
Write-Host "    -> deploy\install.sh" -ForegroundColor Green
Write-Host "    -> deploy\update.sh" -ForegroundColor Green

$requiredPortableAssets = @(
    "deploy\resources.dat",
    "deploy\install.sh",
    "deploy\update.sh"
)
$requiredPortableAssets += $webReleaseAssets
$requiredPortableAssets += $diskServiceAssets
$requiredPortableAssets += $wasbasAssets
foreach ($file in $requiredPortableAssets) {
    $fullPath = Join-Path $scriptDir $file
    $minimumBytes = if ($file -eq 'deploy\web-assets.json') { 64 } else { 1024 }
    if (!(Test-Path -LiteralPath $fullPath) -or (Get-Item -LiteralPath $fullPath).Length -lt $minimumBytes) {
        throw "Required release asset is missing or unexpectedly small: $file"
    }
}

Write-Host "  Generating SHA256SUMS..." -ForegroundColor Cyan
$checksumFiles = @(
    "deploy\resources.dat",
    "deploy\install.sh",
    "deploy\update.sh",
    "bin\aurago_linux",
    "bin\aurago_linux_arm64",
    "bin\config-merger_linux",
    "bin\config-merger_linux_arm64",
    "bin\aurago-remote_linux",
    "bin\aurago-remote_linux_arm64",
    "deploy\aurago_darwin_amd64",
    "deploy\aurago_darwin_arm64",
    "deploy\aurago-remote_darwin_amd64",
    "deploy\aurago-remote_darwin_arm64",
    "deploy\aurago_windows_amd64.exe",
    "deploy\aurago_windows_arm64.exe",
    "deploy\aurago-remote_windows_amd64.exe",
    "deploy\aurago-remote_windows_arm64.exe"
)
$checksumFiles += @($gogPackages | ForEach-Object { 'deploy\gog\' + $_.Name })
$checksumFiles += $phononPackages
$checksumFiles += $svgRuntimeAssets
$checksumFiles += 'deploy\repair-update.sh'
$checksumFiles += @($verifierPackages | ForEach-Object { 'deploy\release-verifier\' + $_.Name })
$rotationAssets = @('deploy\release-keyring.json', 'deploy\release-keyring.json.sig') | Where-Object { Test-Path -LiteralPath $_ }
$checksumFiles += $rotationAssets
$checksumFiles += $webReleaseAssets
$checksumFiles += $diskServiceAssets
$checksumFiles += $wasbasAssets
$checksumLines = foreach ($file in $checksumFiles) {
    $fullPath = Join-Path $scriptDir $file
    if (Test-Path $fullPath) {
        $hash = Get-Sha256Hex $fullPath
        "{0}  {1}" -f $hash, [IO.Path]::GetFileName($file)
    }
}
# Write LF-only, BOM-less text: Set-Content emits CRLF, and GNU coreutils 8.x
# `sha256sum -c --ignore-missing` then verifies nothing on the user's machine.
[IO.File]::WriteAllText((Join-Path $scriptDir 'deploy\SHA256SUMS'), (($checksumLines -join "`n") + "`n"), [Text.UTF8Encoding]::new($false))
Write-Host "    -> deploy\SHA256SUMS" -ForegroundColor Green
& (Join-Path $scriptDir 'scripts\sign-release-checksums.ps1') -Manifest (Join-Path $scriptDir 'deploy\SHA256SUMS')
& $releasePython (Join-Path $scriptDir 'scripts\build-release-verifier.py') --scripts-only --verify-manifest (Join-Path $scriptDir 'deploy\SHA256SUMS')
if ($LASTEXITCODE -ne 0) { throw 'Release signature is not trusted by automatic installers; nothing was published.' }

# Reset env
$env:GOOS = "windows"
$env:GOARCH = "amd64"

Write-Host ""

# ── Step 3: Commit & push code ───────────────────────────────────────────
Write-Host "[3/5] Verifying published source..." -ForegroundColor Yellow

if (git status --porcelain --untracked-files=normal) {
    git status --short --untracked-files=normal
    throw 'Generated release inputs changed; review and commit them before publishing.'
}
if ($env:GITHUB_ACTIONS -ne 'true') {
    git push origin HEAD:refs/heads/main
    if ($LASTEXITCODE -ne 0) { throw 'Source publication failed; no release was created.' }
}
Write-Host "    Reviewed source ready: $buildID" -ForegroundColor Green

Write-Host ""

# ── Step 4: Create GitHub Release and upload assets ──────────────────────
Write-Host "[4/5] Creating GitHub Release $Version ..." -ForegroundColor Yellow
Write-Host ""

# Collect existing assets
$assets = @()
$assetPaths = @(
    "deploy\resources.dat",
    "deploy\SHA256SUMS",
    "deploy\SHA256SUMS.sig",
    "deploy\SHA256SUMS.pem",
    "bin\aurago_linux",
    "bin\aurago_linux_arm64",
    "bin\config-merger_linux",
    "bin\config-merger_linux_arm64",
    "bin\aurago-remote_linux",
    "bin\aurago-remote_linux_arm64",
    "deploy\aurago_darwin_amd64",
    "deploy\aurago_darwin_arm64",
    "deploy\aurago-remote_darwin_amd64",
    "deploy\aurago-remote_darwin_arm64",
    "deploy\aurago_windows_amd64.exe",
    "deploy\aurago_windows_arm64.exe",
    "deploy\aurago-remote_windows_amd64.exe",
    "deploy\aurago-remote_windows_arm64.exe",
    "deploy\install.sh",
    "deploy\update.sh"
)

$assetPaths += @($gogPackages | ForEach-Object { 'deploy\gog\' + $_.Name })
$assetPaths += $phononPackages
$assetPaths += $svgRuntimeAssets
$assetPaths += 'deploy\repair-update.sh'
$assetPaths += @($verifierPackages | ForEach-Object { 'deploy\release-verifier\' + $_.Name })
$assetPaths += $rotationAssets
$assetPaths += $webReleaseAssets
$assetPaths += $diskServiceAssets
$assetPaths += $wasbasAssets
foreach ($path in $assetPaths) {
    $fullPath = Join-Path $scriptDir $path
    if (Test-Path $fullPath) {
        $assets += $fullPath
    }
}

$notes = @'
## AuraGo {VERSION}

### Installation

Installation and updates verify release signatures automatically. No Cosign installation, key setup or environment variables are needed.
See [release verification](https://github.com/antibyte/AuraGo/blob/main/documentation/release-signatures.md).

**Verified install (recommended, no Go required):**
```bash
curl -fsSLO https://github.com/antibyte/AuraGo/releases/latest/download/install.sh
bash install.sh
```

**Quick install (runs the script from the main branch):**
```bash
curl -fsSL https://raw.githubusercontent.com/antibyte/AuraGo/main/install.sh | bash
```

**Update existing install:**
```bash
./update.sh
```

### Included binaries
- Linux amd64 / arm64 (main, config-merger, aurago-remote)
- macOS amd64 / arm64 (Apple Silicon)
- Windows x64 / arm64

### License and source

AuraGo's source code is MIT licensed. The binaries of this release link GPL-3.0 code, `go.mau.fi/libsignal` through `go.mau.fi/whatsmeow` and the GPL-3.0 scanners of `github.com/odvcencio/gotreesitter`, so they are distributed as GPL-3.0 combined works.

- Corresponding source: tag [{VERSION}](https://github.com/antibyte/AuraGo/tree/{VERSION}) ([tar.gz](https://github.com/antibyte/AuraGo/archive/refs/tags/{VERSION}.tar.gz)), with the module versions pinned in `go.mod` and `go.sum`.
- License texts and notices: `LICENSE`, `THIRD_PARTY_NOTICES.md` and `licences/` in `resources.dat` and in the Docker image under `/app`, and [online at the tag](https://github.com/antibyte/AuraGo/blob/{VERSION}/licences/THIRD_PARTY_NOTICES.md).
'@
$notes = $notes -replace '\{VERSION\}', $Version

$notesFile = [IO.Path]::GetTempFileName()
[IO.File]::WriteAllText($notesFile, $notes, [Text.UTF8Encoding]::new($false))
try {
    $ghArgs = @("release", "create", $Version) + $assets + @("--draft", "--target", $buildID, "--title", "AuraGo $Version", "--notes-file", $notesFile)
    gh @ghArgs
    if ($LASTEXITCODE -ne 0) { throw 'Release draft creation or asset upload failed.' }
    gh release edit $Version --draft=false --latest
    if ($LASTEXITCODE -ne 0) { throw 'Release publication failed; uploaded assets remain in the draft.' }
    Write-Host "    Release created successfully!" -ForegroundColor Green
} catch {
    Write-Host ""
    Write-Host "[ERROR] gh release create failed. Check:" -ForegroundColor Red
    Write-Host "         - gh auth status (must be logged in)" -ForegroundColor Yellow
    Write-Host "         - Tag $Version may already exist (run: gh release delete $Version)" -ForegroundColor Yellow
    exit 1
} finally { Remove-Item -LiteralPath $notesFile -Force -ErrorAction SilentlyContinue }

Write-Host ""

# ── Step 5: Cleanup old releases ─────────────────────────────────────────
Write-Host "[5/5] Cleaning up old releases (keeping latest 3)..." -ForegroundColor Yellow

if ($env:AURAGO_KEEP_RELEASES -eq '1') {
    Write-Host '    Keeping all existing releases and tags.' -ForegroundColor Gray
} else { try {
    $releases = gh release list --limit 100 --exclude-drafts --exclude-pre-releases --json tagName | ConvertFrom-Json
    $toDelete = $releases | Where-Object { $_.tagName -match '^v[0-9]' } | Select-Object -Skip 3
    foreach ($rel in $toDelete) {
        Write-Host "    Deleting old release: $($rel.tagName)" -ForegroundColor Gray
        # Keep the tag: every GPL-3.0 release links it as its corresponding source.
        gh release delete $rel.tagName --yes 2>$null
    }
} catch {
    Write-Host "    Could not cleanup old releases (non-fatal)" -ForegroundColor Gray
} }

Write-Host ""
Write-Host "Verifying release..." -ForegroundColor Yellow
$releaseInfo = gh release view $Version --json tagName,url | ConvertFrom-Json
Write-Host "  Tag: $($releaseInfo.tagName) | $($releaseInfo.url)" -ForegroundColor Green
Write-Host ""
Write-Host "  --- Release $Version published successfully ---" -ForegroundColor Cyan
