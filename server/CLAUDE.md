# Backend Go — conventions

Module : `github.com/shinsaber/colec` · Entrée : `main.go` · Config par variables
d'environnement (`config/config.go`) : `DATABASE_URL` et `JWT_SECRET` (≥ 32 caractères) sont
**obligatoires** (le serveur refuse de démarrer sinon ; il refuse aussi, dès que `TRUSTED_PROXY=true`, un secret écrit
dans le dépôt — shell de développement, README, pile de Playwright —, liste `config.PublicJWTSecrets` que le garde
`TestPublicSecretsListTheRepository` tient à jour, audit S-029) ; `PORT`, `ACCESS_TOKEN_TTL` (15m),
`REFRESH_TOKEN_TTL` (720h), `LOGIN_RATE_LIMIT` (10/min/IP, deux compteurs : identifiants / session ; à la connexion, autant par nom d'utilisateur en 15 min), `UPLOAD_DIR`, `MAX_UPLOAD_SIZE`, `UPLOAD_RATE_LIMIT` (60 fichiers/h/compte, admins exemptés), `UPLOAD_RATE_BYTES` (300 Mio/h/compte), `UPLOAD_STORAGE_QUOTA` (1 Gio par compte en tout, admins exemptés), `UPLOAD_PURGE_INTERVAL` (24h, `0` désactive la purge automatique), `MAX_IMPORT_SIZE` (20 Mio), `GRAPH_MAX_NODES` (500), `TRUSTED_PROXY` (false), `EXTERNAL_USER_AGENT` (User-Agent envoyé à Wikidata / BnF), `MEMBER_INVITES` (false : seuls les admins invitent), `CATALOG_LICENSE` (vide : licence du catalogue écrite dans son export, `CC0-1.0`, `CC-BY-4.0` ou `CC-BY-SA-4.0`), `LOG_DIR` (vide : sortie standard ; un fichier par jour sinon, production : `/var/log/colec`), `LOG_RETENTION_DAYS` (183), `PROPOSAL_QUOTA` (5), `LOG_FORMAT` (json), `LOG_LEVEL` (info) ont un défaut. `POSTGRES_APP_PASSWORD` n'est lue que
par `colec-server migrate`, qui ouvre au serveur le rôle `colec_app` (« Rôle de la base » ci-dessous).

## Couches (`internal/`)

| Paquet       | Rôle                                                                                                 |
| ------------ | ---------------------------------------------------------------------------------------------------- |
| `model`      | Structs JSON (entités, `*Create`, `*Update`, `Pagination`, `APIError`)                               |
| `store`      | Interface `Store` (`store.go`) + implémentation pgx (1 fichier/domaine)                              |
| `handler`    | Handlers HTTP, 1 fichier/domaine ; **toutes les routes** dans `handler.go` → `Router()`              |
| `middleware` | Six niveaux d'accès du `Router()` : public ; `OptionalAuthenticate` (routes `/public/…`, `/share` : anonyme ou jeton valide) ; `Authenticate` (JWT HS256, `exp` obligatoire ; relit le compte à chaque requête par `UseSessions`, branché par `handler.New` sur `Store.SessionState` : rôle, désactivation → 401 `account_disabled`, compte supprimé ou jeton émis avant `sessions_valid_after` → 401, conditions à accepter mises dans le contexte, `TermsPending` ; audits S-022 et S-026) ; `RequireRole(admin, contributor)` (écriture du catalogue, modération des propositions, import externe) ; `RequireRole(admin, moderator)` (modération des avis, I-1) ; `RequireAdmin` (méta-types, administration, suppression d'item). Plus `RateLimiter` (`/auth/*` et `/notices*`, deux compteurs ; clé `RateKey` : l'adresse IPv4, le /64 d'une IPv6, audit S-016 ; `Admit` compte une clé choisie par le handler, comme le nom d'utilisateur de `Login`), `TrustedProxyRealIP`, `RequestLogger` |
| `validator`  | `ValidateAttributes(schema, data)` + `FormatValidationError` (l'échec d'un `anyOf` y nomme ses alternatives)                                         |
| `testutil`   | `MockStore` (champs `XxxFn` ; sans `SessionStateFn`, le compte d'un jeton est actif, sans conditions à accepter, avec le rôle de sa fixture : `AdminID`, `ModeratorID`, `ContributorID`, tout autre compte membre), `NewTestServer`, `AdminToken`/`UserToken`, `AuthHeader` ; `RouteHits` : ce que chaque route a répondu aux serveurs de test, statut et code d'erreur (`Answer` ; gardes G1 et G2) |
| `guard`      | Support des tests de garde : listes d'exceptions `écart \| raison` qui ne font que diminuer (`Load`, `Diff`, `Check`), et listes de déclarations `chose \| raison` (`CheckDeclared` : cookies G15, carte des données personnelles G16) |
| `tools/covercheck` | Commande de la CI : compare un profil de couverture aux planchers de `coverage-floors.txt`, échoue sous un plancher et 2 points au-dessus (plancher à relever, audit Q-027) |
| `tools/notices` | Commande de la construction de l'image (Phase 8, lot 7) : notices des modules compilés dans le binaire (`go list -deps`) et de la bibliothèque standard, écrites dans `/usr/share/licenses/colec-server/` ; un module sans fichier de licence la fait échouer (garde `TestEveryModuleOfTheServerHasALicence`) |
| `pow`        | Anti-robot sans tiers (Phase 8, lot 4) : défi de preuve de travail signé par HMAC (`Issuer.New`), vérifié une seule fois avant son échéance (`Verify`), refusé s'il précède le démarrage du processus (la liste des défis servis vit en mémoire, audit S-024) ; `Hash(sel, n)`, pendant de `web/src/lib/pow.ts` |
| `label`      | `Render(schema, attrs, lang)` : libellé d'un item via `x-label` ; `PropertyKeys(schema)` : clés dans l'ordre d'affichage, **seule lecture de `x-order`** côté Go (garde `TestXOrderReadByLabelOnly`, utilisée par `privacy`, `csvexport`, `collstats`, `review`) — `LanguageName` : nom d'une langue (`x-widget: language`) ; pendant de `web/src/lib/schema.ts`, cas partagés avec Vitest dans `web/tests/fixtures/label-cases.json` |
| `itemquery`  | Recherche avancée de `GET /items` : filtres `attr.<clé>[.<op>]`, tri `attr.<clé>`, requête plein texte — validés contre le schéma du type (pendant de `web/src/lib/itemSearch.ts`) |
| `collstats`  | Statistiques d'une collection (P4-1) déduites du schéma du CollectionType : nombres, répartitions (enum, booléen), mois des dates, ajouts par mois ; la complétude (relations `x-completeness`) est calculée en SQL dans `store/stats.go` |
| `privacy`    | Visibilité et champs cachés (P4-2) : `Visibilities` (les niveaux : `Valid` et les messages qui les nomment en sont construits, audit C-016), `Viewer` (compte + amis, P7-2 ; `h.viewer(r)`), `CanView`, `Levels` / `LevelsOf`, `HiddenFields` (`x-private` ou `hidden_fields`), `StripAttributes`, `StripSchema`. **Toute lecture faite pour un autre que le propriétaire** (routes `/public/…`, `/share`, statistiques) passe par ce filtre, admins compris |
| `review`     | Règles d'un avis (I-0) : `CheckSchema` (critères = entiers de 0 à 10), `Rate` (moyenne des critères notés, un au moins), `MinRatings` (seuil d'affichage d'une moyenne), `MaxBody`, `Languages` (pendant de `web/src/i18n/langs.ts`) |
| `itemmerge`  | Règles de fusion de deux fiches (version 1.0, lot 7) : `Attributes` (valeurs gardées, champs vides complétés, désaccords dans l'ordre du schéma), `Gallery`, `Links` et `Union` (listes de valeurs libres), partagés avec la fusion de lots et les connecteurs |
| `identifier` | Champs `x-identifier` d'un schéma (texte ou liste de textes, premier niveau ou un niveau dans un objet) et leurs valeurs (`Values`) : doublons (`POST /items/duplicates`, P4-3b) |
| `csvexport`  | Mise à plat CSV des attributs (colonnes depuis le schéma, i18n-text → `clé.langue`, BOM, anti-injection de formules) |
| `dbmigrate`  | Migrations tern (`db/migrations`) + seeds de démonstration (`SEED_FILE` : liste séparée par des virgules ; défaut `seed.sql`, `seed_bd_manga.sql`, `seed_music.sql`, `seed_video.sql` puis `seed_games.sql`), précédés de l'installation des paquets de domaine : sous-commandes `colec-server migrate` / `seed` / `install-domain` (`cmd.go`) ; `EnableAppRole` (`approle.go`) donne au rôle `colec_app` le mot de passe `POSTGRES_APP_PASSWORD`, en empreinte SCRAM-SHA-256 calculée en Go (le mot de passe ne passe jamais en clair dans une requête) |
| `domains`    | Paquets de domaine embarqués (`packages/*.json`, types au format de l'import) et plan d'installation : `Merge3` (référence / local / paquet ; les modifications locales sont gardées, seuls les ajouts du paquet sont fusionnés). `requires` : paquets requis (ex. `books` → `common`, qui porte Universe, Saga, Person, Publisher et PublisherCollection ; ses relations vers les œuvres se complètent à l'installation des autres paquets), installés d'abord dans la même transaction (`Requirements`, rapport `required`). `removals` : propriétés retirées par une version (`removal.go`, valeurs effacées par `store/domain_removal.go`, compte dans `removed` du rapport). Le store écrit par l'import et garde les copies de référence (`meta_type_origins`, migration 007) |
| `external`   | Sources ouvertes : client HTTP commun (User-Agent, délai, taille max, cache 15 min, espacement par hôte `Throttle`, 404 → `ErrNotFound`, `StatusError`), `wikidata/` (recherche par classe, entités, `wbgetclaims` ; 0,2 s entre deux requêtes, 429 retenté une fois), `bnf/` (SRU UNIMARC, ARK + caractère de contrôle, ISBN), `musicbrainz/` (JSON `ws/2`, 1,1 s entre deux requêtes, 503 retenté une fois, jamais tags ni genres), `tvmaze/` (CC BY-SA, 0,55 s entre deux requêtes, 429 retenté une fois, ni résumés ni images), `NormalizeBarcode` (EAN / UPC) ; connecteurs `connectors/` (un profil par sorte : `bd-manga`, `novels`, `music`, `films`, `series`, `games` ; recherche d'éditions BnF des films, séries et jeux par le squelette commun `editions.go` (`editionSearch`) ; œuvre de chaque édition et univers des profils `bd-manga` et `novels` dans `placement.go` (`belongs` : titre pour une BD ; notice d'œuvre, auteur puis titre pour un roman ; choix `placements` / `universe` de la requête, version 1.0, lot 8d) ; collections d'éditeur dans `collections.go` (zone 410 seule, jamais 225 ; lot 8e) ; correspondance par identifiant, puis par nom ; une personne se cherche aussi parmi les artistes et inversement, par identifiant seul (`matchPeople`, le nœud prend alors le type trouvé) ; liens des fiches sources ajoutés à chaque item (`links.go` : Wikidata, Wikipédia fr / en, BnF, MusicBrainz, TVmaze, IMDb ; fusion par URL) ; types du domaine trouvés par identifiant du paquet puis nom technique, rapprochement du catalogue, champs vides seulement, sortie au format de `POST /import`) ; `connectors/connectorstest` = sources simulées (réponses enregistrées dans `testdata/`) + catalogue en mémoire |

## Erreurs et réponses

- Store : renvoyer `store.ErrNotFound` / `store.ErrConflict` ; le handler les traduit en 404 / 409.
- Handler : utiliser `respondJSON`, `respondError(w, status, code, message)` et
  `respondValidationError` (422) — pas de `w.Write` à la main. Seules exceptions : les pièces jointes d'export
  (`handler/export.go`, `attachment` + `csv.Writer` ou corps JSON en flux ; export du compte, `handler/account_export.go`,
  `accountStream`, JSON écrit au fil de la lecture) et `readImport`, qui lit le corps avec sa
  propre limite `MAX_IMPORT_SIZE` au lieu de `decodeJSON` (1 Mio). Tout code d'erreur émis par `respondError` est nommé
  par la réponse de même statut de l'opération dans `api/openapi.yaml` (entre accents graves dans sa description, ou
  par son exemple ; composants partagés pour les codes des propositions), listé dans l'`enum` du schéma `Error` et
  traduit dans `web/src/i18n/locales/*/errors.ts` : le garde G2 le vérifie sur chaque code qu'un test provoque
  (audits C-009 et C-010). Toute opération déclare 500, et 401 dès qu'elle est derrière un jeton, même facultatif.
- Toute écriture d'attributs dynamiques (item, relation, collection item) doit passer par
  `validator.ValidateAttributes` avec le schéma du méta-type correspondant.
- Tout `attributes_schema` écrit sur un méta-type passe par `checkAttributesSchema` (→ `validator.CheckSchema` :
  objet JSON, `"type": "object"` à la racine, compilable, sans `$ref` externe). Les schémas compilés sont
  mis en cache par hash de contenu.
- Paramètres de requête : `parsePagination` borne `per_page` à 100 ; `parseOptionalUUID(w, r, "param")`
  répond 400 sur un UUID invalide ; `GET /items/{id}/graph` limite `max_depth` (5, 10 pour admin),
  `relation_type_ids` (20) et le nombre de nœuds (`GRAPH_MAX_NODES`).
- `GET /items` : filtres et tri par attribut exigent `item_type_id` et passent par `itemquery` (clé présente dans le
  schéma, opérateur adapté au type, valeurs typées) ; le store n'injecte jamais une clé dans le SQL (`attributes -> $n::text`).
  Un texte par langue (`i18n-text`) se trie dans la langue du lecteur : `readerLang(r)` (`handler/lang.go`, en-tête
  `Accept-Language` envoyé par le front), posée dans `itemquery.Sort.Lang`, repli sur les autres langues.
  Plein texte : colonne générée `search_tsv` + `f_unaccent` (migration 003, extension `unaccent`).
- Import (`store/export.go`) : une transaction, un savepoint par entité (toutes les erreurs du fichier sont listées),
  upsert `ON CONFLICT (id) … WHERE IS DISTINCT FROM … RETURNING (xmax = 0)` → créé / mis à jour / inchangé ; rollback si
  erreur ou `dry_run`. Toute nouvelle table du catalogue doit être ajoutée à l'export **et** à l'import.
- Sources externes (`handler/external.go`, routes admin `/external/{connector}/*`, liste `GET /external/connectors`) :
  chaque connecteur implémente `external.Connector` (`ID`, `Domain`, recherche d'œuvres et d'éditions, aperçu, `Build`)
  et s'inscrit dans `Handler.Connectors` ; il trouve ses types par identifiant du paquet de domaine, puis par nom, et vérifie lui-même ses identifiants (`work`, `editions` : QID, ARK, MBID). Les
  connecteurs ne dépendent que de l'interface `connectors.Catalog` (sous-ensemble du store) ; erreurs → 400 `InputError`, 404 entité externe inconnue,
  409 `connector_unavailable` (types du domaine absents), 502 `external_unavailable` (source injoignable). L'import
  repasse par `Store.ImportCatalog` : jamais d'écriture directe. Tests sans réseau : `connectorstest.NewSources(t)`.
- Les listes renvoient `model.PaginatedResponse` (`data`, `total`, …). `data` est toujours un tableau, jamais `null` :
  `NewPaginatedResponse` remplace un slice `nil` (rien trouvé) par un slice vide ; une liste sans enveloppe le fait dans
  son handler (`ListTags`, `ListItemCollections`). Audit U-004 : le front lisait `null` et cassait.
- Lire un corps JSON avec `decodeJSON(w, r, &in)` + `respondDecodeError(w, err)` (limite 1 Mio → 413).
- Jeton d'un lien public (invitation, partage, lien d'ami, suivi d'un signalement) : lu par `tokenOf(r)` dans l'en-tête
  `X-Token` (`TokenHeader`), **jamais** dans le chemin ni en paramètre de requête, que le journal d'erreurs de nginx
  écrit en entier (Phase 8 lot 5 ; garde `TestNoSecretInPathNorLogs`, qui lit aussi la spec). Un jeton qu'on accepte ou
  qu'on consomme va dans le corps.
- Durcissement (Phase 8 lot 5, migration 038) : chaque membre garde au plus `model.MaxNotifications` notifications
  (`CreateNotifications` retire les plus anciennes) ; `moderation_log` est en ajout seul, par déclencheur et par les
  droits de `colec_app` (seules la mise à `NULL` d'un compte supprimé, faite par la clé étrangère avec les droits du
  propriétaire, et la purge de `RunRetention`, par la fonction `purge_moderation_log`, passent) : **une règle de purge
  qui touche le journal passe par cette fonction**, qui ne remonte pas en deçà de deux ans ; l'envoi d'une image vérifie ses deux quotas avant de
  lire le formulaire et compte un fichier nouveau dans `uploads` (`RecordUpload`, qui revérifie le plafond sous le verrou
  de la ligne du compte ; `UploadUsage`), que la purge des images oublie (`ForgetUploads`) ; les fichiers se placent par
  `uploadFiles` (`handler/upload_files.go`, verrou en mémoire sans appel à la base) : un envoi refusé n'efface son fichier
  que si aucun autre envoi ne l'a réutilisé depuis (audit Q-030). Lectures publiques bornées par adresse IP dans nginx (zone `public_reads`, garde
  `TestNginxLimitsPublicReads`) : **une nouvelle route publique** entre dans la `location` de cette zone.
- Rôle de la base (audit S-021, migration 041) : le serveur se connecte avec `colec_app`, ni superutilisateur ni
  propriétaire des tables, que `migrate` (le propriétaire, qui a `CREATEROLE`) ouvre avec `POSTGRES_APP_PASSWORD` ; les
  deux fichiers compose et la pile de Playwright (`web/e2e/stack.sh`) le font (garde
  `TestComposeConnectsTheServerWithItsRole`). Il lit et écrit les lignes de toute table (privilèges par défaut : une
  table nouvelle les reçoit), sans `CREATE` sur le schéma ni `TRUNCATE` ; `moderation_log` en `SELECT, INSERT`,
  `schema_version` en `SELECT`. **Rien de ce que fait le serveur ne demande d'être propriétaire** : une opération qui
  le demande passe par une fonction `SECURITY DEFINER` au `search_path` fixé et bornée en SQL (`purge_moderation_log`)
  ; une table qui doit rester en ajout seul retire ses droits dans sa migration et entre dans `TestAppRoleGrants`
  (`store/app_role_integration_test.go`, qui prend le rôle par l'option `-crole=colec_app` et vérifie aussi ce qui est
  refusé). Les autres tests d'intégration tournent sous le propriétaire.
- Logs : `log/slog` (JSON par défaut, `LOG_FORMAT=text` en dev) ; `respondInternal(w, r, err, msg)` et
  `handleStoreError(w, r, err)` loguent la cause des 500 avec le `request_id` — ne jamais renvoyer `err` au client.
- `GET /api/v1/healthz` (public) ping la base : 200 `{"status":"ok"}` ou 503.
- Arrêt (`main.go`, `runServer`) : sur SIGINT / SIGTERM le serveur cesse d'accepter, attend les requêtes en vol
  (10 s au plus) puis les tâches de fond, et seulement alors le processus sort (audit Q-016). Toute nouvelle tâche de
  fond s'ajoute à la liste passée à `runServer` et surveille le contexte qu'elle reçoit.
- Erreurs comparées par `errors.Is` / `errors.As`, jamais par `==` ni par assertion de type : le linter
  `errorlint` le vérifie (audit Q-023).
- Textes légaux (`handler/legal.go`, `store/legal.go`, Phase 8, migrations 031 et 032 ; sortes `legal_notice`, `terms`,
  `privacy`, `sources`) : une version par publication
  (`PublishLegalDocument`, numéro calculé dans l'`INSERT`, deux publications simultanées → 409 `conflict`), lecture
  publique sans jeton ; les conditions qui `requires_acceptance` posent `pending_terms_version` sur `/auth/me` et les
  réponses de connexion (`withPendingTerms`, défaut du `MockStore` : rien à accepter) ; l'inscription vérifie
  `terms_version` contre `TermsStatus` (`acceptedTerms` : 400 `terms_required`, 409 `terms_outdated`) et l'enregistre
  avec sa date. Tant qu'une telle version n'est pas acceptée, `requireAcceptedTerms` (groupe des routes connectées)
  refuse toute écriture, admins compris : 403 `terms_pending`, sauf `POST /me/terms` et `DELETE /me` (`termsExempt`) ;
  les lectures restent permises (audit S-026, décision du mainteneur du 2026-12-22). **Toute écriture connectée nomme
  `terms_pending` dans son 403** (réponse `TermsPending`, ou phrase ajoutée à son 403 ; garde
  `TestSpecDeclaresTermsPending`).
- Conservation (`handler/retention.go`, `store/retention.go`, Phase 8 lots 3 et 7, migrations 034, 039 et 042 ; décret
  n° 2021-1362) : `h.trace(r, userID, op, action, ref)` après le succès de toute création, modification ou suppression
  d'un contenu (compte, profil, avis, commentaire, article, proposition, image ; item et relation par un contributeur
  ou un admin) — **un nouveau contenu public, ou une nouvelle écriture d'un contenu tracé, ajoute son appel**, avec sa
  nature (`model.TraceCreate`, `TraceUpdate`, `TraceDelete`) ; de même tout changement d'un identifiant du compte
  (audit C-026, migration 042 : `TraceEmail`, `TracePassword`, `TracePasswordReset` par un lien), l'adresse remplacée
  gardée dans la trace (`h.recordTrace`, `Trace.PreviousEmail`, décision du mainteneur du 2026-12-22) ; un import qui écrit le catalogue passe par `traceImport`
  (origine : `catalog`, `external:<connecteur>`, `proposal:<id>`). `RecordTrace` lit le nom du compte dans `users`, ou
  dans `closed_accounts` quand il vient de se supprimer. `RunRetention` (quotidien) : `retentionRules` (une règle par
  sorte de ligne ; une règle en échec ne retient pas les suivantes, `purgeRules`, audit Q-029 ; durées `model.Retain*` : un an légal = 366 jours ; nom et e-mail d'un compte fermé cinq ans, empreinte de
  son mot de passe un an, nom réservé 365 jours) puis les journaux de `LOG_DIR` (`logfile.Purge`). Le journal va dans `LOG_DIR` par
  `internal/logfile.Daily` quand il est posé (`main.go`). La trace s'écrit sous un contexte détaché de la requête
  (`context.WithoutCancel`, borné à `traceTimeout`) : un client qui coupe la connexion ne l'efface pas (audit Q-026).
- Droits sur ses données (`handler/account_data.go`, `store/account_data.go`, Phase 8 lot 2, migration 033) : export
  écrit à mesure qu'il se lit (`store.AccountWriter`, `handler/account_export.go` ; délai d'écriture de 3 min, connexion
  coupée sur une erreur en cours d'envoi ; audit Q-028) (`accountSections`, une requête par table,
  `to_jsonb(t) - COALESCE(secrets, '{}')` — **jamais `- NULL`**, qui vide la ligne —, historique sans ses instantanés
  `before` / `after`, nommées comme leur table : le test
  `TestAccountExportCoversPersonalData` les compare à la carte ; les colonnes qui nomment un modérateur ou un décideur
  sont des secrets, et la carte le dit « ni à l'auteur du contenu », audit S-017), `ChangeEmail`, `DeleteAccount`
  (identifiants dans `closed_accounts`, nom réservé dans `reserved_usernames`, contributions anonymisées ou effacées,
  puis `DELETE FROM users` et les règles du schéma). Le mot de passe actuel, demandé par `ChangeEmail`, `DeleteAccount`
  et `ChangePassword`, passe par `checkOwnPassword` : 10 vérifications par heure et par compte, admins compris
  (`ratePasswordChecks`, 429 `rate_limited`, audit S-025). Une
  suppression s'écrit au journal (`account deleted` : compte, choix d'effacer, par un admin ou non), pour être refaite après
  une restauration (`docs/exploitation.md` § 4). Le
  compte « membre supprimé » (`users.ghost`, `ensureGhost`) ne se liste, ne se connecte, ne reçoit ni notification ni
  lien de réinitialisation, ne se modifie ni ne se supprime : **toute nouvelle requête qui liste ou adresse un compte
  ajoute `NOT ghost`**.
- Données personnelles (Phase 8, garde G16, `TestPersonalDataIsMapped`, intégration) : toute clé étrangère vers `users`
  (avec sa règle `ON DELETE`) et toute colonne de `users` figurent dans `store/testdata/personal_data.txt`, avec leur
  sort à la suppression du compte et leur présence dans l'export. Une table qui nomme un membre, ou une règle changée,
  fait échouer le garde tant que sa ligne n'est pas écrite. Un cookie posé par le serveur est un `http.Cookie` au nom
  littéral, déclaré dans `handler/testdata/cookies.txt` (G15 : une déclaration, le refresh token du lot 5b) ; la CSP de nginx ne nomme aucune
  origine tierce (G14, `TestCSPNamesNoThirdParty`).
- Schéma : toute clé étrangère a un index dont elle est la première colonne, sauf exception justifiée dans
  `store/testdata/unindexed_foreign_keys.txt` (`TestForeignKeysAreIndexed`, intégration ; audit Q-019). Une table
  ajoutée sans index sur ses clés fait échouer le garde.
- Images : `/api/v1/uploads/<nom>?w=240` sert une vignette JPEG (liste blanche `thumbWidths`), générée une fois dans
  `UPLOAD_DIR/.thumbs/` et supprimée avec l'original par la purge (`handler/thumbnail.go`). Garde-fous (audit S-001, S-004) :
  `maxImagePixels` (25 Mpx, refusé à l'envoi `image_too_large` et jamais décodé en vignette), `thumbGate` (au plus
  `maxConcurrentThumbnails` décodages en vol, sinon l'original est servi), `uploadQuota` (fichiers et octets par heure et
  par compte, admins exemptés, 429 `upload_quota`), purge automatique `RunUploadPurge` (`UPLOAD_PURGE_INTERVAL`) en plus
  du bouton admin ; `purgeUploads` est la logique commune.
- Auth : access token JWT court (`Auth.GenerateToken`) + refresh token opaque dont seul le hash
  SHA-256 est stocké (`store/refresh_token.go`, rotation à chaque `/auth/refresh`). Depuis le lot 5b de la Phase 8, le
  refresh token ne voyage que dans le cookie `__Secure-colec_refresh` (`handler/session_cookie.go` : `HttpOnly`,
  `Secure`, `SameSite=Strict`, `Path=/api/v1/auth`, déclaré au garde G15), posé par `issueTokens` (connexion,
  inscription, nouveau mot de passe, refresh), relu par `sessionToken` avec l'en-tête `X-Colec-Client` exigé
  (`/auth/refresh`, `/auth/logout`), effacé par la déconnexion et par un refresh refusé ; aucune réponse ne le
  contient. Les routes qui ouvrent une session (`/auth/login`, `/auth/register`, `/auth/reset-password`) exigent le même
  en-tête par `requireClient` (403 `forbidden` sinon) : un formulaire d'un autre site ne peut pas poser le cookie d'un
  compte qu'il choisit (CSRF de connexion, audit S-015).
- Comptes (`handler/account.go`, `store/account.go`, P4-0) : invitations et liens de réinitialisation suivent le même
  principe (jeton aléatoire `newToken` montré une fois, seul son hash stocké, lien construit par le front). Inscription
  en une transaction (invitation verrouillée `FOR UPDATE`). Désactiver un compte, changer ou réinitialiser son mot de
  passe révoque ses refresh tokens, et ses jetons d'accès dès la requête suivante : la désactivation est relue par
  `Authenticate`, un nouveau mot de passe pose `sessions_valid_after` (`sessionCut`, horloge du serveur coupée à la
  seconde comme `iat` ; migration 043, audit S-022) ; `Login` / `Refresh` refusent un compte désactivé (401
  `account_disabled`).
  Désactiver exige un motif (`disabled_reason`, 422 sinon ; Phase 8 lot 4b), que `Login` donne dans `details.reason`
  une fois le mot de passe vérifié, jamais avant.
  `UpdateUser` verrouille les admins et refuse de retirer le dernier actif (`store.ErrLastAdmin` → 409 `last_admin`).
  Noms réservés (audit S-023, migration 040, décision du mainteneur du 2026-12-22) : le nom d'un compte supprimé reste
  dans `reserved_usernames` un an (`model.RetainReservedName`), pour tous, ancien titulaire compris ;
  `RegisterWithInvitation` et `CreateUser` le vérifient après leur `INSERT` (`refuseReservedName`, 409
  `account_exists`), ce qui ferme la course avec une suppression simultanée ; un admin le libère
  (`DELETE /reserved-usernames/{username}`, écrit au journal).
  Toute colonne qui référence un envoi (comme `users.avatar`) doit figurer dans `ReferencedUploads` (purge des images).
- Historique du catalogue (P4-3a, migration 010) : des déclencheurs PostgreSQL écrivent `item_history` /
  `relation_history` à chaque écriture d'un item ou d'une relation. Toute transaction qui écrit dans le catalogue
  s'ouvre par `s.begin(ctx)` (pas `s.pool.Begin`) pour transmettre l'acteur du contexte (`store.WithActor`, posé
  par le middleware `withActor` ; `store.WithOrigin(ctx, store.OriginImport…)` pour préciser l'origine). Rôles :
  `RequireRole(model.RoleAdmin, model.RoleContributor)` pour l'écriture du catalogue, `RequireAdmin` pour la
  suppression d'item, les méta-types et l'administration. Auteurs d'historique résolus par `authors`
  (`handler/history.go`) selon la visibilité **actuelle** du profil ; les admins voient toujours l'auteur.
- Propositions (`handler/proposal.go`, `store/proposal.go`, P4-3b) : tout changement d'état est gardé en SQL
  (`WHERE status = ANY`, `ErrConflict` → 409 `proposal_state`) ; modération réservée à `model.CanEditCatalog` (`canEditCatalog(r)`, 403 « catalog editors only » : admins et contributeurs, pas le rôle `moderator`), jamais sur
  ses propres propositions (403 `own_proposal`). Acceptation par `AcceptCatalogProposal` : import et état dans une
  transaction (`importCatalog(…, before)`), acteur = **auteur** de la proposition, origine `proposal`. Les images d'une
  proposition non décidée sont gardées par la purge (`ReferencedUploads`). Une proposition ne porte que des items et des
  relations : `checkPayload` suit `payloadRules`, qui classe chaque champ de `model.CatalogExport` (gardé, écarté,
  refusé : 422 `proposal_meta_types`) ; un champ non classé est refusé, et `TestPayloadRulesCoverCatalogExport` exige
  le classement de tout champ ajouté à l'export (audit S-009). Contrôle à la création, à la modification et à
  l'acceptation, charge enregistrée comprise.
- Notifications (`handler/notification.go`, `store/notification.go`, P4-3c) : `notifyProposal` / `notifyComment`
  après une décision ou un message ; l'émetteur n'est jamais notifié, un échec est journalisé sans faire échouer la
  requête.
- Avis (`handler/review.go`, `store/review.go`, I-0) : toute note compte dans la moyenne, quelle que soit sa visibilité ; ce que
  voit le lecteur se décide au serveur (`reviewListed` en SQL, auteur retiré par `signedFor` via `privacy.CanView`, `user_id`
  jamais sérialisé), admins compris. Une moyenne sous `review.MinRatings` notes ne sort pas de l'API. La liste d'un profil ne
  montre que les avis signés pour le lecteur. L'édition utilisée (`context_item_id`, cible de l'item par une relation de
  `review_type_context_relations`, vérifiée par `IsReviewContext`) est retirée avec l'auteur ; à l'import, ces relations
  s'écrivent après les types de relation (`reviewTypeContexts`).
- Modération (`handler/moderation.go`, `store/moderation.go`, I-1) : on ne signale ou ne réagit qu'à un avis montré au lecteur
  (`reviewShownTo` : ni le sien, ni une note seule, ni un avis masqué ; 404 sinon), jamais à son propre contenu (403
  `own_content`). `ModerateReview` masque / rétablit / classe dans une transaction avec son entrée de `moderation_log`
  (ajout seul, copie du contenu) ; un avis masqué sort des listes, des moyennes et du profil public, son auteur le voit
  avec le motif. Un signalement ne survit pas à sa cible : des déclencheurs (migration 029) le ferment quand l'avis,
  l'article ou le commentaire est supprimé (cascade d'un item comprise) ou devient une trace ; clos ainsi
  (`dismissed`, `handled_by` vide), il ne compte pas chez le signaleur (`ModerationRecap`, audit Q-013). Les réactions ne modèrent jamais. Écritures sociales limitées par heure et par compte (`handler/rate.go` :
  avis 60, signalements 20, réactions 300, commentaires 120, articles 10, réservations 60, prêts à un membre 120 ;
  recommandations, demandes d'ami et liens d'ami 20 par jour ; admins exemptés ; 429 `rate_limited`).
- Signalements de visiteurs (`handler/notice.go`, `store/notice.go`, Phase 8 lot 4a, migration 035 ; DSA art. 16) :
  table `notices`, à part de `reports` (notifiant hors compte, cible = adresse). Routes publiques derrière le limiteur
  des routes d'authentification ; `POST /notices` exige un défi `pow` résolu (`GET /notices/challenge`, clé dérivée de
  `JWT_SECRET`, 400 `challenge_failed`) ; nom et e-mail facultatifs pour `child_abuse` seulement. Une adresse (IPv4, ou /64 d'une IPv6) envoie au plus `noticeDailyLimit` (10) signalements reçus par jour (`noticesDaily`, compté une fois le formulaire et le défi acceptés), sans plafond global, qu'un robot atteindrait pour fermer le canal à tous ; un défi émis avant le démarrage du serveur est refusé (audit S-024, décision du mainteneur du 2026-12-22). Lien de suivi : jeton
  `newToken` montré une fois, hash seul gardé, lu dans l'en-tête `X-Token` par `GET /notices/status` (jamais dans le chemin ni la requête). Décision
  par la modération (`DecideNotice`, état gardé en SQL, 409 `notice_state`), motifs obligatoires ; `open_notices` dans
  `GET /moderation/count`. Le motif `illegal` des membres passe en tête de la file (`ListModerationQueue`).
- Exposé des motifs et contestations (`handler/appeal.go`, `store/appeal.go`, Phase 8 lot 4b, migration 036 ; DSA
  art. 17 et 20) : un masquage exige un fondement (`model.ModerationGrounds` : `terms`, `illegal`), écrit au journal
  et dans la notification avec le contenu visé (`target_kind`, `target_id`). L'auteur lit le dernier masquage de son
  contenu (`ModerationDecisionOf`, sans le nom du modérateur ni du décideur) et le conteste tant qu'il est masqué (une
  contestation ouverte par contenu, 409 `appeal_exists` / `appeal_state`). `DecideAppeal` rétablit dans la même
  transaction que la décision (`moderationStep.apply`, partagé avec `Moderate`), `ErrNotHidden` → 409
  `moderation_state` ; jamais par l'auteur (403 `own_content`) ni par le modérateur qui a masqué, sauf un admin (403
  `own_decision`). Un rétablissement direct clôt la contestation ouverte. `open_appeals` dans `GET /moderation/count`.
