# ============================================================
# Stage 1: Build
# ============================================================
FROM --platform=$BUILDPLATFORM golang:1.27.4-bookworm AS builder

# Injected by docker buildx for cross-compilation
ARG TARGETOS=linux
ARG TARGETARCH=amd64
ARG AURAGO_BUILD_ID=devel

WORKDIR /src

# Some modules are fetched via VCS when they are not available from the module proxy.
# Ensure git is available so `go mod download` can resolve them reliably.
RUN apt-get update && apt-get install -y --no-install-recommends \
        git \
        python3 \
        ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Download dependencies first (better layer caching)
COPY go.mod go.sum ./
# Locally patched module resolved through the replace directive in go.mod.
COPY third_party/go-smb2 ./third_party/go-smb2
RUN go mod download

# Copy source and build the production binaries
COPY . .
RUN python3 scripts/prepare-phonon.py --check --target "${TARGETOS}_${TARGETARCH}" --install-dir /phonon-release
RUN go run ./cmd/assetpack -out /asset-artifacts -stage /web-assets
RUN CGO_ENABLED=0 GOOS=${TARGETOS} GOARCH=${TARGETARCH} \
    go build -trimpath -ldflags="-s -w -X aurago/internal/buildinfo.BuildID=${AURAGO_BUILD_ID} $(cat /asset-artifacts/web-assets.ldflags)" -o /aurago ./cmd/aurago
RUN CGO_ENABLED=0 GOOS=${TARGETOS} GOARCH=${TARGETARCH} \
    go build -trimpath -ldflags="-s -w" -o /config-merger ./cmd/config-merger
RUN CGO_ENABLED=0 GOOS=${TARGETOS} GOARCH=${TARGETARCH} \
    go build -trimpath -ldflags="-s -w" -o /aurago-remote ./cmd/remote

# Build aurago-remote client binaries. By default all supported platforms are
# built so the server can serve them via /api/remote/download/{os}/{arch}.
# Override AURAGO_REMOTE_TARGETS to build only the platforms you need.
ARG AURAGO_REMOTE_TARGETS="linux/amd64 linux/arm64 darwin/amd64 darwin/arm64 windows/amd64 windows/arm64"
RUN mkdir -p /deploy && \
    for target in ${AURAGO_REMOTE_TARGETS}; do \
        os=$(echo "$target" | cut -d/ -f1); \
        arch=$(echo "$target" | cut -d/ -f2); \
        ext=""; \
        if [ "$os" = "windows" ]; then ext=".exe"; fi; \
        CGO_ENABLED=0 GOOS=$os GOARCH=$arch go build -trimpath -ldflags="-s -w" \
            -o "/deploy/aurago-remote_${os}_${arch}${ext}" ./cmd/remote/; \
    done

