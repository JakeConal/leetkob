# Trusted PA#4 model broker image.
#
# Build context: apps/backend
#   docker build -f apps/backend/broker/Dockerfile -t leetkob-broker:pa4 apps/backend
#
# The image contains only the broker command and CA roots. The provider
# credential and capability key are mounted as read-only files at run time;
# they are never build arguments, layers or environment values. The container
# runs non-root, read-only, and with all capabilities dropped.
FROM golang@sha256:4fa7c968ba93f1635670522dbb01a2c78150443e1385746924566079f36570ea AS build

WORKDIR /src
ENV CGO_ENABLED=0 \
    GOOS=linux \
    GOFLAGS=-mod=readonly \
    GOTOOLCHAIN=local

COPY go.mod go.sum ./
COPY cmd/model-broker ./cmd/model-broker
COPY internal ./internal

RUN go build -o /model-broker ./cmd/model-broker

FROM debian@sha256:a72b4433de1cf7d6bae0c4cee74d0547f58601a643b3375f070c51600d63b6b2

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /run/secrets \
    && chown 65534:65534 /run/secrets

COPY --from=build /model-broker /model-broker

USER 65534:65534
ENTRYPOINT ["/model-broker"]
