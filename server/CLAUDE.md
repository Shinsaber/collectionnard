# Backend Go — conventions

Module : `github.com/shinsaber/colec`. Entrée : `main.go` (sous-commandes dans `cmd.go`).

Ce document dit les règles et les pièges du serveur. Les raisons des choix sont dans
[`docs/decisions.md`](../docs/decisions.md), le contrat de l'API dans [`api/openapi.yaml`](../api/openapi.yaml), la
politique de tests dans [`docs/tests.md`](../docs/tests.md).

## Sommaire

| Pour… | Sections |
| --- | --- |
| Comprendre le serveur | [Trajet d'une requête](#trajet-dune-requête) · [Paquets](#paquets) · [Configuration](#configuration) |
| Écrire un endpoint | [Checklist](#ajouter-ou-modifier-un-endpoint--checklist) · [Erreurs et réponses](#erreurs-et-réponses) · [Lire une requête](#lire-une-requête) · [Tests](#tests) |
| Droits et données des membres | [Accès et session](#accès-et-session) · [Comptes](#comptes) · [Données personnelles et traces](#données-personnelles-et-traces) · [Textes légaux](#textes-légaux) |
| Stocker | [Base de données](#base-de-données) · [Images](#images) |
| Catalogue | [Items et relations](#items-et-relations) · [Import et export](#import-et-export) · [Fusion de doublons](#fusion-de-doublons) · [Propositions](#propositions) · [Paquets de domaine](#paquets-de-domaine) · [Connecteurs](#connecteurs-sources-externes) |
| Collections | [Lots](#collections-et-lots) · [Regroupement et complétude](#regroupement-et-complétude) · [Prêts](#prêts) · [Cadeaux réservés](#cadeaux-réservés) |
| Entre membres | [Visibilité et partage](#visibilité-et-partage) · [Amis](#amis) · [Blocage et recommandations](#blocage-et-recommandations) · [Avis, commentaires, articles](#avis-commentaires-articles) · [Modération](#modération) · [Notifications](#notifications-et-rappels) |
| Exploiter | [Limites](#limites) · [Journaux, tâches de fond, arrêt](#journaux-tâches-de-fond-arrêt) |

## Trajet d'une requête

```mermaid
flowchart TD
    client["Navigateur"] --> nginx["nginx : TLS en amont, CSP, limite des lectures publiques"]
    nginx --> communs["Middleware communs : identifiant de requête, journal, reprise sur panique, adresse réelle"]
    communs --> routeur{"Router() : quel groupe ?"}

    routeur -->|"connexion, session, signalement"| limiteur["RateLimiter : par adresse"]
    routeur -->|"/public, /share, avis"| optionnel["OptionalAuthenticate : anonyme ou jeton valide"]
    routeur -->|"tout le reste"| auth["Authenticate : jeton, puis compte relu en base"]
    auth --> acteur["withActor : auteur des écritures"]
    acteur --> conditions["requireAcceptedTerms : 403 terms_pending"]
    conditions --> role["RequireRole ou RequireAdmin, selon le groupe"]

    limiteur --> handler
    optionnel --> handler
    role --> handler
    handler["Handler : lit, contrôle les droits, met en forme"]
    handler --> validateur["validator : attributs face au JSON Schema du type"]
    handler --> prive["privacy : retire ce que le lecteur ne doit pas voir"]
    handler --> store["Store : interface, écrite avec pgx"]
    store --> pg[("PostgreSQL, rôle colec_app : contraintes, déclencheurs d'historique")]
    handler -.-> uploads[("UPLOAD_DIR : images")]
    handler -.-> sources["Sources externes : Wikidata, BnF, MusicBrainz, TVmaze"]
    handler --> reponse["respondJSON ou respondError"]
```

Quelques lectures publiques n'ont ni jeton ni limiteur dans le serveur : `/healthz`, `/legal/{kind}`, `/uploads/…`.
Dans les tests de handler, `MockStore` remplace le store : tout s'exerce sans PostgreSQL.

## Paquets

Sous `internal/`, un fichier par domaine fonctionnel dans `store` et `handler`.

| Paquet | Rôle |
| --- | --- |
| `model` | Structures JSON (entités, `*Create`, `*Update`, `Pagination`, `APIError`), constantes et règles sans dépendance (`IsLendable`, `SortKeys`, `Retain*`) |
| `store` | Interface `Store` (`store.go`) et son implémentation pgx, `PgStore` |
| `handler` | Handlers HTTP ; **toutes les routes** dans `handler.go` → `Router()` |
| `middleware` | Jeton et compte (`Auth`), rôles, `RateLimiter`, `TrustedProxyRealIP`, `RequestLogger` |
| `validator` | `ValidateAttributes(schema, data)`, `CheckSchema`, `FormatValidationError` (l'échec d'un `anyOf` y nomme ses alternatives) ; schémas compilés mis en cache par empreinte du contenu |
| `privacy` | Niveaux de visibilité (`Visibilities`), `Viewer`, `CanView`, `Levels` / `LevelsOf`, `HiddenFields`, `StripAttributes`, `StripSchema` |
| `label` | `Render` : libellé d'un item par `x-label` ; `PropertyKeys` : clés dans l'ordre d'affichage ; `LanguageName`. Pendant de `web/src/lib/schema.ts`, cas partagés dans `web/tests/fixtures/label-cases.json` |
| `itemquery` | Recherche avancée de `GET /items` : filtres, tri, plein texte, validés contre le schéma. Pendant de `web/src/lib/itemSearch.ts` |
| `identifier` | Champs `x-identifier` d'un schéma (premier niveau, ou un niveau dans un objet) et leurs valeurs |
| `itemmerge` | Règles de fusion : `Attributes` (valeurs gardées, champs vides complétés, désaccords), `Gallery`, `Links`, `Union`. Partagées par la fusion d'items, la fusion de lots et les connecteurs |
| `review` | Règles d'un avis : `CheckSchema` (critères entiers de 0 à 10), `Rate`, `MinRatings`, `MaxBody`, `Languages` (pendant de `web/src/i18n/langs.ts`) |
| `collstats` | Statistiques d'une collection déduites du schéma de son type ; la complétude est calculée en SQL (`store/stats.go`) |
| `csvexport` | Mise à plat CSV : colonnes tirées du schéma, `clé.langue` pour un `i18n-text`, BOM, anti-injection de formules |
| `domains` | Paquets de domaine embarqués et leur plan d'installation |
| `external` | Client HTTP commun des sources ouvertes, un sous-paquet par source, `connectors/` |
| `dbmigrate` | Migrations tern, seeds, rôle `colec_app` (`EnableAppRole`) |
| `logfile` | Journal en un fichier par jour (`Daily`) et sa purge (`Purge`) |
| `pow` | Preuve de travail du signalement public, pendant de `web/src/lib/pow.ts` |
| `testutil` | `MockStore`, serveurs, jetons et fixtures de test ; relevé des réponses de chaque route (`RouteHits`) |
| `guard` | Support des tests de garde : `Check` (exceptions), `CheckDeclared` (déclarations) |
| `tools/covercheck` | Compare un profil de couverture aux planchers |
| `tools/notices` | Réunit les licences des modules compilés, à la construction de l'image |

## Configuration

Variables d'environnement, lues par `config/config.go`. Un nombre, une durée ou un booléen illisible fait refuser le
démarrage.

| Variable | Défaut | Effet |
| --- | --- | --- |
| `DATABASE_URL` | **obligatoire** | Connexion du serveur, avec le rôle `colec_app` en production |
| `JWT_SECRET` | **obligatoire** | 32 caractères au moins. Avec `TRUSTED_PROXY=true`, un secret écrit dans le dépôt est refusé (`PublicJWTSecrets`, audit S-029) |
| `PORT` | 8080 | |
| `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL` | 15m, 720h | Durées du jeton d'accès et du refresh token |
| `TRUSTED_PROXY` | false | Lit l'adresse dans `X-Real-IP` ; seulement derrière nginx, sinon le client la choisit |
| `LOGIN_RATE_LIMIT` | 10 | Par minute et par adresse, dans trois compteurs séparés (six fois plus pour `refresh` et `logout`, audit S-036) ; à la connexion, autant par nom d'utilisateur en 15 min |
| `MEMBER_INVITES` | false | Seuls les admins invitent |
| `PROPOSAL_QUOTA` | 5 | Propositions en attente par membre, plus une par proposition acceptée |
| `GRAPH_MAX_NODES` | 500 | Nœuds d'un graphe |
| `UPLOAD_DIR` | `uploads` | Dossier des images |
| `MAX_UPLOAD_SIZE`, `MAX_IMPORT_SIZE` | 10 Mio, 20 Mio | Taille d'une image, d'un fichier d'import |
| `UPLOAD_RATE_LIMIT`, `UPLOAD_RATE_BYTES` | 60, 300 Mio | Par heure et par compte, admins exemptés |
| `UPLOAD_STORAGE_QUOTA` | 1 Gio | Par compte en tout, admins exemptés |
| `UPLOAD_PURGE_INTERVAL` | 24h | Purge des images inutilisées ; `0` la désactive |
| `EXTERNAL_USER_AGENT` | `DefaultExternalUserAgent` | User-Agent envoyé aux sources externes |
| `CATALOG_LICENSE` | vide | Licence écrite dans l'export du catalogue : `CC-BY-SA-4.0`, ou rien |
| `LOG_DIR` | vide | Vide : sortie standard ; sinon un fichier par jour |
| `LOG_RETENTION_DAYS` | 183 | Durée des fichiers de `LOG_DIR` |
| `LOG_FORMAT`, `LOG_LEVEL` | json, info | `LOG_FORMAT=text` en développement |

`POSTGRES_APP_PASSWORD` n'est lue que par `colec-server migrate`. `MIGRATIONS_DIR`, `SEED_FILE` et `SEED_ON_EMPTY` ne
servent qu'aux sous-commandes. **Une nouvelle variable** est transmise par les deux fichiers compose (ou posée par
l'image) et décrite dans le README, sinon le garde `config/deploy_test.go` échoue.

## Erreurs et réponses

- **Store** : renvoyer `store.ErrNotFound` / `store.ErrConflict` ou une erreur propre au cas ; le handler traduit.
  `handleStoreError` répond 404, 409 `conflict`, ou 500.
- **Handler** : `respondJSON`, `respondError(w, status, code, message)`, `respondValidationError` (422
  `validation_error`), jamais de `w.Write` à la main. Seules exceptions : les pièces jointes d'export
  (`handler/export.go`), l'export du compte écrit en flux (`accountStream`) et les fichiers d'images.
- **Un 500 ne dit jamais sa cause au client** : `respondInternal` et `handleStoreError` la journalisent avec le
  `request_id`.
- **Tout code d'erreur** est nommé par la réponse de même statut de l'opération dans la spec (entre accents graves dans
  la description, ou par l'exemple), listé dans l'`enum` du schéma `Error` et traduit dans
  `web/src/i18n/locales/*/errors.ts`. Toute opération déclare 500, et 401 si elle peut refuser un jeton (garde G2).
- **Comparer une erreur** par `errors.Is` / `errors.As`, jamais par `==` ni par assertion de type (`errorlint`, Q-023).
- **Une liste n'est jamais `null`** (audit U-004) : `model.NewPaginatedResponse` remplace un slice `nil` ; une liste
  sans enveloppe le fait dans son handler.

## Lire une requête

- **Corps JSON** : `decodeJSON(w, r, &in)` puis `respondDecodeError(w, err)` (1 Mio au plus, sinon 413). `readImport` a
  sa propre limite, `MAX_IMPORT_SIZE`.
- **Paramètres** : `parsePagination` borne `per_page` à 100 (20 par défaut) ; `parseUUID` et `parseOptionalUUID`
  répondent 400 sur un UUID invalide ; `searchText` borne une recherche.
- **Langue du lecteur** : `readerLang(r)`, lue dans `Accept-Language`, que le front envoie.
- **Jeton d'un lien public** (invitation, partage, lien d'ami, suivi d'un signalement) : lu par `tokenOf(r)` dans
  l'en-tête `X-Token`, **jamais dans le chemin ni la requête**, que le journal d'erreurs de nginx écrit en entier. Un
  jeton qu'on accepte ou qu'on consomme va dans le corps. Garde `TestNoSecretInPathNorLogs` (S-010).

## Accès et session

| Niveau dans `Router()` | Pour |
| --- | --- |
| Public | Santé, textes légaux, images ; connexion, session et signalement, derrière un `RateLimiter` chacun |
| `OptionalAuthenticate` | `/public/…`, `/share`, lecture des avis, commentaires et articles : anonyme (`GetUserID` = `uuid.Nil`) ou jeton valide ; un jeton invalide répond 401 |
| `Authenticate` | Tout membre connecté |
| `RequireRole(admin, contributor)` | Écriture du catalogue, import direct depuis une source externe |
| `RequireRole(admin, moderator)` | Modération des contenus des membres |
| `RequireAdmin` | Méta-types, comptes, import et export du catalogue, domaines, suppression et fusion d'items |

- **Le compte est relu à chaque requête** (`UseSessions`, branché sur `Store.SessionState`), sans cache : rôle, compte
  désactivé (401 `account_disabled`), compte supprimé ou jeton émis avant `sessions_valid_after` (401), conditions à
  accepter (S-022, S-026). Le rôle écrit dans le jeton ne décide de rien.
- **Conditions à accepter** : `requireAcceptedTerms` refuse toute écriture par 403 `terms_pending`, admins compris, sauf
  `POST /me/terms` et `DELETE /me` (`termsExempt`). Les lectures restent ouvertes. **Toute écriture connectée nomme
  `terms_pending` dans son 403** (garde `TestSpecDeclaresTermsPending`).
- **Refresh token** : opaque, renouvelé à chaque `/auth/refresh`, seule son empreinte SHA-256 est stockée. Il ne voyage
  que dans le cookie `__Secure-colec_refresh` (`handler/session_cookie.go`), posé par `issueTokens`, relu par
  `sessionToken`, effacé par la déconnexion et par un refresh refusé. Aucune réponse ne le contient.
- **En-tête `X-Colec-Client`** : exigé par `sessionToken` et, sur les routes qui ouvrent une session, par
  `requireClient` (403 `forbidden`). Un formulaire d'un autre site ne peut donc pas ouvrir la session d'un compte qu'il
  choisit (S-015).
- **Limite par adresse** : la clé `RateKey` est l'adresse IPv4, ou le /64 d'une IPv6 (S-016). `Admit` compte une clé
  choisie par le handler, comme le nom d'utilisateur en minuscules à la connexion.

## Comptes

- **Invitations et liens de réinitialisation** : jeton aléatoire (`newToken`) montré une fois, seule son empreinte est
  stockée, le front construit le lien. L'inscription tient en une transaction, l'invitation verrouillée.
- **Rotation** : `RotateRefreshToken` tient en une transaction qui verrouille d'abord le compte, comme `SetPassword` ;
  un nouveau mot de passe coupe donc aussi le jeton qu'elle crée (S-041).
- **Admin écarté** : `withdrawGrants` efface, dans la transaction qui le rétrograde, le désactive ou le supprime, ses
  invitations en attente à un rôle supérieur et ses liens de réinitialisation (S-039).
- **Révocation** : désactiver un compte, changer ou réinitialiser son mot de passe supprime ses refresh tokens. Un
  nouveau mot de passe pose aussi `sessions_valid_after` (`sessionCut` : horloge du serveur, coupée à la seconde comme
  `iat`).
- **Désactiver exige un motif**. `Login` le donne dans `details.reason` une fois le mot de passe vérifié, jamais avant.
- **Dernier admin actif** : `UpdateUser` et `DeleteAccount` verrouillent les admins et refusent (`ErrLastAdmin`, 409
  `last_admin`).
- **Mot de passe actuel** : demandé par `ChangeEmail`, `ChangePassword` et la suppression de son compte, toujours par
  `checkOwnPassword` (10 vérifications par heure, admins compris, S-025).
- **Nom réservé** : le nom d'un compte supprimé reste un an dans `reserved_usernames`, pour tous (S-023).
  `refuseReservedName` le vérifie **après** l'`INSERT`, ce qui ferme la course avec une suppression simultanée.
- **Compte « membre supprimé »** (`users.ghost`, `ensureGhost`) : il porte les contributions anonymisées. **Toute
  nouvelle requête qui liste ou adresse un compte ajoute `NOT ghost`.**
- **Suppression** (`DeleteAccount`) : identifiants copiés dans `closed_accounts` (jamais le mot de passe), nom réservé,
  contributions anonymisées ou effacées, puis `DELETE FROM users` et les règles du schéma. Elle s'écrit au
  journal (`account deleted`) pour être refaite après une restauration ([`docs/exploitation.md`](../docs/exploitation.md)).

## Données personnelles et traces

Obligations et durées : [`docs/cadre-legal.md`](../docs/cadre-legal.md) § 2 et 3.

- **Carte des données (G16)** : toute clé étrangère vers `users`, avec sa règle `ON DELETE`, et toute colonne de `users`
  figurent dans `store/testdata/personal_data.txt`, avec leur sort à la suppression du compte et leur présence dans
  l'export. Une table qui nomme un membre fait échouer le garde tant que sa ligne manque.
- **Export du compte** (`GET /me/export`) : une entrée d'`accountSections` par table, comparée à la carte par
  `TestAccountExportCoversPersonalData`. Il s'écrit à mesure qu'il se lit (`store.AccountWriter`) : une erreur en cours
  d'envoi coupe la connexion (Q-028). Une colonne qui nomme un modérateur ou un décideur est un secret (S-017).
  Piège SQL : `to_jsonb(t) - NULL` vide la ligne, d'où le `COALESCE` autour des secrets.
- **Traces d'identification** : **un nouveau contenu public, ou une nouvelle écriture d'un contenu tracé, appelle
  `h.trace(r, userID, op, action, ref)`** après son succès. Un changement d'adresse ou de mot de passe laisse aussi une
  trace. Un import qui écrit le catalogue passe par `traceImport`. La trace s'écrit sous un contexte détaché de la
  requête : un client qui coupe la connexion ne l'efface pas (Q-026).
- **Conservation** (`RunRetention`, chaque jour) : une règle par sorte de ligne dans `retentionRules`, durées
  `model.Retain*` ; un an légal y vaut 366 jours. Une règle en échec ne retient pas les suivantes (Q-029). Puis la purge
  des fichiers de `LOG_DIR`.
- **Cookie** : un `http.Cookie` au nom littéral, déclaré dans `handler/testdata/cookies.txt` (G15).

## Textes légaux

`handler/legal.go`, `store/legal.go`. Quatre sortes : `legal_notice`, `terms`, `privacy`, `sources`.

- Publier crée une version, sans brouillon. Le numéro est calculé dans l'`INSERT` : de deux publications simultanées, la
  seconde répond 409 `conflict`.
- Des conditions publiées avec `requires_acceptance` posent `pending_terms_version` sur `/auth/me` et sur les réponses
  de connexion (`withPendingTerms`).
- L'inscription vérifie `terms_version` (`acceptedTerms` : 400 `terms_required`, 409 `terms_outdated`) et l'enregistre
  avec sa date.

## Base de données

- **Rôle `colec_app`** (S-021) : le serveur n'est ni superutilisateur ni propriétaire des tables. `migrate`, lancé par
  le propriétaire, ouvre ce rôle avec `POSTGRES_APP_PASSWORD`. Il lit et écrit les lignes de toute table, sans `CREATE`
  ni `TRUNCATE` ; `moderation_log` en `SELECT, INSERT`, `schema_migrations` en `SELECT`.
- **Rien de ce que fait le serveur ne demande d'être propriétaire.** Une opération qui le demande passe par une fonction
  `SECURITY DEFINER` au `search_path` fixé et bornée en SQL, comme `purge_moderation_log`, qui garde toujours deux ans.
- **Nouvelle table** : les privilèges par défaut lui donnent ses droits. Une table en ajout seul retire les siens dans
  sa migration et entre dans `TestAppRoleGrants`.
- **Nouvelle clé étrangère** : un index dont elle est la première colonne (garde `TestForeignKeysAreIndexed`, Q-019).
- **Garder l'état dans l'écriture** : `UPDATE … WHERE status = …`, puis zéro ligne → `ErrConflict`, jamais une lecture
  antérieure seule (Q-017).
- **Verrous toujours dans le même ordre** : plusieurs lots ou items dans l'ordre de leurs identifiants ; un lot, puis sa
  réservation ; les items, puis les relations, puis les propositions ; les nouvelles étiquettes dans l'ordre de leurs
  noms (`upsertItemTags`). Une écriture sur un item le verrouille d'abord (`lockItem`, Q-051).
- Toute requête est bornée à 10 s par PostgreSQL (`statementTimeout`).
- Une base d'une version 0.x est refusée (`dbmigrate.CheckBase`).

## Items et relations

- **Attributs** : toute écriture passe par `validator.ValidateAttributes` avec le schéma du méta-type. Tout
  `attributes_schema` écrit passe par `checkAttributesSchema` (`"type": "object"` à la racine, compilable, sans `$ref`
  externe).
- **`x-order`** ne se lit que par `label.PropertyKeys` (garde `TestXOrderReadByLabelOnly`).
- **`GET /items`** : filtres et tri par attribut exigent `item_type_id` et passent par `itemquery`. Le store n'injecte
  jamais une clé dans le SQL (`attributes -> $n::text`). Un `i18n-text` se trie dans la langue du lecteur. Plein texte :
  colonne `search_tsv` et fonction `f_unaccent`.
- **`GET /items/{id}/graph`** : `max_depth` jusqu'à 5 (10 pour un admin), 20 `relation_type_ids`, `GRAPH_MAX_NODES`
  nœuds, 5 s (503 `timeout`).
- **Rang d'une relation** (`x-sort`, C-008) : `model.SortKeys` et `CheckSortKeys`, contrôlés à l'écriture d'un type, à
  l'import et à l'installation d'un paquet. Le tri SQL (`sortKeysOrder`) lit les clés dans le schéma de chaque ligne.
- **Historique** : des déclencheurs écrivent `item_history` et `relation_history`. **Toute transaction qui écrit dans le
  catalogue s'ouvre par `s.begin(ctx)`**, pas `s.pool.Begin`, pour transmettre l'acteur posé par `withActor` (garde
  `TestCatalogWritesHaveAnAuthor`, Q-045) ; `store.WithOrigin` précise l'origine. L'auteur d'une version est montré
  selon la visibilité **actuelle** de son profil ; les admins le voient toujours.

## Import et export

`store/export.go`, `store/collection_import.go`.

- Une transaction, un savepoint par entité : le rapport liste toutes les erreurs du fichier. Annulation si erreur ou
  `dry_run`.
- L'upsert distingue créé, mis à jour et inchangé : `ON CONFLICT … WHERE … IS DISTINCT FROM … RETURNING (xmax = 0)`.
- **Étiquettes** : `tags` absent, elles sont gardées ; vide, elles sont retirées. L'export les écrit toujours.
- **Changer le type d'un item** : permis à l'import d'un admin, refusé si une relation de l'item n'admet pas le nouveau
  type (`checkRetyped`).
- **Une nouvelle table du catalogue entre dans l'export et dans l'import.** Un champ ajouté à `model.CatalogExport` se
  classe aussi dans `payloadRules` ([Propositions](#propositions)).
- Les relations de contexte d'un type d'avis s'écrivent après les types de relation (`reviewTypeContexts`).
- L'import d'une collection refuse de descendre un lot sous ses exemplaires prêtés, et refuse un fichier où manque un
  lot prêté (S-013).

## Fusion de doublons

`handler/item_merge.go`, `store/item_merge.go`.

- `MergeItems` déplace vers l'item gardé tout ce qui référence l'autre, en une transaction. `dry_run` fait tout puis
  annule.
- **Toute nouvelle colonne qui référence `items` y est traitée** et entre dans `MergedReferences` (garde
  `TestMergeCoversItemReferences`).
- `item_merges` garde l'ancienne adresse : `GET /items/{id}` y répond 404 `item_merged` avec `details.merged_into`. Les
  imports passent par `mergedItems` pour ne pas recréer le doublon.
- **Propositions ouvertes** (`retarget`) : une modification du doublon devient une modification de l'item gardé,
  comparée à ce que l'auteur a lu, le doublon. `ProposalBase.Merged` nomme ces entités, brouillon compris, et
  `SubmitProposal` garde leur instantané (Q-050).
- Le compte rendu ne dit rien des cadeaux réservés. Suivre une fusion ne change pas la date de modification d'un avis,
  d'un article ou d'un lot. Celle d'un avis ou d'un article ne suit que ce que son auteur écrit (déclencheurs
  `UPDATE OF`, Q-038) : une nouvelle colonne de leur contenu s'ajoute à la liste.

## Propositions

`handler/proposal.go`, `store/proposal.go`.

- La modération est contrôlée **par le handler** (`canEditCatalog` : admins et contributeurs, pas le rôle `moderator`),
  et non par un groupe du routeur. Jamais sur ses propres propositions (403 `own_proposal`).
- Tout changement d'état est gardé en SQL (409 `proposal_state`).
- **Acceptation** (`AcceptCatalogProposal`) : import et état dans une transaction ; l'acteur est l'**auteur** de la
  proposition, l'origine `proposal`. Elle reçoit l'instantané où les conflits ont été cherchés, verrouille les entités
  et le compare : un écart rend `ErrProposalStale`, et le handler 409 `proposal_conflict` (Q-049).
- **Contenu** : items et relations seulement. `payloadRules` classe chaque champ de `model.CatalogExport` (gardé,
  écarté, refusé par 422 `proposal_meta_types`) ; un champ non classé est refusé (S-009). Le contrôle se fait à la
  création, à la modification et à l'acceptation, charge enregistrée comprise.
- **Portée** (S-031) : sous l'origine `proposal`, l'import refuse de changer le type d'un item, ou le type et les
  extrémités d'une relation. La simulation de la soumission prend cette origine, pour les mêmes règles qu'à
  l'acceptation.
- `GET /proposals/{id}` nomme dans `linked_items` les fiches que la charge relie sans les modifier.
- Un membre a `PROPOSAL_QUOTA` propositions en attente, plus une par proposition acceptée (50 au plus), et crée 20
  propositions par 24 h (409 `proposal_quota`).

## Paquets de domaine

`internal/domains` (`packages/*.json`), `store/domain.go`. Règles d'un paquet : règle 3 du [`CLAUDE.md`](../CLAUDE.md)
racine, et [`docs/domaines/commun.md`](../docs/domaines/commun.md) pour le vocabulaire.

- **Mise à jour** : `Merge3` compare référence, version locale et paquet. Les modifications locales sont gardées. Les
  copies de référence vivent dans `meta_type_origins`.
- **`requires`** : les paquets requis s'installent d'abord, dans la même transaction. Les relations de `common` vers les
  œuvres, et `released_as` de `video` vers `Series` de `tv`, se complètent à l'installation des autres paquets.
- **`removals`** : une propriété retirée l'est aussi des types modifiés localement, et ses valeurs sont effacées des
  instances (`store/domain_removal.go`), du contenu et de l'instantané des propositions non décidées (Q-048).
- **Après une installation**, `RefreshInstalledDomains` fusionne de nouveau les autres paquets et rend les rapports de
  ceux qui n'y arrivent plus : `not_refreshed` dans la réponse, code de sortie 1 en ligne de commande (Q-047).

## Connecteurs (sources externes)

`internal/external`, `handler/external.go`. Licences et constats par source :
[`docs/sources-externes.md`](../docs/sources-externes.md).

- **Droits** : recherche, éditions, aperçu et proposition sont ouverts à tout membre connecté ; seul l'import direct est
  réservé aux admins et contributeurs.
- **Client commun** (`external.Client`) : User-Agent, délai, taille maximale, cache de 15 min, espacement par hôte
  (`Throttle`). 404 → `ErrNotFound`, autre statut → `StatusError`. `GetRetry` réessaie une fois, au délai que demande la
  source (`Retry-After`).

| Source | Écart entre deux requêtes | Nouvel essai |
| --- | --- | --- |
| `wikidata` | 0,35 s, une requête à la fois (`OneAtATime`) | une fois après un 429 ou un 503, 5 s plus tard |
| `musicbrainz` | 1,1 s | une fois après un 429 ou un 503 |
| `tvmaze` | 0,7 s | une fois après un 429 ou un 503, 3 s plus tard |
| `bnf` (SRU UNIMARC) | 0,2 s | aucun |

- **Profils** (`connectors/`) : `bd-manga`, `novels`, `music`, `films`, `series`, `games`. Chacun implémente
  `external.Connector` et s'inscrit dans `Handler.Connectors`. Il ne lit le catalogue que par `connectors.Catalog`.
- **Seul endroit qui connaît son domaine** : un profil trouve ses types par identifiant du paquet, puis par nom
  technique, et signale ceux qui manquent (409 `connector_unavailable`).
- **Rapprochement** : par identifiant, puis par nom. Une personne se cherche aussi parmi les artistes, et inversement,
  par identifiant seul (`matchPeople`) ; une saison ou un épisode, par son numéro (`matchByNumber`). La source ne
  remplit que les champs vides.
- **Écriture** par `Store.ImportCatalog`, jamais directe.
- **Fichiers communs** : `editions.go` (recherche d'éditions à la BnF), `placement.go` (œuvre de chaque édition et
  univers, BD et romans), `collections.go` (collections d'éditeur : zone 410 seule, jamais 225), `links.go` (liens des
  fiches sources, fusionnés par URL). `series_seasons.go` range les épisodes d'une série.
- **Ce qu'on ne prend pas** : tags et genres de MusicBrainz, résumés et images de TVmaze.
- **Erreurs** : `InputError` → 400, entité inconnue → 404, source injoignable → 502 `external_unavailable`.
- **Tests sans réseau** : `connectorstest.NewSources(t)` et les réponses enregistrées de `connectors/testdata/`.

## Collections et lots

- **Un lot** est une ligne de `collection_items`, de `quantity` exemplaires. Un item peut former plusieurs lots. Toute
  écriture adresse le lot **dans** sa collection (`ownCollection`, `ownLot`), 404 pour tout autre que le propriétaire.
- **Scission et fusion** en transaction : `ErrInvalidQuantity` et `ErrNotMergeable` → 422. La fusion réunit les photos
  et emmène les prêts et les réservations du lot.
- **Types acceptés** : `collection_item_types` resserre `collection_type_item_types` (`Collection.AcceptedItemTypes`),
  contrôlé à l'ajout et à l'import seulement.
- **Tri et filtres** : la liste reprend la recherche du catalogue (`buildItemQuery`, `lotOrderBy`). Une collection
  spécialisée (`SpecializedType`) trie et filtre par attribut sans `item_type_id`. Le tri par défaut, vérifié par
  `checkCollectionSettings` (422 `invalid_sort`), s'applique aussi aux pages publiques et s'ignore s'il n'a plus de
  sens.
- **Comptes** : `item_count` = items distincts, `copy_count` = exemplaires. Les statistiques sont pondérées par la
  quantité.
- **Actions groupées** (`collection_batch.go`) : 1 à `model.MaxBatch` (500) identifiants distincts, tout ou rien. Chaque
  résultat est validé par le handler sous le verrou. Un lot prêté refuse le retrait et le départ vers un type non
  `x-lendable` (409 `lot_lent`). Un lot qui quitte une liste `x-reservable` laisse ses réservations et vaut réception de
  ses remises.

## Regroupement et complétude

`collection_groups.go` (handler et store).

- Un parent est la source d'une relation `x-completeness`. On regroupe par **type** de parent (`group_by`), jamais par
  nom.
- La liste des lots prend `parent=<id>`, ou `parent=none&group_by=<type>`.
- La recherche choisit les groupes montrés, jamais leur complétude.
- Groupes et statistiques comptent des **places** (`compositionPlaces`) : les enfants d'un même type au même rang
  complet en partagent une. Pendants front : `placeOf` et `missingPlaces` de `web/src/lib/batch.ts`.
- Un regroupement sans objet répond `group_by: null`, sans erreur.
- `/collections/{id}`, `/public/collections/{id}` et `/share` partagent ce code : une option ajoutée à l'une l'est aux
  trois.

## Prêts

`handler/loan.go`, `store/loan.go`.

- Seulement sur un lot d'une collection `x-lendable` (422 `not_lendable`), par son propriétaire. L'emprunteur ne modifie
  rien.
- L'emprunteur est un ami (422 `borrower_not_friend` sinon, compte inexistant compris : rien à deviner) ou un simple
  nom. `borrower_name` est toujours figé.
- Ce qui touche la quantité prêtée verrouille le lot et compare `lentCopies` (422 `loan_exceeds_lot` ou
  `invalid_quantity`).
- Les prêts en cours ne sont joints qu'à la liste du propriétaire (`withActiveLoans`), **jamais aux lectures
  publiques**. `forOwner` et `forBorrower` retirent ce que l'autre côté ne doit pas voir, comme la note du prêteur.

## Cadeaux réservés

`handler/gift.go`, `store/gift.go`.

- **Une réservation non remise n'est jamais lue pour le propriétaire de la liste** : ni liste, ni export, ni
  statistiques, ni copie hors ligne, ni compte rendu. `ownerGift` répond 404, comme pour une inconnue. Les remises
  seules lui sont jointes (`withGivenGifts`).
- **Un ami** qui lit une liste `x-reservable` voit les réservations (`readable.canReserve`), jamais par un lien de
  partage. La note de l'offrant n'est montrée qu'à lui.
- **Cycle** : réservée, remise (`HandOverReservation`), puis reçue (`ReceiveGift` : les exemplaires quittent le lot, au
  besoin vers une autre collection) ou refusée (`DeclineGift` : supprimée). Un lot supprimé vaut réception de ses
  remises (déclencheur `gift_lot_deleted`). Un cadeau reçu ne se supprime plus (409 `gift_state`).
- **Quantités** : la création verrouille le lot et compare `reservedCopies` (422 `reservation_exceeds_lot`). Une
  réception ne fait pas descendre le lot sous ses exemplaires prêtés.
- **Échéance** : d'aujourd'hui à `GiftMaxDays` (365), `GiftDefaultDays` (60) par défaut. Elle s'applique en SQL à chaque
  lecture (`reservationActive`), sans tâche de purge.

## Visibilité et partage

`internal/privacy`, `handler/sharing.go`.

- **Toute lecture faite pour un autre que le propriétaire passe par `privacy`, admins compris.** Une nouvelle lecture
  publique d'une collection passe par `loadReadable` (visibilité, compte actif, 404 sinon, champs cachés) et par
  `privacy.Strip*`.
- **Le lecteur** est un `privacy.Viewer`, avec ses amis : `h.viewer(r)`. `viewerOrStranger` ne sert qu'aux lectures qui
  ne font que nommer : si les amis ne se chargent pas, le lecteur devient un étranger, et rien n'est divulgué.
- **404, jamais 403**, pour ce que le lecteur ne doit pas voir : rien n'est révélé.
- **Champs cachés** : `hidden_fields` de la collection, sinon les `x-private` du type.
- **Liens de partage** : même principe que les invitations, seule l'empreinte est stockée.

## Amis

`handler/friend.go`, `store/friend.go`.

- Une ligne par paire (`friendships`). Une demande croisée vaut acceptation. Bloquer rompt l'amitié.
- **Demande par nom** : réservée aux profils visibles du demandeur, 404 sinon, comme pour un nom inconnu.
- **Lien d'ami** à usage unique pour les autres : empreinte seule, consommé en transaction.
- **La demande d'un bloqué reste muette** : ni montrée, ni notifiée, et lui n'en sait rien.
- En SQL, `friendOf(a, b)` et `reviewSigned(levels, viewer)` signent un avis `friends` pour les amis de son auteur.

## Blocage et recommandations

`handler/recommendation.go`, `store/recommendation.go`.

- **Un blocage vise un membre que le bloqueur sait nommer, et n'agit que sur ce qui nomme ce membre au bloqueur**
  (S-008). Masquer un contenu non nommé désignerait son auteur. Tout nouveau contenu et toute nouvelle notification
  suivent cette règle.
- **Bloquer** se fait par nom, ou depuis un contenu qui nomme son auteur (`blockTarget`) ; sinon 422 `author_not_named`,
  et le contenu se signale.
- **Pour le bloqué** : 403 `blocked` (`refuseBlocked`), seulement si le contenu nomme son auteur. Aussi pour modifier ou
  remettre une réservation sur la liste de qui l'a bloqué (S-011).
- **Pour le bloqueur** : `notBlockedBy` retire en SQL les avis signés et les articles nommés ; `shapeComments` laisse
  une trace `blocked`. Avant une notification qui nomme l'émetteur, `withoutBlockers`.
- **Recommandation** : à un membre dont le profil est visible (404 sinon). Refus et blocage répondent le même 403
  `recommendations_refused` : l'émetteur ne les distingue pas.

## Avis, commentaires, articles

- **Avis** (`review.go`) : toute note compte dans la moyenne, quelle que soit sa visibilité. Sous `review.MinRatings`
  (5) notes, la moyenne ne sort pas de l'API. L'auteur est retiré par `signedFor`, `user_id` n'est jamais sérialisé.
- **« Joué sur »** : l'édition citée par un avis (`context_item_id`, vérifiée par `IsReviewContext`) est retirée avec
  l'auteur.
- **Commentaires** (`comment.go`) : le fil suit la visibilité de l'avis (`threadVisibleTo`) ; une note seule n'en a pas.
  `shapeComments` retire le nom de l'auteur d'un avis anonyme qui répond dans son fil.
- **Articles** (`article.go`) : en attente pour un membre, y compris après une modification ; publiés directement pour
  un admin ou un modérateur. Le lien est vérifié, **jamais récupéré** par le serveur. Le fil n'existe qu'une fois
  publié.

## Modération

- **Signaler, réagir** : seulement un contenu montré au lecteur (`reportable`, `reviewShownTo`, 404 sinon), jamais le
  sien (403 `own_content`). Une réaction ne modère jamais.
- **Masquer, rétablir, classer** (`Store.Moderate`, `moderationTables` : avis, commentaires, articles, profils) : une
  transaction avec son entrée de `moderation_log`, en ajout seul, qui garde une copie du contenu. Un masquage exige un
  motif et un fondement (`terms` ou `illegal`).
- **Un signalement ne survit pas à sa cible** : des déclencheurs le ferment quand elle est supprimée ou devient une
  trace. Ainsi clos (`handled_by` vide), il ne compte pas contre le signaleur (Q-013).
- **Contestation** (`appeal.go`) : l'auteur lit les motifs, sans nom de modérateur, et conteste tant que le contenu est
  masqué (409 `appeal_exists`, `appeal_state`). La décision et le rétablissement tiennent en une transaction. Jamais par
  l'auteur, ni par le modérateur qui a masqué, sauf un admin (403 `own_decision`). Un rétablissement direct clôt la
  contestation.
- **Profil** (`store/profile_moderation.go`) : masquer **déplace** nom affiché, présentation et avatar dans
  `hidden_profiles`. Aucune lecture n'a donc de filtre à porter. Le titulaire seul voit la copie (`withHiddenProfile`)
  et l'édite. **Toute nouvelle colonne publique d'un profil suit cette mise à l'écart** : `hideProfileSQL`,
  `restoreProfileSQL` et `UpdateProfile`. Un profil se signale par son nom : l'identifiant d'un compte n'est jamais
  public.
- **Signalement d'un visiteur** (`notice.go`, table `notices`) : défi `pow` résolu (400 `challenge_failed`), dix par
  jour et par adresse, **sans plafond global**, qu'un robot atteindrait pour fermer le canal à tous (S-024). Nom et
  e-mail facultatifs pour `child_abuse` seulement. Un défi émis avant le démarrage du serveur est refusé : la liste des
  défis servis vit en mémoire.

## Notifications et rappels

- L'émetteur n'est jamais notifié. **Un échec d'envoi se journalise sans faire échouer la requête.**
- Chaque membre garde au plus `model.MaxNotifications` (500) notifications : les plus anciennes partent.
- **Rappels** (`RunReminders`, chaque heure) : prêts en retard, cadeaux dont le lot est parti, réservations bientôt
  échues (`GiftExpiryNoticeDays`, 7 jours avant). Tous passent par `remindEach` : un échec ne retient pas les suivants,
  chaque élément est marqué dès son rappel parti, un passage prend `reminderBatch` (200) lignes au plus (Q-018).

## Images

- **Envoi** : les deux quotas sont vérifiés avant de lire le formulaire (429 `upload_quota`, 413 `storage_quota`).
  JPEG, PNG, GIF, WebP ; 25 Mpx au plus (400 `image_too_large`, S-004). Le nom du fichier est l'empreinte du contenu.
- `RecordUpload` revérifie le plafond sous le verrou du compte. `uploadFiles` place les fichiers : un envoi refusé
  n'efface le sien que si aucun autre envoi ne l'a réutilisé (Q-030).
- **Vignettes** : `?w=240` seulement (`thumbWidths`), dans `UPLOAD_DIR/.thumbs/`. Deux décodages à la fois ; au-delà de
  5 s d'attente, l'original est servi (S-001).
- **Purge** : `purgeUploads` efface ce que `ReferencedUploads` ne cite pas, après 24 h de grâce. **Toute nouvelle
  colonne qui référence une image y figure** ; les images d'une proposition non décidée et d'un profil masqué y sont
  déjà.

## Limites

`handler/rate.go`, par compte et en mémoire ; 429 `rate_limited`. Les admins en sont exemptés, sauf pour le mot de
passe.

| Écriture | Limite |
| --- | --- |
| Vérification du mot de passe actuel | 10 par heure, admins compris |
| Avis · réactions · commentaires (discussion d'une proposition comprise) | 60 · 300 · 120 par heure |
| Lots d'une collection, un par un ou groupés (`limitedLots`) | 10 000 par heure ; un lot de 16 Kio au plus |
| Demandes aux sources externes (`askSources`) | 300 par heure, 2 à la fois |
| Import d'une collection | 30 par heure, 1 à la fois (429 `import_running`) |
| Articles | 10 par heure |
| Signalements · contestations | 20 · 20 par heure |
| Réservations · prêts à un membre | 60 · 120 par heure |
| Recommandations · demandes d'ami · liens d'ami | 20 · 20 · 20 par jour (10 liens valides à la fois) |

`accountGate` (`handler/gate.go`) borne ce qu'un compte fait **à la fois**, admins compris. **Toute écriture d'un lot
passe par `validContext` ou `checkContext`** (taille, puis schéma) et par `limitedLots`. Tous ces seuils, et le signe
qu'ils ne conviennent plus, sont dans [`docs/decisions.md`](../docs/decisions.md) § 12 : **y ajouter tout nouveau
seuil**.

Un texte que PostgreSQL refuse (trop long, caractère nul) répond 422 par `store.UnstorableText`, jamais 500 (Q-043).

Les lectures publiques sont limitées par adresse dans nginx (zone `public_reads`). **Une nouvelle route publique entre
dans la `location` de cette zone** (garde `TestNginxLimitsPublicReads`).

## Journaux, tâches de fond, arrêt

- `log/slog`, en JSON par défaut, avec le `request_id`. Jamais de jeton ni de secret dans une ligne.
- `GET /api/v1/healthz` interroge la base : 200 `{"status":"ok"}`, ou 503.
- **Arrêt** (`runServer`) : le serveur cesse d'accepter, attend les requêtes en vol (10 s au plus), puis les tâches de
  fond. **Une nouvelle tâche de fond s'ajoute à la liste passée à `runServer`** et surveille le contexte qu'elle reçoit
  (Q-016).

## Ajouter ou modifier un endpoint — checklist

1. `api/openapi.yaml` : chemin, schémas, codes d'erreur nommés par leur réponse.
2. `internal/model` : structures et tags JSON en snake_case.
3. `internal/store/store.go` : signature dans l'interface, puis l'implémentation pgx.
4. `internal/testutil` : le champ `XxxFn` **et** la méthode de `MockStore`, sinon les tests ne compilent plus.
5. Handler, et route dans le bon groupe de `Router()` ; une route publique, dans la zone nginx aussi.
6. Contenu tracé, limité ou notifié : `h.trace`, `h.limited`, `withoutBlockers`.
7. Test `internal/handler/<domaine>_test.go` (`NewTestServer` et `MockStore`) : succès, 401 / 403, 404, 409 ou 422, et
   un cas par lecteur si la réponse en dépend. Le garde G1 exige au moins un succès et un refus par route.
8. Test d'intégration du store pour toute requête SQL nouvelle.
9. Suite du contrat côté front : `web/src/api/types.ts`, `client.ts`, traduction des codes d'erreur.
10. `gofmt -l .`, `go vet ./...`, `golangci-lint run ./...`, `go test -race -shuffle=on ./...`, puis la couverture.

## Tests

Politique commune, planchers et liste des gardes : [`docs/tests.md`](../docs/tests.md). Ce qui est propre au serveur :

- **Unitaires** (`go test -race -shuffle=on ./...`) : sans PostgreSQL ni réseau. Les handlers passent par `MockStore`.
- **`MockStore`** : un champ `XxxFn` non renseigné fait renvoyer `store.ErrNotFound`. Les lectures annexes font
  exception et répondent « rien » : amis, blocages, conditions, notifications, traces, comptage des images. Ne définir
  que les fonctions utiles au cas.
- **Fixtures** : `SampleItemType()`, `SampleItem()`, `AdminUser()`, `RegularUser()` ; jetons `AdminToken`,
  `ModeratorToken`, `ContributorToken`, `UserToken`. Sans `SessionStateFn`, le compte est actif, avec le rôle de sa
  fixture.
- **Intégration** (`go test -tags integration -shuffle=on ./internal/store/`) : PostgreSQL requis (`pg-start`). Une base
  modèle `colec_test_seed` est copiée dans la base partagée `colec_test`. **Un test qui compte ce que contient le seed
  prend sa propre copie** (`seededStore`) ; une base migrée et vide, `freshStore`. Ces tests tournent sous le
  propriétaire, sauf `app_role_integration_test.go`.
- **Défaut de SQL** : il ne se voit pas sur `MockStore`, il lui faut un test d'intégration.
- **Confidentialité** : un cas par lecteur, admin compris, qui affirme ce qui est **absent** de la réponse.
- **Verrous** : un test d'intégration qui lance les deux écritures en même temps. Ni horloge réelle, ni attente fixe.
- **Couverture** : `coverage-floors.txt` fait foi. Un nouveau paquet de `internal/` doit atteindre 90 % ; `covercheck`
  échoue aussi quand un plancher est à relever.

```bash
go test -tags integration -shuffle=on -coverpkg=./... -coverprofile=cover.out ./...
go run ./internal/tools/covercheck cover.out
```

- `db/queries_test.sql` montre en SQL ce que le modèle permet de demander ; `TestDemonstrationQueries` l'exécute sur le
  seed.
