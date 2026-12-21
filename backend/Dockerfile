FROM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY cmd ./cmd
COPY internal ./internal
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /verge ./cmd/server

FROM alpine:3.23
RUN apk add --no-cache git ca-certificates && adduser -D -u 10001 verge && mkdir /data && chown verge:verge /data
COPY --from=build /verge /usr/local/bin/verge
USER verge
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/verge"]
