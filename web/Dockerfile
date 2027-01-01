# Multi-architecture (CI : linux/amd64 et linux/arm64) : le build Vite produit des fichiers
# statiques, identiques pour toutes les cibles : il tourne sur la plateforme de build (sans émulation).
FROM --platform=$BUILDPLATFORM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS builder

WORKDIR /app
COPY package.json package-lock.json ./
# Les binaires natifs (rolldown, @tailwindcss/oxide, lightningcss) sont des dépendances optionnelles :
# npm ignore silencieusement un téléchargement raté. On vérifie donc leur présence tout de suite,
# pour échouer ici avec un message clair plutôt qu'au `vite build`. Remède : `docker compose build --no-cache web`.
# Aucun script d'installation ne s'exécute (audit S-030) : aucune dépendance n'en a besoin (tesseract.js n'y affiche
# qu'un appel aux dons, fsevents ne sert que sous macOS).
RUN npm ci --ignore-scripts --no-audit --no-fund \
 && node --input-type=module -e "await import('rolldown'); await import('@tailwindcss/oxide'); await import('lightningcss')" \
 || { echo "Binaire natif manquant (dépendance optionnelle npm non téléchargée) : relancer le build avec --no-cache"; exit 1; }
COPY . .
RUN npm run build

# Image nginx non-root (uid 101), écoute sur 8080.
# « final » : l'étape que la CI reconstruit sans cache à chaque publication (audit S-037).
FROM nginxinc/nginx-unprivileged:1.31-alpine@sha256:b5047b9b76845eac124358373c6852377c52e4b05834a47647e955dd91cb8f1e AS final
COPY --chmod=u=rwX,go=rX --from=builder /app/dist /usr/share/nginx/html
COPY --chmod=u=rwX,go=rX nginx.conf /etc/nginx/conf.d/default.conf
COPY --chmod=u=rwX,go=rX nginx-security-headers.conf /etc/nginx/conf.d/security-headers.inc
# Rendu au démarrage (envsubst de l'entrypoint) en /etc/nginx/conf.d/real-ip.conf : adresse réelle du
# client derrière un reverse-proxy (REAL_IP_FROM = adresse ou réseau du proxy ; défaut : rien n'est relu).
COPY --chmod=u=rwX,go=rX nginx-real-ip.conf.template /etc/nginx/templates/real-ip.conf.template
ENV REAL_IP_FROM=127.0.0.1
# Journal d'accès (Phase 8, lot 3) : sortie standard par défaut ; en production, un fichier par jour du volume
# /var/log/colec (NGINX_ACCESS_LOG du compose), dossier du groupe colec-logs (gid 10002, le même dans
# server/Dockerfile), que nginx et le serveur, qui le purge, partagent seuls (audit S-028).
COPY --chmod=u=rwX,go=rX nginx-access-log.inc.template /etc/nginx/templates/access-log.inc.template
ENV NGINX_ACCESS_LOG=/var/log/nginx/access.log
# apk upgrade : les correctifs de sécurité d'Alpine parus depuis le digest épinglé (Trivy en CI, audit S-030).
USER root
RUN apk upgrade --no-cache \
 && addgroup -g 10002 colec-logs && addgroup nginx colec-logs \
 && mkdir -p /var/log/colec && chgrp colec-logs /var/log/colec && chmod 2770 /var/log/colec
USER 101
EXPOSE 8080
