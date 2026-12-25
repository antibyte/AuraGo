# Reviewed go2rtc v1.11.0 source + the WebRTC lease and Tuya patches.
ARG BASE_IMAGE
FROM golang:1.27.5-alpine@sha256:116c17d8c68fa18fe4d06e6701246279c4640780f2b45d91282fa33b3bc8e3b1 AS build
# The golang alpine image ships no patch(1) and no busybox applet for it; the
# RUN that applies the patches below fails with exit 127 without this.
RUN apk add --no-cache patch
ADD https://codeload.github.com/AlexxIT/go2rtc/tar.gz/085d6ab6dbccc86b41f6416ff6dd072ed557ca72 /source.tgz
RUN echo "fdd9df31ad45ed9075746b4fe0feeb04ac81dde465d201b7a67f14f4ad3111f9  /source.tgz" | sha256sum -c - && mkdir /src && tar xzf /source.tgz -C /src --strip-components=1
WORKDIR /src
COPY lifecycle.patch /lifecycle.patch
COPY lifecycle_test.go.txt /src/internal/webrtc/aurago_lifecycle_test.go
COPY aliases_test.go.txt /src/internal/streams/aurago_aliases_test.go
COPY tuya.patch /tuya.patch
COPY tuya_api.go.txt /src/internal/tuya/aurago.go
COPY tuya_runtime.go.txt /src/pkg/tuya/aurago.go
COPY tuya_test.go.txt /src/pkg/tuya/aurago_test.go
COPY tuya_api_test.go.txt /src/internal/tuya/aurago_test.go
RUN patch -p1 < /lifecycle.patch && patch -p1 < /tuya.patch && GOTOOLCHAIN=local go test -mod=readonly ./internal/webrtc ./internal/streams ./internal/tuya ./pkg/tuya -run TestAuraGo -count=1 && CGO_ENABLED=0 GOTOOLCHAIN=local go build -mod=readonly -trimpath -ldflags "-s -w -X github.com/AlexxIT/go2rtc/internal/app.Version=1.11.0-aurago1" -o /aurago-go2rtc .
FROM ${BASE_IMAGE}
COPY --from=build /aurago-go2rtc /usr/local/bin/aurago-go2rtc
COPY --from=build /src/LICENSE /usr/share/licenses/aurago-go2rtc/LICENSE
