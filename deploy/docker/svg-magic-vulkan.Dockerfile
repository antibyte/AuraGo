# Optional GPU image for Linux x86-64. Build from the repository root.
ARG AURAGO_IMAGE=aurago:latest
FROM python:3.12-slim-bookworm AS llama-builder
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential cmake glslc libvulkan-dev spirv-headers && rm -rf /var/lib/apt/lists/*
WORKDIR /build
COPY scripts/build-llama-runtime.py .
RUN python build-llama-runtime.py --backend vulkan --data-dir /runtime --work-dir /build/llama

FROM ${AURAGO_IMAGE}
USER root
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgomp1 libvulkan1 mesa-vulkan-drivers && rm -rf /var/lib/apt/lists/*
COPY --from=llama-builder /runtime/runtime/llama.cpp/ /opt/aurago/runtime/llama.cpp/
USER aurago
