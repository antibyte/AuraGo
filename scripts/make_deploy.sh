#!/usr/bin/env bash
#
# SECURITY: This script handles sensitive data. Do not echo secrets.
#
# make_deploy.sh — Build AuraGo deployment artifacts for Linux, macOS, Windows.
#
# Output in bin/ (Linux release binaries, committed to git):
#   aurago_linux            config-merger_linux
#   aurago_linux_arm64      config-merger_linux_arm64
#
# Output in deploy/ (cross-platform artifacts):
#   aurago_darwin_amd64         aurago_windows_amd64.exe
#   aurago_darwin_arm64         aurago_windows_arm64.exe
#   aurago-remote_linux_amd64   aurago-remote_darwin_amd64  aurago-remote_windows_amd64.exe
#   aurago-remote_linux_arm64   aurago-remote_darwin_arm64  aurago-remote_windows_arm64.exe
#   resources.dat               (shared across all platforms)
#   install.sh                  (one-liner bootstrap script)
#   update.sh                   (updater script)
#   SHA256SUMS                  (release checksum manifest)
#
set -euo pipefail
cd "$(dirname "$0")/.."
# Pin the compiler used by CI and release artifacts.
export GOTOOLCHAIN=go1.27.5

DEPLOY_DIR="./deploy"
RESOURCES="resources.dat"
PUBLISH_RELEASE=true
ALLOW_DIRTY=false

while [ "$#" -gt 0 ]; do
  case "$1" in
    --no-publish)
      PUBLISH_RELEASE=false
      ;;
    --allow-dirty)
      ALLOW_DIRTY=true
      ;;
    *)
      echo "Usage: $0 [--no-publish] [--allow-dirty]" >&2
      exit 2
      ;;
  esac
  shift
done

if [ "$ALLOW_DIRTY" = true ] && [ "$PUBLISH_RELEASE" = true ]; then
  echo "--allow-dirty requires --no-publish; dirty artifacts cannot be published." >&2
  exit 2
fi
if [ "$PUBLISH_RELEASE" = true ]; then
  python3 scripts/build-release-verifier.py --scripts-only --require-published
fi

if [ "${AURAGO_TARGETS+x}" = "x" ]; then
  read -ra TARGETS <<< "$AURAGO_TARGETS"
else
  read -ra TARGETS <<< "linux/amd64 linux/arm64 darwin/amd64 darwin/arm64 windows/amd64 windows/arm64"
fi
if [ "${AURAGO_REMOTE_TARGETS+x}" = "x" ]; then
  read -ra REMOTE_TARGETS <<< "$AURAGO_REMOTE_TARGETS"
else
  read -ra REMOTE_TARGETS <<< "linux/amd64 linux/arm64 darwin/amd64 darwin/arm64 windows/amd64 windows/arm64"
fi
# Capture release identity before any generated assets are refreshed. Go's
# automatic VCS stamping can resolve the enclosing repository instead of the
# active linked worktree, and generated UI files can make an otherwise clean
# release appear dirty during compilation.
BUILD_ID="$(git rev-parse --verify HEAD 2>/dev/null || true)"
BUILD_VCS_TIME="$(git show -s --format=%cI HEAD 2>/dev/null || true)"
BUILD_VCS_MODIFIED=false
if [ -z "$BUILD_ID" ] || [ -z "$BUILD_VCS_TIME" ]; then
  echo "Unable to resolve release VCS metadata." >&2
  exit 1
fi
if [ -n "$(git status --porcelain --untracked-files=normal)" ]; then
  BUILD_VCS_MODIFIED=true
  if [ "$ALLOW_DIRTY" != true ]; then
    echo "Refusing to build release artifacts from a dirty worktree." >&2
    echo "Commit or clean the reviewed changes, or use --no-publish --allow-dirty for an explicitly marked local test artifact." >&2
    exit 1
  fi
  echo "WARNING: building an explicitly allowed dirty local test artifact." >&2
