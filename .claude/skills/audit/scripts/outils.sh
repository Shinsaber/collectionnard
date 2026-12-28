#!/usr/bin/env bash
# Mesures objectives pour /audit : outils de la CI, vulnérabilités, métriques, écarts routes ↔ OpenAPI.
# Usage : outils.sh <dossier-de-sortie> [--depuis <ref git>] [--rapide]
#   --depuis : borne basse pour les diffs (dernier audit) ; --rapide : sans build ni govulncheck ni tests.
# Lecture seule sur le dépôt ; écrit uniquement dans <dossier-de-sortie>. Sortie : un fichier par mesure + RESUME.md.
set -u
# Hérité à « production », NODE_ENV fausse les mesures du front : Vue sans ses outils de test, outillage caché par npm
# (audit Q-062).
unset NODE_ENV
ROOT=$(cd "$(dirname "$0")/../../../.." && pwd)
OUT=${1:?dossier de sortie requis}; shift
DEPUIS=""; RAPIDE=0
while [ $# -gt 0 ]; do
  case "$1" in
    --depuis) DEPUIS=$2; shift 2 ;;
    --rapide) RAPIDE=1; shift ;;
    *) echo "argument inconnu : $1" >&2; exit 2 ;;
  esac
done
if { ! command -v go >/dev/null || ! command -v npm >/dev/null; } && [ -z "${COLEC_AUDIT_IN_NIX:-}" ]; then
  export COLEC_AUDIT_IN_NIX=1
  exec nix develop "$ROOT" -c "$0" "$OUT" ${DEPUIS:+--depuis "$DEPUIS"} $([ $RAPIDE = 1 ] && echo --rapide)
fi
mkdir -p "$OUT"
OUT=$(cd "$OUT" && pwd)   # absolu : des commandes s'exécutent depuis server/ ou web/
RESUME="$OUT/RESUME.md"
: > "$RESUME"
cd "$ROOT"

# run <nom> <dossier> <commande…> : exécute, garde la sortie, note le code de retour.
run() {
  local nom=$1 dir=$2; shift 2
  ( cd "$dir" && "$@" ) > "$OUT/$nom.txt" 2>&1
  local rc=$?
  printf '| `%s` | %s | %s | %s lignes |\n' "$(printf "%s" "$*" | tr "\n" " " | cut -c1-80)" "$dir" "$([ $rc = 0 ] && echo OK || echo "code $rc")" "$(wc -l < "$OUT/$nom.txt")" >> "$RESUME.cmds"
  return $rc
}
: > "$RESUME.cmds"

# ---- Contexte git -----------------------------------------------------------
{
  echo "commit: $(git rev-parse --short HEAD) ($(git log -1 --format=%cd --date=short))"
  echo "branche: $(git rev-parse --abbrev-ref HEAD)"
  echo "tag le plus proche: $(git describe --tags --abbrev=0 2>/dev/null || echo aucun)"
  echo "arbre: $([ -z "$(git status --porcelain)" ] && echo propre || echo 'modifications non commitées')"
  if [ -n "$DEPUIS" ]; then
    echo; echo "## Depuis $DEPUIS"
    git log --oneline "$DEPUIS..HEAD" | head -50
    echo; echo "### Fichiers modifiés"; git diff --no-ext-diff --shortstat "$DEPUIS..HEAD"; git diff --no-ext-diff --name-status "$DEPUIS..HEAD"
    echo; echo "### Migrations touchées (autre chose que A = ajout → à signaler)"
    git diff --name-status "$DEPUIS..HEAD" -- db/migrations | grep -v '^A' || echo "aucune modification d'une migration existante"
  fi
} > "$OUT/git.txt"

# ---- Backend Go -------------------------------------------------------------
run gofmt server sh -c 'gofmt -l . ; test -z "$(gofmt -l .)"'
run go-vet server go vet ./...
run golangci-lint server golangci-lint run ./...
if [ $RAPIDE = 0 ]; then
  run go-test server go test -shuffle=on -cover ./...
  # Profil fusionné (unitaires + intégration) face aux planchers de coverage-floors.txt : demande PostgreSQL
  # (DATABASE_URL ; « code 1 » sans base : couverture non mesurée, à dire dans le rapport).
  run go-couverture server sh -c 'go test -tags integration -shuffle=on -coverpkg=./... -coverprofile="$0/cover.out" ./... >"$0/go-integration.txt" 2>&1; rc=$?; grep -E "^(FAIL|---)" "$0/go-integration.txt"; go run ./internal/tools/covercheck "$0/cover.out"; exit $(( rc | $? ))' "$OUT"
  run govulncheck server govulncheck ./...
