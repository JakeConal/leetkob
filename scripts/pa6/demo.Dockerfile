# The local Compose override replaces only the synthetic seed service.
FROM golang@sha256:69a66737734b5ce5a8fd0d5f4a6f2cfa052d4c5771d9617947b0603680551deb AS build
WORKDIR /src
ENV CGO_ENABLED=0 GOFLAGS=-mod=readonly GOTOOLCHAIN=local
COPY apps/backend/go.mod apps/backend/go.sum ./
COPY apps/backend/cmd/pa6-demo ./cmd/pa6-demo
COPY apps/backend/internal ./internal
COPY apps/backend/db ./db
RUN go build -trimpath -o /pa6-demo ./cmd/pa6-demo && mkdir /seed && chmod 0700 /seed

FROM scratch AS local-seed
COPY --from=build --chown=65534:65534 /seed /seed
COPY --from=build /pa6-demo /pa6-demo
USER 65534:65534
ENTRYPOINT ["/pa6-demo"]