fi
MAIN_LDFLAGS="-s -w -X aurago/internal/buildinfo.BuildID=$BUILD_ID -X aurago/internal/buildinfo.BuildVCSRevision=$BUILD_ID -X aurago/internal/buildinfo.BuildVCSTime=$BUILD_VCS_TIME -X aurago/internal/buildinfo.BuildVCSModified=$BUILD_VCS_MODIFIED"
GO_DIST_TARGETS="$(go tool dist list)"

normalize_targets() {
  local target_set="$1"
  shift
  local target seen=" "
  NORMALIZED_TARGETS=()
  if [ "$#" -eq 0 ]; then
    echo "$target_set must contain at least one os/arch target." >&2
    exit 2
  fi
  for target in "$@"; do
    if [[ ! "$target" =~ ^[^/[:space:]]+/[^/[:space:]]+$ ]]; then
      echo "Invalid $target_set target $target; expected os/arch." >&2
      exit 2
    fi
    if [[ "$seen" == *" $target "* ]]; then
      continue
    fi
    if ! printf '%s\n' "$GO_DIST_TARGETS" | grep -Fqx -- "$target"; then
      echo "Unsupported $target_set target: $target." >&2
      exit 2
    fi
    seen+="$target "
    NORMALIZED_TARGETS+=("$target")
  done
  if [ "${#NORMALIZED_TARGETS[@]}" -eq 0 ]; then
    echo "$target_set must contain at least one os/arch target." >&2
    exit 2
  fi
}

normalize_targets "AURAGO_TARGETS" "${TARGETS[@]}"
TARGETS=("${NORMALIZED_TARGETS[@]}")
normalize_targets "AURAGO_REMOTE_TARGETS" "${REMOTE_TARGETS[@]}"
REMOTE_TARGETS=("${NORMALIZED_TARGETS[@]}")

derive_release_artifact_lists() {
  RELEASE_DEPLOY_ASSETS=("$RESOURCES" install.sh update.sh phonon-model.dat phonon-runtime_linux_amd64.dat phonon-runtime_linux_arm64.dat phonon-runtime_darwin_amd64.dat phonon-runtime_darwin_arm64.dat phonon-runtime_windows_amd64.dat)
  RELEASE_BIN_ASSETS=()

  for target in "${TARGETS[@]}"; do
    OS="${target%/*}"
    ARCH="${target#*/}"
    EXT=""
    if [ "$OS" = "windows" ]; then EXT=".exe"; fi
    if [ "$OS" = "linux" ] && [ "$ARCH" = "amd64" ]; then
      RELEASE_BIN_ASSETS+=(aurago_linux config-merger_linux)
    elif [ "$OS" = "linux" ] && [ "$ARCH" = "arm64" ]; then
      RELEASE_BIN_ASSETS+=(aurago_linux_arm64 config-merger_linux_arm64)
    else
      RELEASE_DEPLOY_ASSETS+=("aurago_${OS}_${ARCH}${EXT}")
    fi
    if [ "$OS" = "linux" ] || [ "$OS" = "windows" ]; then
      RELEASE_DEPLOY_ASSETS+=("aurago-disk-service_${OS}_${ARCH}${EXT}")
    fi
  done

  for target in "${REMOTE_TARGETS[@]}"; do
    OS="${target%/*}"
    ARCH="${target#*/}"
    EXT=""
    if [ "$OS" = "windows" ]; then EXT=".exe"; fi
    RELEASE_DEPLOY_ASSETS+=("aurago-remote_${OS}_${ARCH}${EXT}")
    if [ "$OS" = "linux" ] && [ "$ARCH" = "amd64" ]; then
      RELEASE_BIN_ASSETS+=(aurago-remote_linux)
    elif [ "$OS" = "linux" ] && [ "$ARCH" = "arm64" ]; then
      RELEASE_BIN_ASSETS+=(aurago-remote_linux_arm64)
    fi
  done
}

