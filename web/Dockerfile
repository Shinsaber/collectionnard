# Multi-architecture (CI : linux/amd64 et linux/arm64) : le build Vite produit des fichiers
# statiques, identiques pour toutes les cibles : il tourne sur la plateforme de build (sans émulation).
FROM --platform=$BUILDPLATFORM node:26-alpine@sha256:6bd9ab43c0ec0190ca7b2d193906cb8b7edf6e7f4afa43ddeccd6452710bffb5 AS builder

WORKDIR /app
COPY package.json package-lock.json ./
# Les binaires natifs (rolldown, @tailwindcss/oxide, lightningcss) sont des dépendances optionnelles :
# npm ignore silencieusement un téléchargement raté. On vérifie donc leur présence tout de suite,
# pour échouer ici avec un message clair plutôt qu'au `vite build`. Remède : `docker compose build --no-cache web`.
RUN npm ci --no-audit --no-fund \
 && node --input-type=module -e "await import('rolldown'); await import('@tailwindcss/oxide'); await import('lightningcss')" \
 || { echo "Binaire natif manquant (dépendance optionnelle npm non téléchargée) : relancer le build avec --no-cache"; exit 1; }
COPY . .
RUN npm run build

# Image nginx non-root (uid 101), écoute sur 8080.
FROM nginxinc/nginx-unprivileged:1.31-alpine@sha256:b5047b9b76845eac124358373c6852377c52e4b05834a47647e955dd91cb8f1e
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY nginx-security-headers.conf /etc/nginx/conf.d/security-headers.inc
# Rendu au démarrage (envsubst de l'entrypoint) en /etc/nginx/conf.d/real-ip.conf : adresse réelle du
# client derrière un reverse-proxy (REAL_IP_FROM = adresse ou réseau du proxy ; défaut : rien n'est relu).
COPY nginx-real-ip.conf.template /etc/nginx/templates/real-ip.conf.template
ENV REAL_IP_FROM=127.0.0.1
# Journal d'accès (Phase 8, lot 3) : sortie standard par défaut ; en production, un fichier par jour du volume
# /var/log/colec (NGINX_ACCESS_LOG du compose), dossier ouvert à l'écriture du serveur qui le purge.
COPY nginx-access-log.inc.template /etc/nginx/templates/access-log.inc.template
ENV NGINX_ACCESS_LOG=/var/log/nginx/access.log
USER root
RUN mkdir -p /var/log/colec && chmod 0777 /var/log/colec
USER 101
EXPOSE 8080
