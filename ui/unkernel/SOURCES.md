# Sources of the browser Linux (unkernel)

AuraGo ships the unkernel page and its release files in this directory. `scripts/unkernel/vendor.mjs` in the AuraGo
repository builds them from the pinned upstream release; this file says where every part comes from.

## The page and SDK (MIT)

- Upstream: https://github.com/pithings/unkernel, tag `v0.3.0-261130-3ef745b`, commit `3ef745b6d1bbe3c0af1f96cb0ed5591bf7ea2d56`.
- AuraGo's changes, applied before the build: `scripts/unkernel/patches/0001-base-path.patch`, `scripts/unkernel/patches/0002-no-external-reach.patch`, `scripts/unkernel/patches/0003-no-guest-preview.patch`, `scripts/unkernel/patches/0004-network-through-aurago.patch`, `scripts/unkernel/patches/0005-aurago-agent.patch`.
- The npm packages bundled into the page, with their licence texts: `licenses.md` (written by the page build).
- Licences: `LICENSE-MIT` (page and SDK), `LICENSE` (the project, GPL-2.0-or-later); notices: `THIRD-PARTY.md`.

## Release files

From https://github.com/pithings/unkernel/releases/tag/v0.3.0-261130-3ef745b, unchanged. `release/v0.3.0-261130-3ef745b/page.json` lists them as the page loads them.

| File | Bytes | SHA-256 |
| --- | --- | --- |
| `release/v0.3.0-261130-3ef745b/unkernel-up.wasm.gz` | 3906743 | `3661cb394c788052985eb3c0b0798634a3aab89ff113734cfacbd61be8839852` |
| `release/v0.3.0-261130-3ef745b/unkernel-smp.wasm.gz` | 4162671 | `527a787e45dc19ac2cbb3ba2eb6eabdc4d4b866d87973d3f7bfe9d2162fa343e` |
| `release/v0.3.0-261130-3ef745b/kwvk-naga.wasm.gz` | 465794 | `6a7b99db948d0fbecdf125df787ae4a8c3e81171d595feaad6bcb1e5a5b570ca` |
| `release/v0.3.0-261130-3ef745b/virgl.mjs` | 112812 | `ab244c6bbd34b22a36a3042b01acb92412d109ef7f6ca61c41abc1b2d8276115` |
| `release/v0.3.0-261130-3ef745b/virgl.wasm` | 490165 | `8d0fa5ff9ac7c9360f82fd3d88b530e2d9510076d0d6fef0a7ff2cb344d35979` |
| `release/v0.3.0-261130-3ef745b/alpine.erofs` | 4046848 | `b7f5c84d35dbcb999a8b59e57928fc3411e5f153d7cbf8422dd8efee60da15af` |
| `release/v0.3.0-261130-3ef745b/debian.erofs` | 77791232 | `3287d779063081d036e1e616ef0b41c601736ad46ad778ad048644a26eaa7450` |

## Complete source

`unkernel-3ef745b6d1bb-source.tar.gz` is `git archive` of commit `3ef745b6d1bbe3c0af1f96cb0ed5591bf7ea2d56`: the kernel's `arch/wasm` and its Linux
patches (`kernel/patches/linux`), the build scripts of the kernel, the base system, the GL renderer (`gl/`) and the
Vulkan translator (`vk/`), the recipes of the guest images (`guest/`), the SDK (`js/`) and the page (`web/`).
The upstream sources it builds on:

- **Linux 7.3.4** (GPL-2.0-only): https://git.kernel.org/pub/scm/linux/kernel/git/stable/linux.git at commit `7595a62d45ee1a2297eafa5f2ef5d0a45142d84d`, plus `kernel/patches/linux` from the archive.
- **BusyBox** (GPL-2.0-only), Alpine package `busybox-static-1.37.0-r31.apk` in the base system: https://busybox.net and Alpine's aports, branch 3.24-stable, `main/busybox` (https://gitlab.alpinelinux.org/alpine/aports).
- **virglrenderer 1.3.0** (MIT) with `gl/patches/virglrenderer` from the archive: https://gitlab.freedesktop.org/virgl/virglrenderer.
- **Alpine Linux 3.24** image `alpine.erofs` (alpine-3.24.4-1126495fedd7c694): packages under their own licences; sources in Alpine's aports, branch 3.24-stable.
- **Debian 13 (trixie)** image `debian.erofs` (debian-13.7-d52108f96c62d403): packages under their own licences (`/usr/share/doc/*/copyright` in the guest); the installed versions are in `/var/lib/dpkg/status` in the guest, their sources at https://snapshot.debian.org and https://sources.debian.org.