derive_cleanup_artifact_lists() {
  CLEANUP_DEPLOY_ASSETS=("$RESOURCES" install.sh update.sh SHA256SUMS SHA256SUMS.sig SHA256SUMS.pem)
  CLEANUP_BIN_ASSETS=()

  while IFS= read -r target; do
    OS="${target%/*}"
    ARCH="${target#*/}"
    EXT=""
    if [ "$OS" = "windows" ]; then EXT=".exe"; fi
    if [ "$OS" = "linux" ] && [ "$ARCH" = "amd64" ]; then
      CLEANUP_BIN_ASSETS+=(aurago_linux config-merger_linux aurago-remote_linux)
    elif [ "$OS" = "linux" ] && [ "$ARCH" = "arm64" ]; then
      CLEANUP_BIN_ASSETS+=(aurago_linux_arm64 config-merger_linux_arm64 aurago-remote_linux_arm64)
    else
      CLEANUP_DEPLOY_ASSETS+=("aurago_${OS}_${ARCH}${EXT}")
    fi
    CLEANUP_DEPLOY_ASSETS+=("aurago-remote_${OS}_${ARCH}${EXT}")
    if [ "$OS" = "linux" ] || [ "$OS" = "windows" ]; then
      CLEANUP_DEPLOY_ASSETS+=("aurago-disk-service_${OS}_${ARCH}${EXT}")
    fi
  done <<< "$GO_DIST_TARGETS"
}

derive_release_artifact_lists
derive_cleanup_artifact_lists

# A GPL-3.0-incompatible module linked into the binary blocks the release (licences/AGENTS.md).
go test ./internal/audit -run 'TestLinkedGoModulesHaveGPL3CompatibleLicenses' -count=1 || {
  echo "A module linked into cmd/aurago, cmd/remote or cmd/config-merger has no reviewed GPL-3.0-compatible licence; nothing was built." >&2
  exit 1
}

echo "━━━ AuraGo Deployment Builder ━━━"
echo ""

if command -v node >/dev/null 2>&1; then
  echo "[0/5] Building UI assets ..."
  if [ ! -d node_modules ] && command -v npm >/dev/null 2>&1; then
    npm ci --no-audit --no-fund
  fi
  node scripts/build-codemirror.js
  if command -v npm >/dev/null 2>&1; then
    npm run build:ui
  else
    node scripts/build-ui-bundles.js
  fi
else
  echo "[0/5] Node.js not found; using committed UI assets."
fi

# ── Clean generated release artifacts while preserving versioned deploy sources ──
mkdir -p "$DEPLOY_DIR"
for asset in "${CLEANUP_DEPLOY_ASSETS[@]}"; do
  rm -f "$DEPLOY_DIR/$asset"
done
for asset in "${CLEANUP_BIN_ASSETS[@]}"; do
  rm -f "bin/$asset"
done

# ── Step 1: Build resources.dat (tar.gz of runtime resources) ─────────────
echo "[1/5] Packing resources.dat ..."
python3 scripts/prepare-phonon.py --pack || { echo "Pinned Phonon resources are missing or invalid; nothing was published." >&2; exit 1; }
python3 scripts/build-release-verifier.py --check
for verifier_asset in "$DEPLOY_DIR"/release-verifier/release-verifier_*; do
  cp "$verifier_asset" "$DEPLOY_DIR/"
  RELEASE_DEPLOY_ASSETS+=("$(basename "$verifier_asset")")
done
RELEASE_DEPLOY_ASSETS+=(repair-update.sh)
for rotation_asset in release-keyring.json release-keyring.json.sig; do
  [ ! -f "$DEPLOY_DIR/$rotation_asset" ] || RELEASE_DEPLOY_ASSETS+=("$rotation_asset")
done

TMPDIR_RES=$(mktemp -d)
trap "rm -rf '$TMPDIR_RES'" EXIT

# Copy resource directories
mkdir -p "$TMPDIR_RES/agent_workspace"
cp -r prompts              "$TMPDIR_RES/"
cp -r agent_workspace/skills   "$TMPDIR_RES/agent_workspace/"
# Remove credential files that must never be deployed
rm -f "$TMPDIR_RES/agent_workspace/skills/client_secret.json"
rm -f "$TMPDIR_RES/agent_workspace/skills/client_secrets.json"
rm -f "$TMPDIR_RES/agent_workspace/skills/token.json"
mkdir -p "$TMPDIR_RES/agent_workspace/tools"
mkdir -p "$TMPDIR_RES/agent_workspace/workdir/attachments"

