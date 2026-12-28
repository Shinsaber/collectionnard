#!/usr/bin/env bash
# Sauvegarde chiffrée d'une instance (Phase 8, lot 7 ; docs/exploitation.md § 4), exemple de déploiement à adapter à
# son hébergement (voir « Bonnes pratiques » au § 4) : la base (pg_dump, format
# personnalisé) et les images envoyées (volume uploads, vignettes exclues : elles se refont), dans un dépôt restic hors
# du serveur, chiffré par restic (AES-256), gardées COLEC_KEEP (30 jours glissants : docs/decisions.md § 11, décision 7).
# Chaque partie passe par --stdin-from-command : une commande qui échoue ne laisse aucun instantané. Lancée chaque nuit
# par colec-sauvegarde.timer ; le dimanche, ou avec « --verifier », elle relit en plus un dixième des données du dépôt
# (restic check).
#
# Réglages, lus dans COLEC_BACKUP_ENV (défaut /etc/collectionnard/sauvegarde.env, modèle sauvegarde.env.example) :
#   RESTIC_REPOSITORY, RESTIC_PASSWORD_FILE  dépôt restic et fichier de son mot de passe (gardé aussi hors du serveur)
#   AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY dépôt « s3: » (stockage objet d'OVH ou d'un autre prestataire de l'UE)
#   COLEC_DIR      dossier de docker-compose.prod.yml et de .env (défaut : le dossier courant)
#   COLEC_COMPOSE  commande compose (défaut : « docker compose -f docker-compose.prod.yml »)
#   COLEC_KEEP     durée gardée (défaut : 30d)
#   COLEC_PRUNE    « non » : ne purge pas le dépôt (restic forget --prune), laissé à une autre machine ou au cycle de
#                  vie du stockage, quand les clés de ce serveur ne peuvent pas effacer (dépôt en ajout seul, audit
#                  S-019) ; défaut : « oui »
#   COLEC_PING_URL adresse appelée après une sauvegarde réussie (surveillance « homme mort » : l'alerte vient de son
#                  silence) ; vide : aucun appel
set -euo pipefail

env_file=${COLEC_BACKUP_ENV:-/etc/collectionnard/sauvegarde.env}
if [[ -r $env_file ]]; then
	set -a
	# shellcheck source=/dev/null
	. "$env_file"
	set +a
fi
: "${RESTIC_REPOSITORY:?RESTIC_REPOSITORY manquant (voir $env_file)}"
cd "${COLEC_DIR:-.}"
read -ra compose <<<"${COLEC_COMPOSE:-docker compose -f docker-compose.prod.yml}"
keep=${COLEC_KEEP:-30d}
tags=(--host collectionnard --tag colec)

# --stdin-from-command : restic 0.17 au moins.
version=$(restic version | awk '{ print $2 }')
if [[ $(printf '%s\n0.17.0\n' "$version" | sort -V | head -n1) != 0.17.0 ]]; then
	echo "sauvegarde : restic $version trop ancien (0.17 au moins : restic self-update)" >&2
	exit 1
fi

restic snapshots --quiet >/dev/null 2>&1 || restic init
restic backup --quiet "${tags[@]}" --stdin-filename colec.dump --stdin-from-command -- \
	"${compose[@]}" exec -T postgres pg_dump -U colec -d colec --format=custom
restic backup --quiet "${tags[@]}" --stdin-filename uploads.tar --stdin-from-command -- \
	"${compose[@]}" exec -T server tar -C /data/uploads --exclude ./.thumbs -cf - .
# --max-unused 0 : aucun paquet ne garde de données oubliées ; par défaut, restic en tolère 5 %, qui survivraient à la
# durée annoncée par la politique de confidentialité.
if [[ ${COLEC_PRUNE:-oui} != non ]]; then
	restic forget --quiet "${tags[@]}" --keep-within "$keep" --prune --max-unused 0
fi
if [[ ${1:-} == --verifier || $(date +%u) == 7 ]]; then
	restic check --read-data-subset=10%
fi
echo "sauvegarde : terminée ($(restic snapshots --json "${tags[@]}" | grep -o '"short_id"' | wc -l) instantanés gardés)"
if [[ -n ${COLEC_PING_URL:-} ]]; then
	curl -fsS -m 10 --retry 3 "$COLEC_PING_URL" >/dev/null
fi