- Profils signalés (`store/profile_moderation.go`, `hideProfileSQL` / `restoreProfileSQL` de `store/moderation.go`,
  Phase 8 lot 4c, migration 037 ; décision du mainteneur : mise à l'écart réversible) : un profil se signale par son
  nom (`ReportCreate.Username`, l'identifiant d'un compte n'est jamais public), seulement s'il montre au lecteur plus
  que son nom. Masquer **déplace** nom affiché, présentation et avatar dans `hidden_profiles` (vidés dans `users` : aucune
  lecture du store n'a de filtre à porter) ; `UpdateProfile` écrit dans la copie tant qu'elle existe ;
  `withHiddenProfile` la montre au seul titulaire (`/auth/me`, `PUT /me/profile`, réponses de connexion,
  `profile_hidden`) ; rétablir la remet en place. **Toute nouvelle colonne publique d'un profil suit la mise à l'écart**
  (les deux requêtes et `UpdateProfile`) ; l'avatar mis à l'écart reste dans `ReferencedUploads`.
- Articles (`handler/article.go`, `store/article.go`, I-3) : `pending` pour un membre (et après modification),
  `published` directement pour un admin ou un modérateur ; validation par `ReviewArticle` (jamais son propre article) ;
  lien `http(s)` vérifié, jamais récupéré ; motif d'un refus : 500 caractères au plus. Le fil d'un article n'existe
  qu'une fois publié (`articleShownTo`).
- Commentaires (`handler/comment.go`, `store/comment.go`, I-2) : le fil d'un avis suit sa visibilité (`threadVisibleTo` : pas de
  fil pour une note seule) ; `shapeComments` retire le nom de l'auteur d'un avis anonyme qui répond. Modération commune aux
  avis et commentaires (`Store.Moderate`, `moderationTables`).
- Recommandations et blocages (`handler/recommendation.go`, `store/recommendation.go`, I-4) : destinataire de l'annuaire
  (`privacy.CanView`, sinon 404) ; refus et blocage répondent le même 403 `recommendations_refused` ; quota par jour
  (`limitedIn`, fenêtre de `hourlyLimit`). **Un blocage vise un membre que le bloqueur sait nommer et n'agit que sur
  ce qui nomme ce membre au bloqueur** (audit S-008) : `POST /me/blocks` par nom, ou depuis un contenu qui nomme son
  auteur (`blockTarget` : avis signé, commentaire ou article d'un profil visible, recommandation ou demande d'ami
  reçues) ; depuis un contenu qui ne le nomme pas, 422 `author_not_named` (il se signale). Un bloqué est refusé (403
  `blocked`, `refuseBlocked`) seulement quand le contenu nomme son auteur au lecteur (`thread.AuthorNamed`) ; il l'est
  aussi pour modifier ou remettre une réservation sur la liste de qui l'a bloqué (S-011). Listes du bloqueur :
  `notBlockedBy` en SQL, pour les avis signés et pour les articles dont l'auteur est nommé (`profileNamed`) ; traces
  `blocked` dans `shapeComments`, jamais sur un commentaire qui ne nomme pas son auteur (auteur d'un avis anonyme,
  « Un membre ») ; `withoutBlockers` avant une notification qui nomme l'émetteur (fil de commentaires nommé, rappel
  de prêt à l'emprunteur), pas avant une notification « Un membre ». Tout nouveau contenu ou nouvelle notification
  suit cette règle : masquer un contenu non nommé désignerait son auteur.
- Lots (P7-1, migration 020) : une ligne de `collection_items` est un lot de `quantity` exemplaires ; un item peut former
  plusieurs lots d'une collection. Toute route d'écriture adresse le lot par son identifiant **dans** sa collection
  (`/collections/{collectionId}/lots/{lotId}`, `ownCollection(w, r, "collectionId")`) ; `POST …/items` crée toujours un lot.
  Scission et fusion en transaction (`FOR UPDATE`, lots verrouillés dans l'ordre des id), `ErrInvalidQuantity` / `ErrNotMergeable`
  → 422 ; la fusion réunit les photos des galeries (`galleryKeys`, `mergeGalleries`). Liste d'une collection : la recherche du
  catalogue (`buildItemQuery`, `parseItemSearch` avec ses propres champs de tri, `lotOrderBy`) + `multiple`. Types acceptés
  (P7-1b, migration 021) : `collection_item_types` resserre `collection_type_item_types` (`Collection.AcceptedItemTypes`,
  contrôle à l'ajout et à l'import) ; une collection spécialisée (`SpecializedType`) trie et filtre par attribut sans
  `item_type_id` ; `default_sort` vérifié par `checkCollectionSettings` (422 `invalid_sort`), appliqué sans `sort` par
  `applyDefaultSort`, pages publiques comprises, ignoré s'il ne s'applique plus. Statistiques pondérées par la quantité (`collstats.Entry.Quantity`) ; `item_count` = items distincts, `copy_count` =
  exemplaires.
- Actions groupées (`handler/collection_batch.go`, `store/collection_batch.go`, version 1.0 lot 5) : 1 à `model.MaxBatch` (500)
  identifiants distincts, **tout ou rien** en une transaction. `AddCollectionItems` crée un lot par item, dans l'ordre reçu ;
  `UpdateCollectionLots` fusionne les seules propriétés données, chaque résultat validé par le handler (`check`) sous le
  verrou ; `MoveCollectionLots` garde les attributs vers le même type et les remplace vers un autre ; `RemoveCollectionLots`.
  `lockLots` verrouille dans l'ordre des id, et répond 404 si un lot manque à la collection. Un lot prêté refuse le retrait et le
  départ vers un type non `x-lendable` (`ErrLotLent` → 409 `lot_lent`) ; un lot qui quitte une liste `x-reservable` laisse
  ses réservations (offrant prévenu) et vaut réception de ses remises. `POST /items/collections` : lots du lecteur pour
  une liste d'items.
- Regroupement par parent (`handler/collection_groups.go`, `store/collection_groups.go`, version 1.0 lot 6, migration 044) :
  un parent est la source d'une relation `x-completeness`, le regroupement est le **type** des parents (`group_by`, réglage de
  la collection ou paramètre, `none` pour la liste simple), jamais un nom. `…/groups` liste les groupes (`respondGroups`,
  rangés par libellé dans la langue du lecteur), la liste des lots prend `parent=<id>` ou `parent=none&group_by=<type>`
  (`store.LotGroup`, jointe par `lotQuery` : rang `x-sort` du lien, sauf `sort` donné). La recherche choisit les groupes, pas
  leur complétude. Un groupe et les statistiques comptent des **places** (`compositionPlaces`, lot 8b) : les enfants d'un même
  type au même rang complet en partagent une ; pendant front : `placeOf` et `missingPlaces` de `lib/batch.ts`. Un regroupement sans objet répond `group_by: null`. Les trois lectures (`/collections/{id}`,
  `/public/collections/{id}`, `/share`) partagent ce code : une option ajoutée à l'une l'est aux trois.
- Fusion de doublons (`handler/item_merge.go`, `store/item_merge.go`, version 1.0 lot 7, migration 045) : `MergeItems` déplace vers
  l'item gardé tout ce qui référence l'autre, en une transaction (les deux items verrouillés dans l'ordre des id ; `dry_run`
  l'annule). **Toute nouvelle colonne qui référence `items` y est traitée** et entre dans `MergedReferences` (garde
  `TestMergeCoversItemReferences`, intégration). L'historique garde l'acteur (origine `merge`) ; `item_merges` garde l'ancienne
  adresse : `GET /items/{id}` y répond 404 `item_merged` (`details.merged_into`), et les imports passent par `mergedItems` pour ne
  pas recréer le doublon. Le compte rendu ne dit rien des cadeaux réservés. Suivre une fusion ne change pas la date de
  modification d'un avis, d'un article ou d'un lot (déclencheurs `WHEN` : `item_id` inchangé).
- Amis (`handler/friend.go`, `store/friend.go`, P7-2, migrations 022–023) : une ligne par paire (`friendships_pair`), demande par
  nom réservée aux profils visibles du demandeur (sinon 404, comme un nom inconnu : rien à deviner), liens d'ami à usage
  unique pour les autres (`friend_links`, hash seul, `UseFriendLink` en transaction ; jeton dans l'en-tête `X-Token` de
  `GET /friend-links` ou dans le corps de `POST /friend-links/accept`, **jamais dans un chemin**, que les journaux
  gardent : garde `TestNoSecretInPathNorLogs`, audit S-010), demande croisée = acceptation, `BlockUser` rompt l'amitié ; la demande
  d'un bloqué reste muette (cachée par `notBlockedBy`, jamais notifiée) ; une demande reçue se bloque depuis elle-même
  (`content_kind: friend_request`, `GetFriendRequest`), le demandeur s'y étant nommé même avec un profil privé. Niveau `friends` : toute décision de visibilité
  prend un `privacy.Viewer` chargé par `h.viewer(r)` (`viewerOrStranger` pour les lectures qui ne font que nommer) ;
  en SQL, `friendOf(a, b)` et `reviewSigned(levels, viewer)` signent un avis `friends` pour les amis de son auteur.
- Rang des relations (`x-sort`, audit C-008) : `model.SortKeys` / `CheckSortKeys` (une à trois propriétés numériques du
  schéma, contrôlées à l'écriture d'un type, à l'import et à l'installation d'un paquet, 422 sinon) ; le tri SQL de
  `store/relation.go` (`sortKeysOrder`) lit les clés dans le schéma de chaque ligne, sans interpolation.
- Prêts (`handler/loan.go`, `store/loan.go`, P7-3, migration 024) : seulement sur un lot d'une collection `x-lendable`
  (`model.IsLendable`, 422 `not_lendable`), par son propriétaire (`ownLot`, `ownLoan` : 404 pour tout autre, emprunteur
  compris). Emprunteur ami (`viewer.FriendOf`, sinon 422 `borrower_not_friend`) ou simple nom ; `borrower_name` toujours
  figé. Tout ce qui touche la quantité prêtée verrouille le lot (`FOR UPDATE`) et compare `lentCopies` (création,
  modification, quantité du lot, scission ; `ErrInvalidQuantity` → 422 `loan_exceeds_lot` ou `invalid_quantity`) ; la
  fusion déplace les prêts ; l'import d'une collection suit la même règle (ligne refusée sous les exemplaires prêtés,
  lot prêté absent du fichier refusé au lieu d'être supprimé avec ses prêts, audit S-013). Les prêts en cours ne sont joints qu'à la liste du propriétaire (`withActiveLoans`), jamais
  aux lectures publiques ; `forOwner` / `forBorrower` retirent le prêteur ou la note. Les prêts à un membre sont limités (120 par heure, chacun le notifie). `RunReminders` (toutes les heures,
  `main.go`) notifie `loan_overdue` une fois par échéance (`reminded_at`). Les trois rappels (prêts en retard,
  cadeaux dont le lot est parti, cadeaux bientôt échus) passent par `remindEach` : un envoi en échec est journalisé
  sans retenir les suivants, chaque élément est marqué dès son rappel parti, un passage prend au plus
  `reminderBatch` lignes (audit Q-018). Les prêts d'un lot sont paginés (`ListLotLoans`, audit Q-020).
- Cadeaux réservés (`handler/gift.go`, `store/gift.go`, P7-4, migrations 025–027) : une réservation **non remise n'est
  jamais lue pour le propriétaire de la liste** — ni ses listes, exports, statistiques ou copie hors ligne ; seules les
  remises (`given`, P7-4b) lui sont jointes (`withGivenGifts` → `GivenGifts`), et `ownerGift` répond 404 à toute autre.
  Remise (`HandOverReservation`, notifie `gift_given`), confirmation (`ReceiveGift` : le lot perd les exemplaires, nouveau
  lot dans une autre collection qui accepte l'item, attributs validés ; `received`, `lot_id` NULL) ou refus
  (`DeclineGift` : supprimée) ; un lot supprimé vaut réception de ses remises (déclencheur `gift_lot_deleted`). Le
  destinataire lit ses remises et cadeaux reçus par `ListReceivedGifts` (`/me/received-gifts`, P7-4c) ; un cadeau reçu ne
  se supprime plus (409 `gift_state`). La confirmation ne fait pas descendre le lot sous ses exemplaires prêtés
  (`ErrInvalidQuantity` → 422 `loan_exceeds_lot`). Un ami lisant une liste `x-reservable` (`readable.canReserve`, jamais par lien de
  partage) reçoit les réservations des lots (`withReservations`, `shapeReservation` : note de l'offrant à lui seul).
  L'état d'une réservation est gardé par l'instruction qui l'écrit, pas par une lecture antérieure
  (`UpdateReservation` : `status = 'reserved'`, `DeleteReservation` : `status <> 'received'`, zéro ligne →
  `ErrConflict` → 409 `gift_state`) ; **verrous toujours dans le même ordre : le lot, puis la réservation**
  (`UpdateReservation`, `ReceiveGift` ; audit Q-017).
  Création verrouille le lot et compare `reservedCopies` (422 `reservation_exceeds_lot`) ; un lot supprimé laisse la
  réservation (`lot_id` NULL), `remindGifts` (dans `RunReminders`) prévient l'offrant une fois (`notified_at`). Durée
  limitée (`expires_at`, `checkExpiry` : d'aujourd'hui à `GiftMaxDays`, `GiftDefaultDays` par défaut) appliquée en SQL à
  chaque lecture (`reservationActive` : offerte ou non échue) ; rappel `gift_expiring` `GiftExpiryNoticeDays` avant
  (`expiry_reminded_at`).
- Visibilité et partage (`handler/sharing.go`, `store/sharing.go`, P4-2) : routes publiques derrière
  `Auth.OptionalAuthenticate` (sans jeton : anonyme, `GetUserID` = `uuid.Nil` ; jeton invalide : 401) ; `loadReadable`
  vérifie visibilité et compte actif (404 sinon) et calcule les champs cachés ; une nouvelle lecture publique doit
  passer par lui et par `privacy.Strip*`. Liens de partage : même principe que les invitations (hash seul).

## Ajouter / modifier un endpoint — checklist

1. `api/openapi.yaml` (chemin, schémas, codes d'erreur)
2. `internal/model` (structs + tags JSON en snake_case)
3. `internal/store/store.go` (signature dans l'interface) + implémentation pgx
4. `internal/testutil/testutil.go` : ajouter le champ `XxxFn` **et** la méthode sur `MockStore`
   (sinon les tests ne compilent plus)
5. Handler + route dans `Router()` dans le bon groupe (public / authentifié / admin)
6. Test `internal/handler/<domaine>_test.go` (paquet `handler_test`, via `NewTestServer`
   - `MockStore`) : cas succès, 401/403, 404, 422 si validation — le garde G1 exige au moins un succès et un refus
     par route, le garde G2 que tout code d'erreur soit traduit (`web/src/i18n/locales/*/errors.ts`), listé dans
     l'`enum` du schéma `Error`, que le statut répondu soit déclaré par l'opération et que sa réponse nomme le code
7. `go vet ./... && go test -race -shuffle=on ./...`

## Tests

Politique commune au projet : [`docs/tests.md`](../docs/tests.md) (règle 8 du `CLAUDE.md` racine). Côté Go :

- **Planchers de couverture** : `coverage-floors.txt`, vérifié en CI par `internal/tools/covercheck` sur le profil
  fusionné des tests unitaires et d'intégration (PostgreSQL requis) :
  `go test -tags integration -shuffle=on -coverpkg=./... -coverprofile=cover.out ./... && go run ./internal/tools/covercheck cover.out`.
  Ensemble 86 %, `handler` 84 % (relevé au lot D de l'audit du 2026-12-21), `store` 84 % (relevé au lot E), `connectors` 85 % (avec l'ensemble, relevés au lot 8d de la version 1.0), `dbmigrate` 75 % (relevé au lot B de l'audit du 2026-12-21), `config` 71 % (relevé au lot 5 de la Phase 8), tout autre paquet
  de `internal/` 90 % (un nouveau paquet aussi ; `domains` est à 90,0 % : tout code ajouté sans test y fait échouer la CI). Jamais baissés sans décision du mainteneur ; `covercheck` échoue sur un plancher à relever (mesure
  supérieure de 2 points, audit Q-027 : il se relève dans le même commit).
- **Non-régression** : un bug corrigé (constat d'audit, retour, défaut trouvé en codant) a son test, écrit avant le
  correctif et vu en échec, au niveau le plus bas qui voit le défaut — un défaut de SQL ne se voit pas sur `MockStore`.
  Commentaire d'origine : `// Audit S-008`.
- **Confidentialité** : toute réponse qui dépend du lecteur a un cas par lecteur, qui affirme ce qui est **absent**
  (auteur d'un avis anonyme, offrant d'un cadeau, champ `x-private`), admin compris.
- **Verrous** : ce qui repose sur `FOR UPDATE` (lots, prêts, réservations) a un test d'intégration qui lance les deux
  écritures en même temps. Pas d'horloge réelle ni d'attente fixe dans un test.
- **Gardes** (`docs/tests.md` § 4), lancés avec `go test ./...` : `TestRoutesMatchOpenAPI` (routes ↔ spec) ; **G1**
  routes testées et **G2** codes et statuts d'erreur (`handler/guards_test.go` ; les serveurs de test de `testutil`
  enregistrent chaque requête, `TestMain` compare après la suite, sauf quand `-run` la filtre ; s'y ajoutent, sans
  dépendre des tests, `TestSpecErrorResponsesNameACode` et `TestSpecDeclaresCommonErrors`) ; variables
  d'environnement (`config/deploy_test.go` : une variable lue par le serveur est posée par les deux fichiers compose
  ou par l'image et décrite dans le README, `.env.example` et compose nomment les mêmes) ; déploiement d'exemple
  (`config/deploy_hardening_test.go` : port local, rôle `colec_app`, journaux bornés et dossier en `2770`, conteneurs
  sans capacité, actions épinglées, `npm ci --ignore-scripts` ; `config/deploy_scripts_test.go` : les scripts de
  `deploy/` rejoués par bash avec des doubles de restic et de compose, audit du 2026-12-21, lot B) ; **G3** « rien en dur »
  et **G4** conventions des paquets (`domains/guards_test.go`). Écarts connus dans `handler/testdata/*.txt` et
  `domains/testdata/*.txt` (`écart | constat`, lus par `internal/guard`) : une entrée devenue inutile fait échouer le
  garde, en ajouter une est une décision du mainteneur.

Trois niveaux :

- **Unitaires** (`go test -race -shuffle=on ./...` en CI) : handlers via `MockStore`, middleware, config, validator,
  dbmigrate, helpers du store — sans PostgreSQL. Aucun test ne dépend de l'ordre des autres.
- **Intégration** (`go test -tags integration -shuffle=on ./internal/store/`, fichier `store/integration_test.go`) :
  prépare une base modèle `colec_test_seed` (migrations + seed) à côté de `DATABASE_URL`, la copie dans la base
  partagée `colec_test`, exerce le SQL réel (graphe multi-chemin, filtres, cascades, 409, jonctions, refresh tokens)
  puis supprime les deux. Les tests qui écrivent dans la base partagée y laissent des types, des items, des prêts :
  un test qui compte ce que contient le seed (export, statistiques, filtres, prêts en retard) prend sa propre copie,
  `seededStore(t, "colec_test_…")` ; une base vide migrée, `freshStore`. Nécessite PostgreSQL (`pg-start`) ; job
  dédié en CI, mélangé, qui lance tous les paquets avec le tag pour le profil de couverture.
- Les tests de handlers n'ont **pas besoin de PostgreSQL** (tout passe par `MockStore`).
  Un champ `XxxFn` non renseigné fait renvoyer `store.ErrNotFound` par défaut : ne définir
  que les fonctions utiles au cas testé. Fixtures prêtes : `SampleItemType()`, `SampleItem()`,
  `AdminUser()`, `RegularUser()`.
  Les requêtes SQL complexes se testent à la main via `db/queries_test.sql` contre la base Docker.