# Copy template config (strip sensitive values)
sed \
  -e 's/api_key: "sk-[^"]*"/api_key: ""/' \
  -e 's/bot_token: "[^"]*"/bot_token: ""/' \
  -e 's/access_token: "[^"]*"/access_token: ""/' \
  config_template.yaml > "$TMPDIR_RES/config.yaml"

# GPL-3.0 combined work: the licence texts and notices travel with every binary.
mkdir -p "$TMPDIR_RES/licences"
cp LICENSE licences/THIRD_PARTY_NOTICES.md "$TMPDIR_RES/"
cp -r licences/texts "$TMPDIR_RES/licences/"
cp licences/linked-go-modules.tsv "$TMPDIR_RES/licences/"

# Create empty data structure
mkdir -p "$TMPDIR_RES/data/vectordb" "$TMPDIR_RES/data/embeddings"
mkdir -p "$TMPDIR_RES/log"

# Bundle sample assets for first-start seeding
mkdir -p "$TMPDIR_RES/assets/media_samples"
cp -r assets/media_samples/. "$TMPDIR_RES/assets/media_samples/"
mkdir -p "$TMPDIR_RES/assets/mission_samples"
cp -r assets/mission_samples/. "$TMPDIR_RES/assets/mission_samples/"
mkdir -p "$TMPDIR_RES/assets/cheatsheet_samples"
cp -r assets/cheatsheet_samples/. "$TMPDIR_RES/assets/cheatsheet_samples/"
mkdir -p "$TMPDIR_RES/assets/skill_samples"
cp -r assets/skill_samples/. "$TMPDIR_RES/assets/skill_samples/"

# Pack
# Carry the unpacked set once for old updaters, which already copy assets/.
# A separate archive also supports bare-binary and offline repair.
# Build the approved optional helper before embedding its checksums.
go run ./scripts/build-gog.go -out "$DEPLOY_DIR/gog"
for gog_asset in "$DEPLOY_DIR"/gog/gog-*.zip; do
  cp "$gog_asset" "$DEPLOY_DIR/"
  RELEASE_DEPLOY_ASSETS+=("$(basename "$gog_asset")")
done
go run ./cmd/assetpack -out "$DEPLOY_DIR" -stage "$TMPDIR_RES/assets/web" -release "${AURAGO_RELEASE_TAG:-}"
MAIN_LDFLAGS="$MAIN_LDFLAGS $(cat "$DEPLOY_DIR/web-assets.ldflags")"
ASSET_SET_ID=$(sed -n 's/.*"asset_set_id": "\([a-f0-9]*\)".*/\1/p' "$DEPLOY_DIR/web-assets.json")
RELEASE_DEPLOY_ASSETS+=("aurago-web-assets-${ASSET_SET_ID}.tar.gz" web-assets.json)
tar -czf "$DEPLOY_DIR/$RESOURCES" -C "$TMPDIR_RES" .
tar -tzf "$DEPLOY_DIR/$RESOURCES" >/dev/null
RESOURCE_ENTRIES="$(tar -tzf "$DEPLOY_DIR/$RESOURCES")"
for notice in ./LICENSE ./THIRD_PARTY_NOTICES.md ./licences/texts/GPL-3.0-only.txt ./licences/linked-go-modules.tsv; do
  grep -Fx -- "$notice" <<< "$RESOURCE_ENTRIES" >/dev/null || { echo "resources.dat lacks $notice; nothing was published." >&2; exit 1; }
done
echo "    → resources.dat ($(du -h "$DEPLOY_DIR/$RESOURCES" | cut -f1))"

# ── Step 2: Cross-compile binaries ───────────────────────────────────────
echo "[2/5] Compiling AuraGo binaries ..."