fi
run go-outdated server go list -m -u -f '{{if .Update}}{{.Path}} {{.Version}} -> {{.Update.Version}}{{end}}' all
run go-licences server go list -m -f '{{.Path}} {{.Version}}' all

# ---- Frontend ---------------------------------------------------------------
run npm-lint web npm run lint
run npm-lint-openapi web npm run lint:openapi
run npm-format web npm run format:check
run npm-type-check web npm run type-check
if [ $RAPIDE = 0 ]; then
  # Tests, gardes et couverture face aux planchers de scripts/coverage-floors.mjs (rapport dans la sortie, pas sur disque).
  # Les deux étapes de `npm run test:coverage`, à part : des options passées à ce script iraient au cliquet seul.
  run npm-test web sh -c 'npx vitest run --coverage --coverage.reporter=text-summary --coverage.reporter=json-summary --coverage.reportsDirectory="$0" && node scripts/coverage-ratchet.mjs "$0/coverage-summary.json"' "$OUT/web-coverage"
  run npm-build web npm run build
fi
# --include=dev : l'outillage aussi, quelle que soit la configuration de npm (« omit=dev » le cacherait sans le dire).
run npm-audit web npm audit --audit-level=high --include=dev
run npm-outdated web npm outdated --include=dev
run npm-licences web node -e '
const fs=require("fs");const p=require("./package.json");
for (const [k,v] of Object.entries({...p.dependencies})) {
  let l="?"; try { l=JSON.parse(fs.readFileSync("node_modules/"+k+"/package.json","utf8")).license||"?"; } catch(e){}
  console.log(k, v, "->", typeof l==="string"?l:JSON.stringify(l));
}'

