#!/usr/bin/env bash
# Restauration d'une instance depuis sa sauvegarde restic (Phase 8, lot 7 ; docs/exploitation.md § 4).
#
#   restauration.sh --essai      relit la sauvegarde dans une base à part (colec_essai) et compte ce qu'elle contient
#                                face à l'instance en service, sans rien toucher ; à lancer chaque mois
#   restauration.sh --remplacer  remplace la base et les images de l'instance, arrêtée le temps de l'opération ; ce qui
#                                a changé depuis l'instantané est perdu (docs/exploitation.md : refaire les suppressions)
#
# Options : --base ID et --images ID, instantanés à prendre (`restic snapshots`) ; défaut : le dernier de chaque partie.
# Réglages : ceux de sauvegarde.sh (COLEC_BACKUP_ENV, RESTIC_*, COLEC_DIR, COLEC_COMPOSE).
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
tags=(--host collectionnard --tag colec)

mode="" base=latest images=latest
while [[ $# -gt 0 ]]; do
	case $1 in
	--essai | --remplacer) mode=$1 ;;
	--base) base=${2:?--base ID} && shift ;;
	--images) images=${2:?--images ID} && shift ;;
	*) echo "restauration : option inconnue $1 (--essai, --remplacer, --base ID, --images ID)" >&2 && exit 2 ;;
	esac
	shift
done
[[ -n $mode ]] || { echo "restauration : --essai ou --remplacer" >&2 && exit 2; }

dump_base() { restic dump "${tags[@]}" --path /colec.dump "$base" /colec.dump; }
dump_images() { restic dump "${tags[@]}" --path /uploads.tar "$images" /uploads.tar; }
pg() { "${compose[@]}" exec -T postgres "$@"; }
# restore_into DB : la base DB, recréée vide, reçoit la sauvegarde (lue sur l'entrée standard).
restore_into() {
	pg sh -c "dropdb -U colec --if-exists --force $1 && createdb -U colec $1 && pg_restore -U colec -d $1 --no-owner --exit-on-error"
}
counts() {
	pg psql -U colec -d "$1" -AtF ' ' -c "SELECT 'migration', max(version) FROM schema_version
		UNION ALL SELECT 'comptes', count(*) FROM users UNION ALL SELECT 'items', count(*) FROM items
		UNION ALL SELECT 'collections', count(*) FROM collections UNION ALL SELECT 'avis', count(*) FROM reviews"
}

if [[ $mode == --essai ]]; then
	dump_base | restore_into colec_essai
	echo "restauration : base relue (à gauche : la sauvegarde ; à droite : l'instance)"
	paste <(counts colec_essai) <(counts colec) | column -t
	saved=$(dump_images | tar -tf - | grep -vc '/$' || true)
	live=$("${compose[@]}" exec -T server find /data/uploads -path /data/uploads/.thumbs -prune -o -type f -print | wc -l)
	echo "restauration : images relues : $saved dans la sauvegarde, $live sur l'instance"
	pg dropdb -U colec colec_essai
	exit 0
fi

echo "La base et les images de l'instance vont être remplacées par la sauvegarde ($base, $images)."
read -rp "Taper REMPLACER pour continuer : " answer
[[ $answer == REMPLACER ]] || { echo "restauration : abandon" && exit 1; }
# Tout s'arrête sauf PostgreSQL, qui reçoit la base.
mapfile -t services < <("${compose[@]}" config --services | grep -vx postgres)
"${compose[@]}" stop "${services[@]}"
dump_base | restore_into colec
dump_images | "${compose[@]}" run --rm -T --no-deps --entrypoint sh server \
	-c 'find /data/uploads -mindepth 1 -delete && tar -C /data/uploads -xf -'
"${compose[@]}" up -d
counts colec
echo "restauration : terminée. Refaire les suppressions de compte faites depuis l'instantané (docs/exploitation.md § 4)."