for target in "${TARGETS[@]}"; do
  OS="${target%/*}"
  ARCH="${target#*/}"
  DISK_FLAGS=""
  if [ "$OS" = "linux" ] || [ "$OS" = "windows" ]; then
    EXT=""
    if [ "$OS" = "windows" ]; then EXT=".exe"; fi
    OUT="$DEPLOY_DIR/aurago-disk-service_${OS}_${ARCH}${EXT}"
    echo "    → $OUT"
    CGO_ENABLED=0 GOOS="$OS" GOARCH="$ARCH" go build -buildvcs=false -trimpath -ldflags="-s -w" -o "$OUT" ./cmd/aurago-disk-service/
    if command -v sha256sum >/dev/null 2>&1; then digest=$(sha256sum "$OUT"); else digest=$(shasum -a 256 "$OUT"); fi
    DISK_FLAGS="-X aurago/internal/setup.diskServicePins=offline,${OS}_${ARCH}=${digest%% *}"
  fi
  
  if [ "$OS" = "linux" ] && [ "$ARCH" = "amd64" ]; then
    # Standard Linux release: put binaries in bin/ for GitHub updates
    mkdir -p bin
    
    OUT_AURAGO="bin/aurago_linux"
    echo "    → $OUT_AURAGO"
    CGO_ENABLED=0 GOOS="$OS" GOARCH="$ARCH" go build -buildvcs=false -trimpath -ldflags="$MAIN_LDFLAGS $DISK_FLAGS" -o "$OUT_AURAGO" ./cmd/aurago/

    OUT_MERGER="bin/config-merger_linux"
    echo "    → $OUT_MERGER"
    CGO_ENABLED=0 GOOS="$OS" GOARCH="$ARCH" go build -trimpath -ldflags="-s -w" -o "$OUT_MERGER" ./cmd/config-merger/
  elif [ "$OS" = "linux" ] && [ "$ARCH" = "arm64" ]; then
    # Linux arm64: keep binaries in bin/ for consistency with make_release.bat
    mkdir -p bin

    echo "    → bin/aurago_linux_arm64"
    CGO_ENABLED=0 GOOS="$OS" GOARCH="$ARCH" go build -buildvcs=false -trimpath -ldflags="$MAIN_LDFLAGS $DISK_FLAGS" -o "bin/aurago_linux_arm64" ./cmd/aurago/

    echo "    → bin/config-merger_linux_arm64"
    CGO_ENABLED=0 GOOS="$OS" GOARCH="$ARCH" go build -trimpath -ldflags="-s -w" -o "bin/config-merger_linux_arm64" ./cmd/config-merger/
  else
    # Other targets go to deploy/
    EXT=""
    if [ "$OS" = "windows" ]; then EXT=".exe"; fi
    
    OUT="$DEPLOY_DIR/aurago_${OS}_${ARCH}${EXT}"
    echo "    → $OUT"
    CGO_ENABLED=0 GOOS="$OS" GOARCH="$ARCH" go build -buildvcs=false -trimpath -ldflags="$MAIN_LDFLAGS $DISK_FLAGS" -o "$OUT" ./cmd/aurago/
  fi
done

# ── Step 3: Cross-compile AuraGo Remote binaries ────────────────────────
echo "[3/5] Compiling AuraGo Remote binaries ..."

for target in "${REMOTE_TARGETS[@]}"; do
  OS="${target%/*}"
  ARCH="${target#*/}"
  EXT=""
  if [ "$OS" = "windows" ]; then EXT=".exe"; fi

  OUT="$DEPLOY_DIR/aurago-remote_${OS}_${ARCH}${EXT}"
  echo "    → $OUT"
  CGO_ENABLED=0 GOOS="$OS" GOARCH="$ARCH" go build -trimpath -ldflags="-s -w -X main.BuildVersion=$BUILD_ID" -o "$OUT" ./cmd/remote/
  # Linux remotes also live in bin/ for update.sh / install.sh compatibility.
  if [ "$OS" = "linux" ] && [ "$ARCH" = "amd64" ]; then
    mkdir -p bin
    cp "$OUT" "bin/aurago-remote_linux"
  elif [ "$OS" = "linux" ] && [ "$ARCH" = "arm64" ]; then
    mkdir -p bin
    cp "$OUT" "bin/aurago-remote_linux_arm64"
  fi
