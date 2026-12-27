#!/usr/bin/env bash
# Emit one linker flag for a source installation, preserving older rollback pins.
set -euo pipefail
arch=$1
[[ $arch =~ ^[a-z0-9]+$ ]]
tmp=$(mktemp bin/.disk-service.XXXXXXXX)
trap 'rm -f -- "$tmp"' EXIT
CGO_ENABLED=0 GOOS=linux GOARCH="$arch" go build -buildvcs=false -trimpath -ldflags="-s -w" -o "$tmp" ./cmd/aurago-disk-service
digest=$(sha256sum "$tmp" | cut -d' ' -f1)
[[ $digest =~ ^[0-9a-f]{64}$ ]]
mv -fT -- "$tmp" "bin/aurago-disk-service_linux_$arch.$digest"
printf '%s\n' "-X aurago/internal/setup.diskServicePins=,linux_$arch=$digest"