# The optional SVG integration can start on any exposed Vulkan GPU
# without a separate image or toolchain in the running container.
FROM python:3.12-slim-bookworm AS svg-llama-builder
ARG TARGETARCH
WORKDIR /build
COPY scripts/build-llama-runtime.py .
RUN mkdir -p /svg/runtime/llama.cpp /svg-packages \
    && if [ "$TARGETARCH" = "amd64" ]; then \
        apt-get update && apt-get install -y --no-install-recommends \
            build-essential cmake glslc libvulkan-dev spirv-headers && rm -rf /var/lib/apt/lists/* \
        && python build-llama-runtime.py --backend vulkan --data-dir /svg \
            --archive /svg-packages/svg-runtime-linux-amd64.zip; \
    fi

FROM scratch AS svg-runtime-export
COPY --from=svg-llama-builder /svg-packages/ /

# ============================================================
# Stage 2: Runtime
# ============================================================
# python:3.12-slim already ships Python 3 + pip.
# We add ffmpeg (needed for Telegram and WhatsApp voice conversion).
FROM python:3.12-slim-bookworm AS runtime

# ----- system dependencies -----
# VA drivers for Video Studio hardware encoding: Mesa covers AMD; the Intel
# drivers (iHD for Broadwell and newer, i965 for older GPUs) exist only for amd64.
RUN intel_va=""; \
    svg_gpu=""; \
    if [ "$(dpkg --print-architecture)" = "amd64" ]; then \
        intel_va="intel-media-va-driver i965-va-driver"; \
        svg_gpu="libvulkan1 mesa-vulkan-drivers"; \
    fi; \
    apt-get update && apt-get install -y --no-install-recommends \
        ffmpeg \
        mesa-va-drivers \
        $intel_va \
        $svg_gpu \
        imagemagick \
        ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# ----- app layout -----
WORKDIR /app

# Binaries from builder stage
COPY --from=builder /aurago /app/aurago
COPY --from=builder /phonon-release/phonon /opt/aurago/phonon
COPY --from=svg-llama-builder /svg/runtime/llama.cpp/ /opt/aurago/runtime/llama.cpp/
ENV AURAGO_PHONON_DIR=/opt/aurago/phonon
COPY --from=builder /web-assets /opt/aurago/web-assets
# Installation staging is private; the image's non-root user needs read access.
RUN chmod -R a+rX /opt/aurago/web-assets
ENV AURAGO_ASSETS_DIR=/opt/aurago/web-assets
COPY --from=builder /config-merger /app/config-merger
COPY --from=builder /aurago-remote /app/aurago-remote
COPY --from=builder /deploy /app/deploy
COPY deploy/docker /app/deploy/docker

# GPL-3.0 combined work: the licence texts and notices travel beside the binary;
# the release notes link the tagged source.
COPY LICENSE licences/THIRD_PARTY_NOTICES.md /app/
COPY licences/texts /app/licences/texts
COPY licences/linked-go-modules.tsv /app/licences/linked-go-modules.tsv

# Static resources that the agent needs at runtime.
# config.yaml is intentionally NOT baked in – users must supply it via volume.
COPY prompts                        /app/prompts
COPY agent_workspace/skills         /app/agent_workspace/skills
COPY documentation                  /app/documentation
COPY assets/skill_samples           /app/assets/skill_samples
COPY assets/mission_samples         /app/assets/mission_samples
COPY assets/cheatsheet_samples      /app/assets/cheatsheet_samples
COPY assets/media_samples           /app/assets/media_samples

# Create writable runtime directories.
# agent_workspace/workdir  – Python venv, generated tools, scratch files
# data/                    – memory, chat history, state
RUN mkdir -p \
        /app/agent_workspace/workdir \
        /app/agent_workspace/tools \
        /app/data \
        /app/data/embeddings \
        /app/data/models/aurago-qwen35 \
        /app/log

# The venv lives inside workdir and is created automatically by AuraGo
# on first Python execution.  Mount workdir as a named volume so the venv
# (and installed pip packages) survive container restarts.

# ----- copy entrypoint & default config -----
# Must be done as root (before USER directive) because Docker COPY always
# creates files with root ownership regardless of the USER setting.
# The chown -R below then hands everything over to aurago.
# In Docker the server must always bind to 0.0.0.0 so it's reachable from
# the host.  Setting this env var lets config.Load() override server.host
# without any YAML manipulation in the entrypoint script.
ENV AURAGO_SERVER_HOST=0.0.0.0
ENV NVIDIA_DRIVER_CAPABILITIES=compute,utility,graphics

COPY deploy/docker/docker-entrypoint.sh /app/docker-entrypoint.sh
COPY config_template.yaml /app/config.yaml.default
# Normalize CRLF -> LF in case the file was committed from a Windows machine.
RUN sed -i 's/\r$//' /app/docker-entrypoint.sh /app/config.yaml.default
RUN chmod +x /app/docker-entrypoint.sh

# ----- runtime user (non-root) -----
RUN useradd -m -u 1001 aurago \
    && chown -R aurago:aurago /app
USER aurago

# ----- exposed ports -----
# 8443 – HTTPS Web UI + REST API for fresh configurations
# 8088 – Legacy HTTP / internal loopback (config.yaml server.port)
# 8099 – Egg HTTP server default (used by Invasion Control worker containers)
# 8089 – Internal TCP bridge (accessed only by the agent itself)
EXPOSE 8443 8088 8099 8089

# ----- volumes -----
# Mount these from outside to persist state across container restarts:
#   /app/data/config.yaml         – active config read by the entrypoint
#   /app/data                     – memory, chat history, master key, state
#   /app/agent_workspace/workdir  – Python venv + generated tools
VOLUME ["/app/data", "/app/agent_workspace/workdir"]

# ----- healthcheck -----
# The CLI probes the effective HTTP/HTTPS listener, including local certificates
# and Egg configs (HTTP on 8099). Allow slow model/database startup.
HEALTHCHECK --interval=30s --timeout=10s --start-period=300s --retries=5 \
  CMD ["/app/aurago", "--config", "/app/data/config.yaml", "--healthcheck", "--healthcheck-timeout", "5s"]

# ----- entrypoint -----
ENTRYPOINT ["/app/docker-entrypoint.sh"]
CMD ["/app/aurago", "--config", "/app/data/config.yaml"]