done

# ── Step 4: Copy release scripts + checksums ─────────────────────────────
if command -v node >/dev/null 2>&1; then
  node scripts/check-web-assets.mjs
fi
# Every shipped main binary uses the same initial stripped-size ceiling.
for asset in "${RELEASE_BIN_ASSETS[@]}" "${RELEASE_DEPLOY_ASSETS[@]}"; do
  case "$asset" in
    aurago_linux*|aurago_windows*|aurago_darwin*)
      binary="$DEPLOY_DIR/$asset"; [ -f "$binary" ] || binary="bin/$asset"
      [ "$(wc -c < "$binary")" -le 120000000 ] || { echo "Binary exceeds 120 MB: $binary" >&2; exit 1; } ;;
  esac
done
echo "[4/5] Copying release scripts and generating checksums ..."
cp install.sh "$DEPLOY_DIR/install.sh"
cp update.sh "$DEPLOY_DIR/update.sh" 2>/dev/null || true
cp repair-update.sh "$DEPLOY_DIR/repair-update.sh"

for required_asset in "$DEPLOY_DIR/$RESOURCES" "$DEPLOY_DIR/install.sh" "$DEPLOY_DIR/update.sh"; do
  if [ ! -f "$required_asset" ] || [ "$(wc -c < "$required_asset")" -lt 1024 ]; then
    echo "Required release asset is missing or unexpectedly small: $required_asset" >&2
    exit 1
  fi
done

write_checksum() {
  local path="$1"
  local asset="$2"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$path" | awk -v asset="$asset" '{print $1 "  " asset}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$path" | awk -v asset="$asset" '{print $1 "  " asset}'
  else
    echo "No SHA256 tool found (sha256sum/shasum)." >&2
    exit 1
  fi
}

: > "$DEPLOY_DIR/SHA256SUMS"
checksum_seen=" "
for asset in "${RELEASE_DEPLOY_ASSETS[@]}"; do
  if [ -f "$DEPLOY_DIR/$asset" ]; then
    write_checksum "$DEPLOY_DIR/$asset" "$asset" >> "$DEPLOY_DIR/SHA256SUMS"
    checksum_seen+="$asset "
  fi
done
for asset in "${RELEASE_BIN_ASSETS[@]}"; do
  if [ -f "bin/$asset" ]; then
    if [[ "$checksum_seen" == *" $asset "* ]]; then
      continue
    fi
    write_checksum "bin/$asset" "$asset" >> "$DEPLOY_DIR/SHA256SUMS"
    checksum_seen+="$asset "
  fi
done

if [ "$PUBLISH_RELEASE" = false ] && [ -z "${AURAGO_RELEASE_SIGNING_KEY:-}" ] && [ "${GITHUB_ACTIONS:-}" != true ]; then
  AURAGO_ALLOW_UNSIGNED_RELEASES=1 bash scripts/sign-release-checksums.sh "$DEPLOY_DIR/SHA256SUMS"
else
  bash scripts/sign-release-checksums.sh "$DEPLOY_DIR/SHA256SUMS"
fi
if [ "$PUBLISH_RELEASE" = true ]; then
  python3 scripts/build-release-verifier.py --scripts-only --verify-manifest "$DEPLOY_DIR/SHA256SUMS"
fi

echo "━━━ Done! Artifacts in $DEPLOY_DIR/ ━━━"
ls -lh "$DEPLOY_DIR/"

# ── Step 5: Auto Commit & Push ───────────────────────────────────────────
echo ""
echo "[5/5] Committing and pushing to GitHub ..."
if [ "$PUBLISH_RELEASE" = true ]; then
  git add .
  if git diff-index --quiet HEAD; then
      echo "    No changes to commit."
  else
      git commit -m "build: auto-deploy artifacts and code updates [skip actions]" >/dev/null
      git push origin main
      echo "    Code pushed to GitHub successfully."
  fi
else
  echo "    Skipping publish (--no-publish)."
fi
