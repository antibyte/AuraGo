# Auxiliary Docker build inputs

## Purpose

Versioned Dockerfiles and supporting inputs for AuraGo-managed containers and the main image's entrypoint.

## Ownership

This folder owns the Ansible, Browser Automation and browser-egress Dockerfiles, `docker-entrypoint.sh` and the other maintained Docker build inputs. Root `Dockerfile` and `docker-compose.yml` retain the conventional main-image entrypoints. Feature guides own deeper runtime and builder contracts.

## Local Contracts

- The main x86-64 Dockerfile builds the prepared llama.cpp source on Debian Bookworm with the pinned Khronos headers from `build-llama-runtime.py`. It stages the receipt under `/opt/aurago/runtime/llama.cpp/` and includes the Mesa Vulkan runtime. Its `svg-runtime-export` stage produces the Linux native release archive. `svg-magic-vulkan.Dockerfile` can add the same runtime to an existing image. GPU device access comes from the deployment. The model stays in the mounted data directory.

- Ansible and browser Dockerfiles use the repository root as their build context; moving a Dockerfile does not change its COPY sources.
- Ansible leaves `DEFAULT_INVENTORY` empty unless explicitly configured; the sidecar then uses a private localhost snapshot. Only an explicit default may permit an inventory outside the playbook root. Runtime policy: `../../ansible_api/AGENTS.md`.
- Ansible images carry `io.aurago.ansible.security-policy=4`. Keep the label aligned with the Python implementation and Go admission before managed container replacement.
- Compose names these Dockerfiles explicitly. Native auto-builds also find them under `deploy/docker/`, retaining context-root Dockerfiles for existing custom build contexts.
- Root `Dockerfile` copies `docker-entrypoint.sh` to `/app/docker-entrypoint.sh`; `.dockerignore` must include that source despite the general shell-script exclusion.
- Release cleanup must preserve this entire source folder.
- The base Compose file starts without Docker API access. `compose.docker-access.yml`
  provides the opt-in socket proxy, private control network and AuraGo dependency.
  Keep proxy permissions, image pins and the operator migration guide in sync.
- Publish fresh container configs and fallback keys in mode 0600 by same-directory replacement.
  Recover empty configs with container HTTPS port 8443, preserving explicit
  settings in existing deployments. Read external key files as the container UID
  and report access errors without printing the key.
- The entrypoint preserves /app/data/.env and queries the backend loader through `config-merger -data-dir <config>` before Vault setup. Check vault.bin in that resolved directory; a missing original key refuses startup, including nested/custom Egg data directories. The query performs no state initialization or writes.
- `Dockerfile.code-studio` builds `wasbas-dev` and `wasbas-lsp` in a `wasbas-tools` stage between the `# >>> wasbas-tools` and `# <<< wasbas-tools` markers and copies both into `/usr/local/bin`. The stage copies exactly `codeStudioWasBasSourceDirs` (`internal/server/code_studio_wasbas_image.go`) and installs Go itself. The Engine strips the marked stage when an installation has no WasBas sources and refuses unbalanced markers.
- The Engine API builds `Dockerfile.code-studio` with the classic builder, and a release install sends it without other files: no heredocs, `RUN --mount`, `ADD --checksum` or `COPY` from the context outside the marked stage.
- Every download in `Dockerfile.code-studio` is checked against a pinned hash or the Go checksum database before it is unpacked, each layer starts its tool, and the last one lets the three debug adapters answer `initialize` as `developer`. A new version needs its new hash in the same change. No tool is loaded when a container runs.
- The debuggers are `dlv` in `/usr/local/bin` and, below `/opt/aurago-debug`, `debugpy/` (a `PYTHONPATH` entry), `js-debug/src/dapDebugServer.js` and `delve/licenses/`. `codeStudioDebugAdapterPaths` (`internal/server/code_studio_debug_adapters.go`) holds the same paths, and the constants beside it the same versions and checksums: the page shows them in the commands for an SSH host. `TestCodeStudioDebugInstallsAreThoseOfTheImage` compares them. They stay out of the runtime probe (`internal/desktop/code_container.go`): `GET /api/code-studio/tools` reports `image_outdated`, and a container is never recreated because a debugger is missing.
- The Code Studio image has no `sudo`: its containers run with `no-new-privileges`, so it could never work. Users install into their home folder. Verify `TestCodeStudioDockerfileHasNoSudo`.
- `tini` is the first process of the Code Studio image. In a custom image without an init, ended processes that lost their parent stay as zombies until the container stops.

## Work Guidance

Update Compose, native build resolution, documentation and audit contracts together when an input moves. Keep main-image installed paths stable.

## Verification

`bash -n deploy/docker/docker-entrypoint.sh`; relevant `go test ./internal/audit` Docker/build/install contracts (including `TestDockerEntrypointPublishesPrivateConfig` on Linux) and `go test ./internal/tools` sidecar build tests. Use `docker compose config --quiet` when Docker is available.

## Child DOX Index

- `kicad-export/AGENTS.md` owns the versioned KiCad worker and image smoke contracts.
- CYD Creator and Kaggle image contracts are routed through the root feature index.
  The CYD builder's `simulator` stage pins esp32sim and checks ROM hashes. Keep `simulator/prepare.py`
  aligned with the board descriptors and `SimRevision`. Copy only runtime files and notices into the
  final image. Run `cyd-builder.yml`'s native boot and touch checks before publication.
