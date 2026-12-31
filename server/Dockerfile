# Contexte de build : la racine du dépôt (voir docker-compose.yml), pour embarquer db/.
# Multi-architecture (CI : linux/amd64 et linux/arm64) : le binaire est compilé sur la plateforme
# de build pour la cible (GOOS/GOARCH), sans émulation ; seule l'image finale est par architecture.
# Version de Go explicite (audit 2026-11-11, Phase 8 lot 5) : le job CI « image-vuln » analyse le binaire qu'elle compile.
FROM --platform=$BUILDPLATFORM golang:1.27.5-alpine@sha256:8a75a689dd0c842764e6df05ff6d8a06fd2c2824f3668352f747bef28e6b39fa AS builder
ARG TARGETOS TARGETARCH

WORKDIR /src
COPY server/go.mod server/go.sum ./
RUN go mod download
COPY server/ ./
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /colec-server .
# Notices des modules compilés dans le binaire, que l'image distribue (Phase 8, lot 7) : un module sans fichier de
# licence fait échouer la construction.
RUN go run ./internal/tools/notices > /THIRD_PARTY_NOTICES.txt

# « final » : l'étape que la CI reconstruit sans cache à chaque publication (audit S-037).
FROM alpine:3.24@sha256:f59abe656b692d901e184be3445e084786602108599d2a51d229c0f5a48c71bf AS final
# Dossier des journaux, partagé avec nginx (volume logs) : réservé à leur groupe commun colec-logs (gid 10002, le même
# dans web/Dockerfile), setgid pour que chaque fichier en hérite (audit S-028) ; le serveur y purge aussi ceux de nginx.
# apk upgrade : les correctifs de sécurité d'Alpine parus depuis le digest épinglé (Trivy en CI, audit S-030).
RUN apk upgrade --no-cache \
    && apk add --no-cache ca-certificates tzdata \
    && adduser -D -H -u 10001 colec \
    && mkdir -p /data/uploads \
    && chown colec:colec /data/uploads \
    && addgroup -g 10002 colec-logs \
    && addgroup colec colec-logs \
    && mkdir -p /var/log/colec \
    && chgrp colec-logs /var/log/colec \
    && chmod 2770 /var/log/colec
COPY --chmod=u=rwX,go=rX --from=builder /colec-server /usr/local/bin/colec-server
COPY --chmod=u=rwX,go=rX --from=builder /THIRD_PARTY_NOTICES.txt /usr/share/licenses/colec-server/THIRD_PARTY_NOTICES.txt
COPY --chmod=u=rwX,go=rX LICENSE /usr/share/licenses/colec-server/LICENSE
COPY --chmod=u=rwX,go=rX db/migrations /app/db/migrations
COPY --chmod=u=rwX,go=rX db/seed.sql db/seed_bd_manga.sql db/seed_music.sql db/seed_video.sql db/seed_games.sql /app/db/
ENV MIGRATIONS_DIR=/app/db/migrations \
    SEED_FILE=/app/db/seed.sql,/app/db/seed_bd_manga.sql,/app/db/seed_music.sql,/app/db/seed_video.sql,/app/db/seed_games.sql \
    UPLOAD_DIR=/data/uploads \
    TZ=UTC
USER colec
EXPOSE 8080
CMD ["colec-server"]