# ---- Métriques de code ------------------------------------------------------
{
  echo "## Listes d'exceptions des tests de garde (docs/tests.md § 4) : nombre d'entrées, à comparer au rapport précédent"
  for f in server/internal/*/testdata/*.txt; do
    [ -f "$f" ] && printf '%5d  %s\n' "$(sed 's/#.*//' "$f" | grep -c '|')" "$f"
  done
  for f in web/tests/untested.json web/tests/oversized.json web/tests/fixtures-missing.json web/tests/pagination.json web/tests/row-selection.json web/tests/a11y-known.json; do
    [ -f "$f" ] && printf '%5d  %s\n' "$(node -e 'console.log(Object.keys(require(process.argv[1])).length)' "$ROOT/$f")" "$f"
  done
  # Couples de jetons sous leur seuil de contraste (G10) : la liste est une clé du fichier, à côté des couples déclarés.
  [ -f web/tests/contrast-pairs.json ] && printf '%5d  %s\n' "$(node -e 'console.log(Object.keys(require(process.argv[1]).exceptions).length)' "$ROOT/web/tests/contrast-pairs.json")" "web/tests/contrast-pairs.json (exceptions)"
  [ -f web/tests/single-points.json ] && node -e '
    for (const [k, v] of Object.entries(require(process.argv[1]))) console.log(String(Object.keys(v).length).padStart(5) + "  web/tests/single-points.json (" + k + ")")' "$ROOT/web/tests/single-points.json"
  [ -f web/e2e/connus.json ] && node -e '
    for (const [k, v] of Object.entries(require(process.argv[1]))) console.log(String(Object.keys(v).length).padStart(5) + "  web/e2e/connus.json (" + k + ")")' "$ROOT/web/e2e/connus.json"
  echo; echo "## Planchers de couverture déclarés"
  sed 's/#.*//' server/coverage-floors.txt 2>/dev/null | awk 'NF {print "  go    " $0}'
  sed -n '/coverageFloors = {/,/^};/p' web/scripts/coverage-floors.mjs 2>/dev/null | sed '1d;$d;s/^/  front /'
  echo
  echo "## Fichiers de plus de 400 lignes (hors tests, hors locales i18n)"
  find server web/src -type f \( -name '*.go' -o -name '*.ts' -o -name '*.vue' \) ! -name '*_test.go' ! -name '*.test.ts' ! -path '*/i18n/locales/*' ! -path '*/node_modules/*' \
    -exec wc -l {} + | awk '$1 > 400 && $2 != "total" {print}' | sort -rn
  echo; echo "## SQL construit par fmt.Sprintf dans le store (à vérifier : jamais une clé utilisateur)"
  grep -rn 'fmt.Sprintf' server/internal/store --include='*.go' --exclude='*_test.go' || echo aucun
  echo; echo "## w.Write / http.Error directs dans les handlers (règle : respondJSON / respondError)"
  grep -rnE 'w\.Write\(|http\.Error\(' server/internal/handler --include='*.go' --exclude='*_test.go' || echo aucun
  echo; echo "## pool.Begin hors store.begin (règle : s.begin pour l'acteur de l'historique)"
  grep -rn 'pool\.Begin' server/internal/store --include='*.go' --exclude='*_test.go' || echo aucun
  echo; echo "## catch silencieux côté front"
  grep -rnE 'catch\s*(\([^)]*\))?\s*\{\s*\}' web/src --include='*.ts' --include='*.vue' || echo aucun
  echo; echo "## axios hors api/client.ts pour autre chose qu'isAxiosError (règle : un seul point d'appel HTTP ; garde G7)"
  # Même règle qu'axiosMisuses (web/tests/conventions.ts) : isAxiosError et les types sont permis, commentaires ignorés.
  grep -rnE '\baxios\b' web/src --include='*.ts' --include='*.vue' --exclude='*.test.ts' | grep -v 'api/client.ts' \
    | grep -vE "^[^:]+:[0-9]+:\s*(//|/\*|\*)|import type .* from ['\"]axios['\"]|import \{ *isAxiosError *\} from ['\"]axios['\"]|import axios from ['\"]axios['\"]|axios\.isAxiosError\(" \
    | grep . || echo aucun
  echo; echo "## Couleurs Tailwind brutes ou variante dark: dans les vues et composants (règle : utilitaires sémantiques)"
  grep -rnoE '\b(bg|text|border|ring|from|to)-(gray|slate|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-[0-9]{2,3}\b|\bdark:[a-z-]+' web/src/views web/src/components --include='*.vue' | sort | uniq -c | sort -rn | head -40 | grep . || echo aucun
  echo; echo "## any explicites en TypeScript"
  grep -rnE ':\s*any\b|as any\b' web/src --include='*.ts' --include='*.vue' | grep -v '.test.ts' | wc -l
  echo; echo "## TODO / FIXME / XXX"
  grep -rnE 'TODO|FIXME|XXX' server web/src --include='*.go' --include='*.ts' --include='*.vue' | grep -v node_modules || echo aucun
  echo; echo "## Boutons icône sans aria-label (heuristique : ElButton avec <i et sans aria-label sur la même ligne)"
  grep -rnE '<(el-button|ElButton)[^>]*>\s*<i ' web/src --include='*.vue' | grep -v 'aria-label' | head -20 | grep . || echo aucun
} > "$OUT/metriques.txt"

# ---- Routes Go ↔ chemins OpenAPI ------------------------------------------------
{
  norm() { sed -E 's/\{[^}]+\}/{}/g' | sort -u; }
  grep -oE '\.(Get|Post|Put|Delete|Patch)\("/api/v1[^"]*"' server/internal/handler/handler.go | sed -E 's/.*"\/api\/v1([^"]*)"/\1/' | sed 's/\*$//' | sed -E 's/\/$//' | norm > "$OUT/.routes"
  grep -E '^  /[a-zA-Z]' api/openapi.yaml | sed -E 's/^  (\/[^:]*):.*/\1/' | norm > "$OUT/.paths"
  echo "## Routes du Router() absentes d'openapi.yaml"; comm -23 "$OUT/.routes" "$OUT/.paths" | sed 's/^/  /' ; echo "  (fin)"
  echo "## Chemins d'openapi.yaml sans route"; comm -13 "$OUT/.routes" "$OUT/.paths" | sed 's/^/  /' ; echo "  (fin)"
  echo "(les paramètres sont normalisés en {} ; /uploads/{} côté Router est servi par un handler générique)"
  rm -f "$OUT/.routes" "$OUT/.paths"
} > "$OUT/routes-openapi.txt"

