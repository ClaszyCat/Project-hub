# Image production: build React + Go jadi satu container.
# Dipakai oleh docker-compose.prod.yml

FROM node:20-alpine AS web
WORKDIR /web
COPY web/package*.json ./
RUN npm install
COPY web/ .
RUN npm run build

FROM golang:1.23-alpine AS api
WORKDIR /src
COPY api/go.mod api/go.sum* ./
RUN go mod download
COPY api/ .
RUN CGO_ENABLED=0 go build -ldflags="-s -w" -o /out/server ./cmd/server

FROM alpine:3.20
RUN apk add --no-cache ca-certificates tzdata
WORKDIR /app
COPY --from=api /out/server /app/server
COPY --from=web /web/dist /app/public
ENV PORT=8080 STATIC_DIR=/app/public
EXPOSE 8080
CMD ["/app/server"]
