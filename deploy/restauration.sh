#!/usr/bin/env bash
# Restauration d'une instance depuis sa sauvegarde restic (Phase 8, lot 7 ; docs/exploitation.md § 4). Exemple de
# déploiement, à adapter à son hébergement : voir « Bonnes pratiques » au § 4.
#
#   restauration.sh --essai      relit la sauvegarde dans une base à part (colec_essai) et compte ce qu'elle contient
#                                face à l'instance en service, sans rien toucher ; à lancer chaque mois
#   restauration.sh --remplacer  remplace la base et les images de l'instance, arrêtée le temps de l'opération ; ce qui
#                                a changé depuis l'instantané est perdu (docs/exploitation.md : refaire les suppressions)
#
# Rien n'est détruit avant que la sauvegarde soit relue (audit S-018) : les instantanés demandés sont cherchés avant
# tout, la base est restaurée à côté (colec_restauration) et les images extraites à côté (uploads/.restauration) ; seule
# une restauration complète prend la place de l'instance, la base par un renommage dans une transaction. Une erreur
# avant ce moment efface ce qui a été restauré à côté et redémarre l'instance telle qu'elle était. L'ancienne base reste
# sous le nom colec_avant_<date>, à effacer une fois l'instance vérifiée (elle contient les comptes supprimés depuis).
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

# snapshot ID PATH : l'instantané ID existe et contient PATH ; sinon, arrêt avant tout le reste.
snapshot() {
	local found
	found=$(restic snapshots --json "${tags[@]}" --path "$2" "$1") || found=""
	if [[ $found != *"\"$2\""* ]]; then
		echo "restauration : instantané $1 introuvable pour $2 (restic snapshots) ; rien n'a été touché" >&2
		exit 1
	fi
}
snapshot "$base" /colec.dump
snapshot "$images" /uploads.tar

dump_base() { restic dump "${tags[@]}" --path /colec.dump "$base" /colec.dump; }
dump_images() { restic dump "${tags[@]}" --path /uploads.tar "$images" /uploads.tar; }
pg() { "${compose[@]}" exec -T postgres "$@"; }
# Sans entrée : dans « dump_base | restore_into », exec -T lui passerait le début de la sauvegarde (audit S-042).
sql() { pg psql -U colec -d postgres -v ON_ERROR_STOP=1 -qAt "$@" </dev/null; }
# restore_into DB : la base DB, neuve, reçoit la sauvegarde (lue sur l'entrée standard). Le rôle du serveur (audit
# S-021) doit exister pour que ses droits soient restaurés : sur un serveur refait, il n'existe pas encore.
restore_into() {
	sql -c "DO \$\$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'colec_app') THEN
		CREATE ROLE colec_app NOLOGIN; END IF; END \$\$" \
		-c "DROP DATABASE IF EXISTS $1 WITH (FORCE)" -c "CREATE DATABASE $1"
	pg pg_restore -U colec -d "$1" --no-owner --exit-on-error
	# Une base d'avant la 1.0 ne se met pas à jour : le serveur la refuserait une fois en place.
	if [[ $(pg psql -U colec -d "$1" -Atc "SELECT to_regclass('schema_version') IS NOT NULL" </dev/null) == t ]]; then
		echo "restauration : cette sauvegarde vient d'une version antérieure à la 1.0, que la 1.0 ne sait pas reprendre" >&2
		return 1
	fi
}
counts() {
	pg psql -U colec -d "$1" -AtF ' ' -c "SELECT 'migration', max(version) FROM schema_migrations
		UNION ALL SELECT 'comptes', count(*) FROM users UNION ALL SELECT 'items', count(*) FROM items
		UNION ALL SELECT 'collections', count(*) FROM collections UNION ALL SELECT 'avis', count(*) FROM reviews" </dev/null
}
uploads() { "${compose[@]}" run --rm -T --no-deps --entrypoint sh server -c "$1"; }

if [[ $mode == --essai ]]; then
	# La copie d'essai ne survit pas au script, même interrompu.
	trap 'sql -c "DROP DATABASE IF EXISTS colec_essai WITH (FORCE)" >/dev/null 2>&1 || true' EXIT
	dump_base | restore_into colec_essai
	echo "restauration : base relue (à gauche : la sauvegarde ; à droite : l'instance)"
	# Lus dans des variables d'abord : une sauvegarde illisible fait échouer l'essai (audit S-043).
	restored=$(counts colec_essai)
	current=$(counts colec)
	paste <(echo "$restored") <(echo "$current") | column -t
	archive=$(dump_images | tar -tf -)
	saved=$(grep -c '[^/]$' <<<"$archive" || true)
	live=$("${compose[@]}" exec -T server find /data/uploads -path /data/uploads/.thumbs -prune -o -type f -print | wc -l)
	echo "restauration : images relues : $saved dans la sauvegarde, $live sur l'instance"
	exit 0
fi

echo "La base et les images de l'instance vont être remplacées par la sauvegarde ($base, $images)."
read -rp "Taper REMPLACER pour continuer : " answer
[[ $answer == REMPLACER ]] || { echo "restauration : abandon" && exit 1; }

# Tout s'arrête sauf PostgreSQL. Jusqu'à la permutation, une erreur efface ce qui a été restauré à côté et redémarre
# l'instance intacte.
mapfile -t services < <("${compose[@]}" config --services | grep -vx postgres)
swapped=no old=""
undo() {
	if [[ $swapped == no ]]; then
		echo "restauration : échec avant la permutation ; l'instance repart telle qu'elle était" >&2
		sql -c "DROP DATABASE IF EXISTS colec_restauration WITH (FORCE)" || true
		uploads 'rm -rf /data/uploads/.restauration' || true
		"${compose[@]}" up -d || true
	elif [[ $swapped == yes ]]; then
		echo "restauration : échec pendant la permutation des images ; la base est restaurée, l'ancienne gardée sous" \
			"$old ; reprendre les images à la main (docs/exploitation.md § 4), puis « ${compose[*]} up -d »" >&2
	fi
}
trap undo EXIT
"${compose[@]}" stop "${services[@]}"
dump_base | restore_into colec_restauration
dump_images | uploads 'rm -rf /data/uploads/.restauration && mkdir /data/uploads/.restauration &&
	tar -C /data/uploads/.restauration -xf -'

# Permutation : la base restaurée prend le nom de l'instance, l'ancienne est gardée à côté ; puis les images.
old=colec_avant_$(date +%Y%m%d%H%M%S)
sql -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'colec' AND pid <> pg_backend_pid()" \
	>/dev/null
sql -c "BEGIN" \
	-c "DO \$\$ BEGIN IF EXISTS (SELECT FROM pg_database WHERE datname = 'colec') THEN
		ALTER DATABASE colec RENAME TO $old; END IF; END \$\$" \
	-c "ALTER DATABASE colec_restauration RENAME TO colec" -c "COMMIT"
swapped=yes
uploads 'cd /data/uploads && find . -mindepth 1 -maxdepth 1 ! -name .restauration -exec rm -rf {} + &&
	find .restauration -mindepth 1 -maxdepth 1 -exec mv {} . \; && rmdir .restauration'
swapped=finished
"${compose[@]}" up -d
counts colec
echo "restauration : terminée. Refaire les suppressions de compte faites depuis l'instantané (docs/exploitation.md § 4)."
echo "restauration : l'ancienne base reste sous le nom $old ; l'effacer une fois l'instance vérifiée :"
echo "  ${compose[*]} exec postgres dropdb -U colec $old"
