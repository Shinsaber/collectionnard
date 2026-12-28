---
name: audit
description: Audit récurrent du code (sécurité, qualité et tests, conformité aux conventions) — mesures outillées puis agents auditeurs en lecture seule, rapport daté dans docs/audits/ et suivi des constats. Ne corrige rien.
argument-hint: "[securite|qualite|conformite|tout] [--depuis <ref git>] [--rapide]"
disable-model-invocation: true
allowed-tools: Bash(${CLAUDE_SKILL_DIR}/scripts/outils.sh *) Bash(git log *) Bash(git diff *) Bash(git show *) Bash(git rev-parse *) Bash(git describe *) Read Grep Glob Agent
---

Tu conduis un **audit en lecture seule** du projet Collectionnard. Tu n'écris que dans `docs/audits/` ; aucun fichier de
code, de configuration ou de documentation n'est modifié, aucune dépendance installée, aucune commande git qui change
l'arbre. Les correctifs sont **proposés**, jamais appliqués : le mainteneur choisit ensuite un lot.

Arguments : `$ARGUMENTS`. Périmètre : `securite`, `qualite`, `conformite`, ou `tout` (défaut). `--depuis <ref>` : commit
ou tag du dernier audit (sinon, lis-le dans la dernière ligne du tableau des audits de `docs/decisions.md` § 13 ; à
défaut, le dernier tag `v*`). `--rapide` : sans build, tests ni govulncheck (revue de code seule, résultat plus pauvre :
le dire dans le rapport).

`docs/audits/` n'existe que le temps d'un audit et de ses correctifs ; ce qui dure est dans `docs/decisions.md` § 13
(derniers numéros, constats acceptés, audits réalisés).

## Déroulé

1. **Contexte.** Lis `docs/decisions.md` § 13 : derniers numéros, constats acceptés, dernier commit audité. Si
   `docs/audits/` existe, un audit n'est pas clos : lis son `suivi.md` (constats `ouvert`) et son dernier rapport
   (« Limites », « Lot de correction proposé »). Lis `CLAUDE.md`, `server/CLAUDE.md`, `web/CLAUDE.md` : ce sont les
   conventions dont on vérifie la conformité.
2. **Mesures.** Lance `${CLAUDE_SKILL_DIR}/scripts/outils.sh <scratchpad>/audit [--depuis <ref>] [--rapide]` (il se
   place lui-même dans `nix develop` si `go` ou `npm` manquent ; compte plusieurs minutes sans `--rapide`). Lis
   `RESUME.md`, puis les fichiers détaillés utiles (`metriques.txt`, `routes-openapi.txt`, `extensions.txt`, `docs.txt`,
   `govulncheck.txt`, `npm-audit.txt`, `go-test.txt`…). Ne relance pas ces outils toi-même.
3. **Agents.** Lance **en parallèle** (un seul message, plusieurs appels `Agent`, `subagent_type: auditeur`) un agent
   par dimension du périmètre. Brief de chaque agent, complet car il ne voit pas cette conversation :
   - la dimension et le contenu de sa checklist (`${CLAUDE_SKILL_DIR}/checklists/<dimension>.md`, à lui donner en
     chemin : il la lit lui-même) ;
   - le dossier des mesures (`<scratchpad>/audit`) et les points de `RESUME.md` qui le concernent ;
   - les constats `ouvert` du suivi relevant de sa dimension (identifiant, titre, emplacement) à revérifier ;
   - la borne `--depuis` et la liste des fichiers modifiés depuis (`git.txt`) : audit **complet**, mais regard
     renforcé sur ce qui a changé ;
   - le format de sortie attendu (il le connaît : constats avec gravité, constaté / supposé, `fichier:ligne`, impact,
     correctif, vérification).
4. **Consolidation.** À la réception des rapports :
   - **Revérifie toi-même** (lecture du code, `grep`) chaque constat **critique** ou **haut** et tout constat
     « supposé » que tu peux trancher ; écarte ce qui ne tient pas, rétrograde ce qui est exagéré. Les agents se
     trompent dans le même ton que lorsqu'ils ont raison.
   - Dédoublonne entre dimensions (un même emplacement cité deux fois : un seul constat, la dimension la plus
     pertinente).
   - Attribue les identifiants en **continuant** la numérotation du suivi (`S-`, `Q-`, `C-` + trois chiffres), ou celle
     de `docs/decisions.md` § 13 sans suivi en place. Elle ne repart jamais à zéro.
   - Pour chaque constat ouvert au départ : `ouvert` (toujours là), `corrigé` (commit cité), `obsolète` ; ne passe
     jamais un constat en `accepté` toi-même, c'est au mainteneur.
5. **Écriture.** Rédige `docs/audits/AAAA-MM-DD.md` d'après `${CLAUDE_SKILL_DIR}/modele-rapport.md` (même date qu'un
   rapport existant : suffixe `-2`). Mets à jour `docs/audits/suivi.md`, ou crée-le d'après le même modèle : lignes des
   nouveaux constats, états des anciens, ligne « Audits réalisés » (date, commit court, périmètre, lien du rapport,
   nombre de nouveaux et de corrigés). Chemins cités en Markdown cliquable relatif au fichier
   (`[store/item.go:42](../../server/internal/store/item.go#L42)`).
6. **Compte rendu** au mainteneur, court : état général en une phrase, tableau des constats critique / haute, ce qui
   s'est amélioré depuis le dernier audit, lot de correction proposé (ordre, effort), limites. Ne commite pas : il relit
   d'abord.

## Clôture

Seulement à la demande du mainteneur, quand plus aucun constat n'est `ouvert` :

1. reporte dans `docs/decisions.md` les décisions prises, chacune dans la section de son sujet ;
2. mets à jour son § 13 : derniers numéros, constats acceptés avec leur raison, ligne de l'audit ;
3. ajoute au § 14 le commit où lire le rapport et le suivi, une fois commités ;
4. propose de supprimer `docs/audits/` : l'historique git le garde.

## Garde-fous

- Pas de modification hors `docs/audits/`, clôture exceptée. Si un agent signale qu'il lui manque un droit, ne contourne
  pas : note-le en « Limites ».
- Un constat sans `fichier:ligne` n'entre pas dans le rapport. Les gravités suivent les définitions du modèle ; un
  rapport où tout est « haute » ne sert à rien.
- Les constats `accepté` (suivi et `docs/decisions.md` § 13) ne sont pas repris, sauf si leur emplacement a changé (le
  signaler alors).
- Les mesures qui échouent par manque de réseau ou d'outil sont consignées telles quelles (« non mesuré »), jamais
  devinées.
- Le rapport doit se lire sans cette conversation : chaque constat est autoportant.
