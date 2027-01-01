@echo off
REM SECURITY: This script handles sensitive data. Do not echo secrets.
REM make_release.bat -- Build all release artifacts and publish to GitHub Releases
REM Default: dispatch the verified GitHub Actions build; explicit keys retain local builds.
REM
REM Usage:
REM   make_release.bat            -> prompts for version tag (default: v{YYYY.MM.DD})
REM   make_release.bat v1.2.3     -> uses given tag directly
REM
REM Prerequisites:
REM   - Go 1.27.5+  (https://go.dev)
REM   - gh CLI    (https://cli.github.com) -- run "gh auth login" once
REM   - tar       (built-in Windows 10 Build 17063+)
REM   - Python 3.10+ (py launcher, python or python3)

setlocal enabledelayedexpansion
cd /d "%~dp0.." || exit /b 1
if /i "%GITHUB_ACTIONS%"=="true" goto local_release
if defined AURAGO_RELEASE_SIGNING_KEY goto local_release
powershell -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0make_release.ps1" %*
exit /b %ERRORLEVEL%
:local_release
set "MIN_GO_VERSION=1.27.5"
REM Pin the compiler used by CI and release artifacts.
set "GOTOOLCHAIN=go1.27.5"

echo.
echo  +--------------------------------------------+
echo  ^|  AuraGo Release Builder                   ^|
echo  ^|  Builds + uploads all release artifacts   ^|
echo  +--------------------------------------------+
echo.

REM -- [0/5] Check prerequisites
echo [0/5] Checking prerequisites...

where go >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Go not found in PATH. Install from https://go.dev/dl/
    exit /b 1
)
for /f "tokens=3" %%v in ('go version') do set "FOUND_GO_VERSION=%%v"
echo     Go: !FOUND_GO_VERSION!
powershell -nologo -noprofile -command "$v = $env:FOUND_GO_VERSION -replace '^go',''; if ([version]$v -lt [version]$env:MIN_GO_VERSION) { exit 1 }"
if errorlevel 1 (
    echo [ERROR] Go !MIN_GO_VERSION! or newer is required for release builds. Install from https://go.dev/dl/
    exit /b 1
)

where gh >nul 2>&1
if errorlevel 1 (
    echo [ERROR] GitHub CLI not found. Install from https://cli.github.com
    echo         Then run: gh auth login
    exit /b 1
)
echo     GitHub CLI: OK

where tar >nul 2>&1
if errorlevel 1 (
    echo [ERROR] tar not found. Requires Windows 10 Build 17063 or later.
    exit /b 1
)
echo     tar: OK
powershell -nologo -noprofile -ExecutionPolicy Bypass -File "%~dp0sign-release-checksums.ps1" -CheckPrerequisites
if errorlevel 1 (
    echo [ERROR] Release signing is not ready. Run scripts\setup-release-signing.ps1 first.
    exit /b 1
)
set "RELEASE_PYTHON="
for /f "delims=" %%P in ('powershell -nologo -noprofile -ExecutionPolicy Bypass -File "%~dp0find-release-python.ps1"') do set "RELEASE_PYTHON=%%P"
if not defined RELEASE_PYTHON (
    echo [ERROR] Python 3.10+ is required to prepare Phonon release resources.
    exit /b 1
)
echo     Python: !RELEASE_PYTHON!
"!RELEASE_PYTHON!" scripts\build-release-verifier.py --scripts-only --require-published || exit /b 1
REM -- A GPL-3.0-incompatible module linked into a release binary blocks the release.
REM    Runs before any dependency install, bundle build or git add.
go test ./internal/audit -run TestLinkedGoModulesHaveGPL3CompatibleLicenses -count=1
if errorlevel 1 (
    echo [ERROR] A module linked into cmd/aurago, cmd/remote or cmd/config-merger has no reviewed GPL-3.0-compatible licence. Nothing was built.
    exit /b 1
)
where node >nul 2>&1
if errorlevel 1 (
    echo     Node.js: not found; skipping CodeMirror bundle build
) else (
    echo     Node.js: OK
    if not exist node_modules (
        where npm >nul 2>&1
        if not errorlevel 1 call npm ci --no-audit --no-fund || exit /b 1
    )
    node scripts\build-codemirror.js || exit /b 1
    git diff --quiet -- ui/js/vendor/codemirror-bundle.esm.js
    if errorlevel 1 (
        echo [ERROR] CodeMirror bundle differs from committed source.
        exit /b 1
    )
    git add -- ui/js/vendor/codemirror-bundle.esm.js || exit /b 1
)
echo.

REM -- Capture reviewed source identity before generated assets modify the tree.
set "BUILD_ID="
set "BUILD_VCS_TIME="
set "BUILD_DIRTY="
for /f "delims=" %%G in ('git rev-parse --verify HEAD 2^>nul') do set "BUILD_ID=%%G"
for /f "delims=" %%G in ('git show -s --format^=%%cI HEAD 2^>nul') do set "BUILD_VCS_TIME=%%G"
for /f "delims=" %%G in ('git status --porcelain --untracked-files^=normal') do set "BUILD_DIRTY=1"
if not defined BUILD_ID (
    echo [ERROR] Unable to resolve release commit identity.
    exit /b 1
)
if not defined BUILD_VCS_TIME (
    echo [ERROR] Unable to resolve release commit time.
    exit /b 1
)
if defined BUILD_DIRTY (
    echo [ERROR] Refusing to build release artifacts from a dirty worktree.
    exit /b 1
)
set "MAIN_LDFLAGS=-s -w -X aurago/internal/buildinfo.BuildID=!BUILD_ID! -X aurago/internal/buildinfo.BuildVCSRevision=!BUILD_ID! -X aurago/internal/buildinfo.BuildVCSTime=!BUILD_VCS_TIME! -X aurago/internal/buildinfo.BuildVCSModified=false"

REM -- Version tag
REM  Compute default date into temp file to avoid single-quote issues in for/f
powershell -nologo -noprofile -command "Get-Date -Format 'yyyy.MM.dd'" > "%TEMP%\aurago_date.txt"
set /p DEFDATE= < "%TEMP%\aurago_date.txt"
del "%TEMP%\aurago_date.txt" 2>nul

if not "%~1"=="" (
    set VERSION=%~1
) else (
    call :find_available_tag "v!DEFDATE!" VERSION
    set /p VERSION="  Release tag [!VERSION!]: "
    if "!VERSION!"=="" call :find_available_tag "v!DEFDATE!" VERSION
)
echo   Release: !VERSION!
echo.

REM -- Prepare output dirs
if not exist deploy mkdir deploy
powershell -nologo -noprofile -command "Get-ChildItem -LiteralPath 'deploy' -Force | Where-Object { $_.Name -notin @('docker', 'dyndns', 'phonon') } | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force }"
if errorlevel 1 (
    echo [ERROR] Failed to clean generated deploy artifacts.
    exit /b 1
)
if not exist bin mkdir bin

REM -- [1/5] Pack resources.dat
echo [1/5] Packing resources.dat ...
"!RELEASE_PYTHON!" scripts\prepare-phonon.py --pack
if errorlevel 1 (
    echo [ERROR] Pinned Phonon resources are missing or invalid. Nothing was published.
    exit /b 1
)

set TMPSTAGE=%TEMP%\aurago-release-%RANDOM%
mkdir "%TMPSTAGE%\agent_workspace\skills"
mkdir "%TMPSTAGE%\agent_workspace\tools"
mkdir "%TMPSTAGE%\agent_workspace\workdir\attachments"
mkdir "%TMPSTAGE%\assets\media_samples"
mkdir "%TMPSTAGE%\assets\mission_samples"
mkdir "%TMPSTAGE%\assets\cheatsheet_samples"
mkdir "%TMPSTAGE%\assets\skill_samples"
mkdir "%TMPSTAGE%\data\vectordb"
mkdir "%TMPSTAGE%\data\embeddings"
mkdir "%TMPSTAGE%\log"

if exist "prompts" (
    xcopy /e /i /q "prompts" "%TMPSTAGE%\prompts" >nul
)
if exist "agent_workspace\skills" (
    xcopy /e /i /q "agent_workspace\skills" "%TMPSTAGE%\agent_workspace\skills" >nul
)
if exist "assets\media_samples" (
    xcopy /e /i /q "assets\media_samples" "%TMPSTAGE%\assets\media_samples" >nul
)
if exist "assets\mission_samples" (
    xcopy /e /i /q "assets\mission_samples" "%TMPSTAGE%\assets\mission_samples" >nul
)
if exist "assets\cheatsheet_samples" (
    xcopy /e /i /q "assets\cheatsheet_samples" "%TMPSTAGE%\assets\cheatsheet_samples" >nul
)
if exist "assets\skill_samples" (
    xcopy /e /i /q "assets\skill_samples" "%TMPSTAGE%\assets\skill_samples" >nul
)
del /f /q "%TMPSTAGE%\agent_workspace\skills\client_secret.json"  2>nul
del /f /q "%TMPSTAGE%\agent_workspace\skills\client_secrets.json" 2>nul
del /f /q "%TMPSTAGE%\agent_workspace\skills\token.json"          2>nul

powershell -nologo -noprofile -command "$ErrorActionPreference='Stop'; $q=[char]34; $content=Get-Content -Raw -LiteralPath 'config_template.yaml'; $content=$content -replace ('api_key: '+$q+'sk-[^'+$q+']*'+$q),('api_key: '+$q+$q); $content=$content -replace ('bot_token: '+$q+'[^'+$q+']*'+$q),('bot_token: '+$q+$q); $content=$content -replace ('access_token: '+$q+'[^'+$q+']*'+$q),('access_token: '+$q+$q); Set-Content -LiteralPath '%TMPSTAGE%\config.yaml' -Value $content"
if errorlevel 1 (
    echo [ERROR] Failed to sanitize config_template.yaml for resources.dat.
    rmdir /s /q "%TMPSTAGE%" 2>nul
    exit /b 1
)

REM GPL-3.0 combined work: the licence texts and notices travel with every binary.
copy /y "LICENSE" "%TMPSTAGE%\LICENSE" >nul || exit /b 1
copy /y "licences\THIRD_PARTY_NOTICES.md" "%TMPSTAGE%\THIRD_PARTY_NOTICES.md" >nul || exit /b 1
xcopy /e /i /q "licences\texts" "%TMPSTAGE%\licences\texts" >nul || exit /b 1
copy /y "licences\linked-go-modules.tsv" "%TMPSTAGE%\licences\linked-go-modules.tsv" >nul || exit /b 1

node scripts\build-ui-bundles.js || exit /b 1
REM Build the approved optional helper before embedding its checksums.
go run ./scripts/build-gog.go -out deploy/gog || exit /b 1
go run ./cmd/assetpack -out deploy -stage "%TMPSTAGE%\assets\web" -release "!VERSION!" || exit /b 1
set /p ASSET_LDFLAGS=<deploy\web-assets.ldflags
set /p ASSET_ARCHIVE=<deploy\web-assets.name

tar -czf "deploy\resources.dat" -C "%TMPSTAGE%" .
if errorlevel 1 (
    echo [ERROR] Failed to create deploy\resources.dat.
    rmdir /s /q "%TMPSTAGE%" 2>nul
    exit /b 1
)
rmdir /s /q "%TMPSTAGE%"
tar -tzf "deploy\resources.dat" >nul
if errorlevel 1 (
    echo [ERROR] deploy\resources.dat is not a readable tar.gz archive.
    exit /b 1
)
REM Whole-entry match in PowerShell: bsdtar writes CRLF, which findstr /x would compare as part of the entry.
powershell -nologo -noprofile -ExecutionPolicy Bypass -Command "$e=@(tar -tzf 'deploy\resources.dat'); foreach ($n in @('./LICENSE','./THIRD_PARTY_NOTICES.md','./licences/texts/GPL-3.0-only.txt','./licences/linked-go-modules.tsv')) { if ($e -notcontains $n) { Write-Host ('[ERROR] deploy\resources.dat lacks ' + $n + '. Nothing was published.'); exit 1 } }"
if errorlevel 1 exit /b 1
echo     [OK] deploy\resources.dat

REM -- [2/5] Compile all binaries
echo.
echo [2/5] Compiling binaries (cross-compilation)...
echo.
set CGO_ENABLED=0

"!RELEASE_PYTHON!" scripts\build-release-verifier.py --check || goto :build_error

set "DISK_PINS=!VERSION!"
for %%O in (linux windows) do (
    set "GOOS=%%O"
    set "EXT="
    if "%%O"=="windows" set "EXT=.exe"
    for %%A in (amd64 arm64) do (
        set "GOARCH=%%A"
        set "DISK_FILE=deploy\aurago-disk-service_%%O_%%A!EXT!"
        go build -buildvcs=false -trimpath -ldflags="-s -w" -o "!DISK_FILE!" ./cmd/aurago-disk-service/ || goto :build_error
        set "DISK_DIGEST="
        for /f %%H in ('powershell -NoProfile -Command "$ErrorActionPreference='Stop'; $sha=[System.Security.Cryptography.SHA256]::Create(); try { $file=[IO.File]::OpenRead($env:DISK_FILE); try { [BitConverter]::ToString($sha.ComputeHash($file)).Replace([string][char]45,[string]::Empty).ToLowerInvariant() } finally { $file.Dispose() } } catch { exit 1 } finally { $sha.Dispose() }"') do set "DISK_DIGEST=%%H"
        if not defined DISK_DIGEST goto :build_error
        set "DISK_PINS=!DISK_PINS!,%%O_%%A=!DISK_DIGEST!"
    )
)
set "MAIN_LDFLAGS=!MAIN_LDFLAGS! -X aurago/internal/setup.diskServicePins=!DISK_PINS!"

echo   Linux amd64...
set "GOOS=linux" & set "GOARCH=amd64"
go build -buildvcs=false -trimpath -ldflags="!MAIN_LDFLAGS! !ASSET_LDFLAGS!" -o "bin\aurago_linux"          ./cmd/aurago/        || goto :build_error
go build -trimpath -ldflags="-s -w" -o "bin\config-merger_linux"   ./cmd/config-merger/ || goto :build_error
go build -trimpath -ldflags="-s -w" -o "bin\aurago-remote_linux"   ./cmd/remote/        || goto :build_error
echo     [OK] Linux amd64

echo   Linux arm64...
set "GOOS=linux" & set "GOARCH=arm64"
go build -buildvcs=false -trimpath -ldflags="!MAIN_LDFLAGS! !ASSET_LDFLAGS!" -o "bin\aurago_linux_arm64"        ./cmd/aurago/        || goto :build_error
go build -trimpath -ldflags="-s -w" -o "bin\config-merger_linux_arm64" ./cmd/config-merger/ || goto :build_error
go build -trimpath -ldflags="-s -w" -o "bin\aurago-remote_linux_arm64" ./cmd/remote/        || goto :build_error
echo     [OK] Linux arm64

echo   macOS amd64...
set "GOOS=darwin" & set "GOARCH=amd64"
go build -buildvcs=false -trimpath -ldflags="!MAIN_LDFLAGS! !ASSET_LDFLAGS!" -o "deploy\aurago_darwin_amd64"        ./cmd/aurago/ || goto :build_error
go build -trimpath -ldflags="-s -w" -o "deploy\aurago-remote_darwin_amd64" ./cmd/remote/ || goto :build_error
echo     [OK] macOS amd64

echo   macOS arm64...
set "GOOS=darwin" & set "GOARCH=arm64"
go build -buildvcs=false -trimpath -ldflags="!MAIN_LDFLAGS! !ASSET_LDFLAGS!" -o "deploy\aurago_darwin_arm64"        ./cmd/aurago/ || goto :build_error
go build -trimpath -ldflags="-s -w" -o "deploy\aurago-remote_darwin_arm64" ./cmd/remote/ || goto :build_error
echo     [OK] macOS arm64

echo   Windows amd64...
set "GOOS=windows" & set "GOARCH=amd64"
go build -buildvcs=false -trimpath -ldflags="!MAIN_LDFLAGS! !ASSET_LDFLAGS!" -o "deploy\aurago_windows_amd64.exe"        ./cmd/aurago/ || goto :build_error
go build -trimpath -ldflags="-s -w" -o "deploy\aurago-remote_windows_amd64.exe" ./cmd/remote/ || goto :build_error
echo     [OK] Windows amd64

echo   Windows arm64...
set "GOOS=windows" & set "GOARCH=arm64"
go build -buildvcs=false -trimpath -ldflags="!MAIN_LDFLAGS! !ASSET_LDFLAGS!" -o "deploy\aurago_windows_arm64.exe"        ./cmd/aurago/ || goto :build_error
go build -trimpath -ldflags="-s -w" -o "deploy\aurago-remote_windows_arm64.exe" ./cmd/remote/ || goto :build_error
echo     [OK] Windows arm64

node scripts\check-web-assets.mjs "deploy\aurago_windows_amd64.exe" "bin\aurago_linux" || exit /b 1

copy "install.sh" "deploy\install.sh" >nul
copy "update.sh" "deploy\update.sh" >nul
copy "repair-update.sh" "deploy\repair-update.sh" >nul || goto :build_error
echo     [OK] deploy\install.sh
echo     [OK] deploy\update.sh

for %%F in (
    "deploy\gog\gog-*.zip"
    "deploy\phonon-model.dat"
    "deploy\phonon-runtime_linux_amd64.dat"
    "deploy\phonon-runtime_linux_arm64.dat"
    "deploy\phonon-runtime_darwin_amd64.dat"
    "deploy\phonon-runtime_darwin_arm64.dat"
    "deploy\phonon-runtime_windows_amd64.dat"
    "deploy\resources.dat"
    "deploy\!ASSET_ARCHIVE!"
    "deploy\install.sh"
    "deploy\update.sh"
) do (
    if not exist "%%~F" (
        echo [ERROR] Required release asset is missing: %%~F
        exit /b 1
    )
    if %%~zF LSS 1024 (
        echo [ERROR] Required release asset is unexpectedly small: %%~F ^(%%~zF bytes^)
        exit /b 1
    )
)

echo   Generating SHA256SUMS...
powershell -nologo -noprofile -command ^
  "$ErrorActionPreference = 'Stop';" ^
  "function Get-Sha256Hex([string]$file) { $sha = [System.Security.Cryptography.SHA256]::Create(); $stream = [IO.File]::OpenRead($file); try { $bytes = $sha.ComputeHash($stream); return -join ($bytes | ForEach-Object { $_.ToString('x2') }); } finally { $stream.Dispose(); $sha.Dispose(); } };" ^
  "$files = @(" ^
  "  'deploy\\resources.dat'," ^
  "  'deploy\\!ASSET_ARCHIVE!'," ^
  "  'deploy\\web-assets.json'," ^
  "  'deploy\\install.sh'," ^
  "  'deploy\\update.sh'," ^
  "  'bin\\aurago_linux'," ^
  "  'bin\\aurago_linux_arm64'," ^
  "  'bin\\config-merger_linux'," ^
  "  'bin\\config-merger_linux_arm64'," ^
  "  'bin\\aurago-remote_linux'," ^
  "  'bin\\aurago-remote_linux_arm64'," ^
  "  'deploy\\aurago_darwin_amd64'," ^
  "  'deploy\\aurago_darwin_arm64'," ^
  "  'deploy\\aurago-remote_darwin_amd64'," ^
  "  'deploy\\aurago-remote_darwin_arm64'," ^
  "  'deploy\\aurago_windows_amd64.exe'," ^
  "  'deploy\\aurago_windows_arm64.exe'," ^
  "  'deploy\\aurago-remote_windows_amd64.exe'," ^
  "  'deploy\\aurago-remote_windows_arm64.exe'" ^
  ");" ^
  "$files += @(Get-ChildItem -LiteralPath deploy/gog -Filter 'gog-*.zip' | ForEach-Object { $_.FullName });" ^
  "$files += @(Get-ChildItem -LiteralPath deploy/release-verifier -Filter 'release-verifier_*' | ForEach-Object { $_.FullName });" ^
  "$files += @('deploy\\repair-update.sh');" ^
  "$files += @('deploy\\aurago-disk-service_linux_amd64','deploy\\aurago-disk-service_linux_arm64','deploy\\aurago-disk-service_windows_amd64.exe','deploy\\aurago-disk-service_windows_arm64.exe');" ^
  "$files += @('deploy\\release-keyring.json','deploy\\release-keyring.json.sig');" ^
  "$files += @('deploy\\phonon-model.dat', 'deploy\\phonon-runtime_linux_amd64.dat', 'deploy\\phonon-runtime_linux_arm64.dat', 'deploy\\phonon-runtime_darwin_amd64.dat', 'deploy\\phonon-runtime_darwin_arm64.dat', 'deploy\\phonon-runtime_windows_amd64.dat');" ^
  "$out = foreach ($file in $files) { if (Test-Path $file) { $hash = Get-Sha256Hex $file; '{0}  {1}' -f $hash, [IO.Path]::GetFileName($file) } };" ^
  "[IO.File]::WriteAllText((Join-Path (Get-Location).Path 'deploy\\SHA256SUMS'), ((@($out) -join [char]10) + [char]10), (New-Object System.Text.UTF8Encoding($false)))"
if errorlevel 1 (
    echo [ERROR] Failed to generate SHA256SUMS.
    exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0sign-release-checksums.ps1" -Manifest "%~dp0..\deploy\SHA256SUMS"
if errorlevel 1 (
    echo [ERROR] Release signing or verification failed. Nothing was published.
    exit /b 1
)
set "GOOS=windows" & set "GOARCH=amd64"
echo.

REM -- [3/5] Commit, tag and push
"!RELEASE_PYTHON!" scripts\build-release-verifier.py --scripts-only --verify-manifest deploy\SHA256SUMS || goto :build_error
echo [3/5] Pushing code and release tag to GitHub...
git add .
git diff-index --quiet HEAD 2>nul
if errorlevel 1 (
    git commit -m "build: release !VERSION!"
    echo     Release commit created.
) else (
    echo     Nothing to commit on main.
)

git rev-parse -q --verify "refs/tags/!VERSION!" >nul 2>&1
if not errorlevel 1 (
    echo [ERROR] Git tag !VERSION! already exists locally.
    echo         Delete it or choose a different release tag.
    exit /b 1
)

git ls-remote --exit-code --tags origin "refs/tags/!VERSION!" >nul 2>&1
if not errorlevel 1 (
    echo [ERROR] Git tag !VERSION! already exists on origin.
    echo         Delete the remote tag/release or choose a different release tag.
    exit /b 1
)

git tag -a "!VERSION!" -m "AuraGo !VERSION!"
if errorlevel 1 (
    echo [ERROR] Failed to create git tag !VERSION!.
    exit /b 1
)

git push origin main "!VERSION!"
if errorlevel 1 (
    echo [ERROR] Failed to push main and tag !VERSION! to origin.
    exit /b 1
)
echo     Code and tag pushed.
echo.

REM -- [4/5] Create GitHub Release
echo [4/5] Creating GitHub Release !VERSION! ...
echo.

REM Release notes go through a file because they span several lines.
set "NOTES_FILE=%TEMP%\aurago-release-notes-!VERSION!.md"
(
    echo ## AuraGo !VERSION!
    echo.
    echo ### Installation
    echo.
    echo Installation and updates verify signatures automatically; no Cosign or key setup is needed.
    echo See https://github.com/antibyte/AuraGo/blob/main/documentation/release-signatures.md
    echo.
    echo **Verified install ^(recommended^):**
    echo ```bash
    echo curl -fsSLO https://github.com/antibyte/AuraGo/releases/latest/download/install.sh
    echo bash install.sh
    echo ```
    echo.
    echo **Quick install ^(runs the script from the main branch^):**
    echo ```bash
    echo curl -fsSL https://raw.githubusercontent.com/antibyte/AuraGo/main/install.sh ^| bash
    echo ```
    echo.
    echo **Update existing install:**
    echo ```bash
    echo ./update.sh
    echo ```
    echo.
    echo ### License and source
    echo.
    echo AuraGo's source code is MIT licensed. The binaries of this release link GPL-3.0 code, `go.mau.fi/libsignal` through `go.mau.fi/whatsmeow` and the GPL-3.0 scanners of `github.com/odvcencio/gotreesitter`, so they are distributed as GPL-3.0 combined works.
    echo.
    echo - Corresponding source: tag [!VERSION!]^(https://github.com/antibyte/AuraGo/tree/!VERSION!^), tar.gz https://github.com/antibyte/AuraGo/archive/refs/tags/!VERSION!.tar.gz, with the module versions pinned in `go.mod` and `go.sum`.
    echo - License texts and notices: `LICENSE`, `THIRD_PARTY_NOTICES.md` and `licences/` in `resources.dat` and in the Docker image under `/app`.
) > "!NOTES_FILE!"
gh release create "!VERSION!" --draft --title "AuraGo !VERSION!" --notes-file "!NOTES_FILE!"
set "GH_RELEASE_RC=!errorlevel!"
del "!NOTES_FILE!" >nul 2>&1
if not "!GH_RELEASE_RC!"=="0" (
    echo [ERROR] gh release create failed.
    echo         Check: gh auth status  ^(must be logged in^)
    echo         Tag !VERSION! may already exist: gh release delete !VERSION!
    exit /b 1
)

echo     Uploading release assets...
for %%F in (
    "deploy\gog\gog-*.zip"
    "deploy\release-verifier\release-verifier_*"
    "deploy\release-keyring.json"
    "deploy\release-keyring.json.sig"
    "deploy\repair-update.sh"
    "deploy\aurago-disk-service_linux_amd64"
    "deploy\aurago-disk-service_linux_arm64"
    "deploy\aurago-disk-service_windows_amd64.exe"
    "deploy\aurago-disk-service_windows_arm64.exe"
    "deploy\phonon-model.dat"
    "deploy\phonon-runtime_linux_amd64.dat"
    "deploy\phonon-runtime_linux_arm64.dat"
    "deploy\phonon-runtime_darwin_amd64.dat"
    "deploy\phonon-runtime_darwin_arm64.dat"
    "deploy\phonon-runtime_windows_amd64.dat"
    "deploy\resources.dat"
    "deploy\!ASSET_ARCHIVE!"
    "deploy\SHA256SUMS"
    "deploy\web-assets.json"
    "deploy\SHA256SUMS.sig"
    "deploy\SHA256SUMS.pem"
    "bin\aurago_linux"
    "bin\aurago_linux_arm64"
    "bin\config-merger_linux"
    "bin\config-merger_linux_arm64"
    "bin\aurago-remote_linux"
    "bin\aurago-remote_linux_arm64"
    "deploy\aurago_darwin_amd64"
    "deploy\aurago_darwin_arm64"
    "deploy\aurago-remote_darwin_amd64"
    "deploy\aurago-remote_darwin_arm64"
    "deploy\aurago_windows_amd64.exe"
    "deploy\aurago_windows_arm64.exe"
    "deploy\aurago-remote_windows_amd64.exe"
    "deploy\aurago-remote_windows_arm64.exe"
    "deploy\install.sh"
    "deploy\update.sh"
) do (
    if exist "%%~F" (
        gh release upload "!VERSION!" "%%~F" --clobber
        if errorlevel 1 (
            echo [ERROR] Failed to upload release asset: %%~F
            exit /b 1
        )
    )
)

gh release edit "!VERSION!" --draft=false --latest
if errorlevel 1 (
    echo [ERROR] Failed to publish release !VERSION!. Uploaded assets remain in the draft.
    exit /b 1
)

REM -- [5/5] Cleanup old releases
REM Keep the tag: every GPL-3.0 release links it as its corresponding source.
echo.
echo [5/5] Cleaning up old releases (keeping latest 3)...
if "%AURAGO_KEEP_RELEASES%"=="1" (
    echo     Keeping all existing releases and tags.
) else (
    for /f "skip=3 tokens=*" %%T in ('gh release list --limit 100 --exclude-drafts --exclude-pre-releases --json tagName --jq ".[].tagName" 2^>nul ^| findstr /r "^v[0-9]"') do (
        echo     Deleting: %%T
        gh release delete "%%T" --yes 2>nul
    )
)

echo.
for /f "tokens=*" %%U in ('gh release view "!VERSION!" --json url --jq ".url" 2^>nul') do echo   Tag: !VERSION! ^| %%U
echo.
echo  --- Release !VERSION! published successfully ---
goto :eof

:find_available_tag
setlocal
set "BASE=%~1"
set /a INDEX=0

:find_available_tag_loop
if %INDEX%==0 (
    set "CANDIDATE=%BASE%"
) else (
    set "CANDIDATE=%BASE%.%INDEX%"
)

git rev-parse -q --verify "refs/tags/%CANDIDATE%" >nul 2>&1
if not errorlevel 1 (
    set /a INDEX+=1
    goto :find_available_tag_loop
)

git ls-remote --exit-code --tags origin "refs/tags/%CANDIDATE%" >nul 2>&1
if not errorlevel 1 (
    set /a INDEX+=1
    goto :find_available_tag_loop
)

endlocal & set "%~2=%CANDIDATE%"
exit /b 0

:build_error
echo.
echo [ERROR] Build failed. Fix compilation errors above.
set GOOS=windows & set GOARCH=amd64
exit /b 1