# ---- Extensions x-* : gérées partout ? ----------------------------------------
{
  echo "## Extensions x-* des paquets de domaine et nombre d'occurrences dans chaque lieu qui doit les connaître"
  printf '%-22s %-14s %-16s %-14s %-8s %-14s\n' extension DynamicForm SchemaBuilder lib/schema.ts README conception
  for x in $(grep -ohE '"x-[a-z-]+"' server/internal/domains/packages/*.json | tr -d '"' | sort -u); do
    c() { grep -rc -- "$x" "$@" 2>/dev/null | awk -F: '{s+=$NF} END {print s+0}'; }
    printf '%-22s %-14s %-16s %-14s %-8s %-14s\n' "$x" "$(c web/src/components/common/DynamicForm.vue web/src/components/common/ImageGalleryField.vue)" \
      "$(c web/src/components/common/SchemaBuilder.vue web/src/components/common/SchemaRootCard.vue web/src/components/common/SchemaFieldCard.vue web/src/components/common/SchemaFieldConstraints.vue web/src/components/common/SchemaImageCategories.vue web/src/components/common/SchemaEnumLabels.vue web/src/components/common/schemaBuilderConvert.ts web/src/components/common/schemaBuilderTypes.ts)" \
      "$(c web/src/lib/schema.ts)" "$(c README.md)" "$(c docs/conception.md)"
  done
} > "$OUT/extensions.txt"

# ---- Documentation : tableaux, liens, motifs périmés (audit C-013) -------------
{
  echo "## Fichiers de docs/ absents du tableau du README ou de CLAUDE.md (docs/audits/ excepté : il ne dure que le temps d'un audit)"
  # Une ligne de dossier (« (docs/modeles/) ») couvre les fichiers qu'il contient.
  manque=0
  for f in $(find docs -name '*.md' | grep -v '^docs/audits/' | sort); do
    for idx in README.md CLAUDE.md; do
      grep -qF "($f)" "$idx" || grep -qF "($(dirname "$f")/)" "$idx" || { echo "$f absent de $idx"; manque=1; }
    done
  done
  [ "$manque" = 0 ] && echo aucun
  echo; echo "## Liens relatifs cassés (README, CLAUDE.md, docs/ ; rapports datés d'audit exceptés, figés à leur date)"
  casse=0
  for md in README.md CLAUDE.md server/CLAUDE.md web/CLAUDE.md $(find docs -name '*.md' | grep -vE '^docs/audits/[0-9]{4}-[0-9]{2}-[0-9]{2}(-[0-9]+)?\.md$'); do
    for lien in $(grep -oE '\]\([^)#[:space:]]+' "$md" | sed 's/^](//' | grep -vE '^(https?|mailto):'); do
      [ -e "$(dirname "$md")/$lien" ] || { echo "$md -> $lien"; casse=1; }
    done
  done
  [ "$casse" = 0 ] && echo aucun
  echo; echo "## Motifs périmés relevés par les audits (C-013, C-014)"
  grep -nE 'en cours, P7-1|à 012|Trois rôles|alpine:3\.22|Phases 1 à 5|Cinq niveaux' README.md CLAUDE.md docs/conception.md server/CLAUDE.md || echo aucun
} > "$OUT/docs.txt"

# ---- Résumé --------------------------------------------------------------------
{
  echo "# Mesures collectées le $(date +%F) — $(head -1 "$OUT/git.txt")"
  echo
  echo "| Commande | Dossier | Résultat | Sortie |"; echo "| --- | --- | --- | --- |"
  cat "$RESUME.cmds"
  echo
  echo "Fichiers : git.txt, metriques.txt, routes-openapi.txt, extensions.txt, et un fichier par commande ci-dessus."
  echo
  echo "## Extraits"
  echo '```'; sed -n '1,12p' "$OUT/metriques.txt"; echo '```'
  echo '```'; cat "$OUT/routes-openapi.txt"; echo '```'
  [ -f "$OUT/govulncheck.txt" ] && { echo '```'; grep -E 'Vulnerability|No vulnerabilities|vulnerabilit' "$OUT/govulncheck.txt" | head -20; echo '```'; }
  [ -f "$OUT/npm-audit.txt" ] && { echo '```'; tail -5 "$OUT/npm-audit.txt"; echo '```'; }
  [ -f "$OUT/go-test.txt" ] && { echo '```'; grep -E 'coverage|FAIL' "$OUT/go-test.txt"; echo '```'; }
} > "$RESUME"
rm -f "$RESUME.cmds"
echo "Mesures écrites dans $OUT (voir RESUME.md)"
