# Audits — suivi des constats

États : `ouvert` · `corrigé` (commit ou lot) · `accepté` (risque assumé par le mainteneur, raison en Suite) ·
`obsolète` (le code concerné a disparu). Gravités : définitions du rapport. Les constats jusqu'à S-030, Q-037, C-028 et
U-076 sont clos : [`docs/decisions.md`](../decisions.md) § 13 et § 14.

## Constats

| Id | Gravité | Titre | Où | Ouvert le | État | Suite |
| -- | ------- | ----- | -- | --------- | ---- | ----- |
| S-031 | moyenne | Proposition : type d'un item, étiquettes et relations changés sans que rien ne le montre | [store/export.go:687](../../server/internal/store/export.go#L687) | 2026-12-28 | corrigé | Lot A ; `TestProposalKeepsTypesEndsAndTags`, `TestImportCatalog_TypeChange`, `TestProposal_TagsAndLinkedItems`, `ProposalRelations.test.ts` |
| S-032 | moyenne | Attributs d'un lot sans borne de taille, relus par des anonymes | [handler/collection_batch.go:59](../../server/internal/handler/collection_batch.go#L59) | 2026-12-28 | corrigé | Lot C, 2026-12-28 |
| S-033 | moyenne | Sources externes : aucune limite par compte, créneau perdu par une requête abandonnée | [external/client.go:147](../../server/internal/external/client.go#L147) | 2026-12-28 | corrigé | Lot C, 2026-12-28 |
| S-034 | moyenne | Import de collection : travail non borné, une connexion tenue de bout en bout | [store/collection_import.go:225](../../server/internal/store/collection_import.go#L225) | 2026-12-28 | corrigé | Lot C, 2026-12-28 |
| S-035 | moyenne | Cache des sources borné en nombre de réponses, pas en octets | [external/client.go:42](../../server/internal/external/client.go#L42) | 2026-12-28 | corrigé | Lot C, 2026-12-28 |
| S-036 | moyenne | Un 429 ou un 5xx passager ferme la session ; une déconnexion refusée passe pour réussie | [api/client.ts:226](../../web/src/api/client.ts#L226) | 2026-12-28 | corrigé | Lot B ; `sessionExpiry.test.ts`, `auth.test.ts`, `TestRateLimit_SeparateCounters` |
| S-037 | moyenne | L'image publiée peut garder des paquets Alpine que Trivy n'a pas vus | [workflows/ci.yml:215](../../.github/workflows/ci.yml#L215) | 2026-12-28 | corrigé | Lot D, 2026-12-28 |
| S-038 | moyenne | Copie hors ligne réécrite après la déconnexion, absente après une reconnexion | [stores/offline.ts:46](../../web/src/stores/offline.ts#L46) | 2026-12-28 | corrigé | Lot B ; `stores/offline.test.ts` |
| S-039 | basse | Invitations et liens créés par un admin écarté : toujours valables | [store/account.go:237](../../server/internal/store/account.go#L237) | 2026-12-28 | corrigé | Lot B ; `TestFormerAdmin_LosesItsGrants` |
| S-040 | basse | Discussion des propositions sans limite ni trace ; proposition externe non tracée | [handler/proposal.go:594](../../server/internal/handler/proposal.go#L594) | 2026-12-28 | corrigé | Lot C, 2026-12-28 |
| S-041 | basse | Rotation du refresh token non atomique avec un changement de mot de passe | [handler/auth.go:99](../../server/internal/handler/auth.go#L99) | 2026-12-28 | corrigé | Lot B ; `TestRotateRefreshToken_WaitsForANewPassword` |
| S-042 | basse | Restauration : une commande SQL lit la même entrée que la sauvegarde | [deploy/restauration.sh:59](../../deploy/restauration.sh#L59) | 2026-12-28 | corrigé | Lot D, 2026-12-28 |
| S-043 | basse | L'essai de restauration réussit même si l'archive des images est illisible | [deploy/restauration.sh:86](../../deploy/restauration.sh#L86) | 2026-12-28 | corrigé | Lot D, 2026-12-28 |
| S-044 | basse | Erreurs 404 et 502 des fichiers servies « immutable » pour un an | [web/nginx.conf:47](../../web/nginx.conf#L47) | 2026-12-28 | corrigé | Lot D, 2026-12-28 |
| S-045 | basse | Le compose de développement ouvre `admin` / `admin` sur toutes les interfaces | [docker-compose.yml:88](../../docker-compose.yml#L88) | 2026-12-28 | corrigé | Lot D, 2026-12-28 |
| Q-038 | moyenne | Modérer un avis change sa date : une fusion supprime alors le mauvais avis | [migrations/001_init.sql:711](../../db/migrations/001_init.sql#L711) | 2026-12-28 | corrigé | Lot A ; `TestReviewDate_OnlyItsAuthorChangesIt` |
| Q-039 | moyenne | « Quitter » sans effet et « retour » ignoré quand une saisie est gardée | [lib/overlayBack.ts:62](../../web/src/lib/overlayBack.ts#L62) | 2026-12-28 | corrigé | Lot E, 2026-12-28 |
| Q-040 | moyenne | Requêtes concurrentes : la réponse la plus lente écrase la bonne | [composables/usePagination.ts:16](../../web/src/composables/usePagination.ts#L16) | 2026-12-28 | corrigé | Lot E, 2026-12-28 |
| Q-041 | moyenne | Changer de collection garde les détails saisis pour la précédente | [item/AddToCollectionDialog.vue:127](../../web/src/components/item/AddToCollectionDialog.vue#L127) | 2026-12-28 | corrigé | Lot E, 2026-12-28 |
| Q-042 | moyenne | Les couvertures des listes chargent l'image d'origine, pas la vignette | [item/ItemCover.vue:46](../../web/src/components/item/ItemCover.vue#L46) | 2026-12-28 | corrigé | Lot E, 2026-12-28 |
| Q-043 | basse | Des saisies invalides répondent 500 au lieu de 4xx | [handler/handler.go:537](../../server/internal/handler/handler.go#L537) | 2026-12-28 | corrigé | Lot C, 2026-12-28 |
| Q-044 | basse | Filtres et tris en 500 pour un type à propriété nullable | [itemquery/itemquery.go:69](../../server/internal/itemquery/itemquery.go#L69) | 2026-12-28 | corrigé | Lot H, 2026-12-28 |
| Q-045 | basse | Les retraits d'un paquet entrent dans l'historique sans auteur | [store/domain.go:135](../../server/internal/store/domain.go#L135) | 2026-12-28 | corrigé | Lot H, 2026-12-28 |
| Q-046 | basse | `volume_count` d'un roman compte des tomes non retenus | [connectors/novels.go:495](../../server/internal/external/connectors/novels.go#L495) | 2026-12-28 | corrigé | Lot H, 2026-12-28 |
| Q-047 | basse | Un paquet qui ne se fusionne plus échoue en silence | [store/domain.go:383](../../server/internal/store/domain.go#L383) | 2026-12-28 | corrigé | Lot H, 2026-12-28 |
| Q-048 | basse | Les retraits de propriété ignorent les propositions ouvertes | [store/domain_removal.go:14](../../server/internal/store/domain_removal.go#L14) | 2026-12-28 | corrigé | Lot H, 2026-12-28 |
| Q-049 | basse | Acceptation d'une proposition : conflits contrôlés hors transaction | [handler/proposal.go:507](../../server/internal/handler/proposal.go#L507) | 2026-12-28 | corrigé | Lot H, 2026-12-28 |
| Q-050 | basse | Un brouillon reciblé par une fusion peut écraser la fiche gardée | [store/item_merge.go:243](../../server/internal/store/item_merge.go#L243) | 2026-12-28 | corrigé | Lot H, 2026-12-28 |
| Q-051 | basse | Écritures concurrentes : interblocage sur les étiquettes, 500 à la suppression | [store/item.go:254](../../server/internal/store/item.go#L254) | 2026-12-28 | corrigé | Lot H, 2026-12-28 |
| Q-052 | basse | Chaque import de relations lit toute la table `items` | [store/export.go:817](../../server/internal/store/export.go#L817) | 2026-12-28 | corrigé | Lot A : `itemTypesOf` ne lit que les extrémités du fichier |
| Q-053 | basse | Film absent de Wikidata : chemin d'import jamais exécuté par les tests | [connectors/films.go:599](../../server/internal/external/connectors/films.go#L599) | 2026-12-28 | corrigé | Lot H, 2026-12-28 |
| Q-054 | basse | `001_init.sql` : irréversible sans le dire, cinq index peu utiles | [migrations/001_init.sql:497](../../db/migrations/001_init.sql#L497) | 2026-12-28 | corrigé | Lot A : cinq index retirés, irréversibilité écrite |
| Q-055 | basse | Import externe : changer de source pendant un aperçu en cours | [admin/ExternalImportView.vue:248](../../web/src/views/admin/ExternalImportView.vue#L248) | 2026-12-28 | corrigé | Lot G, 2026-12-28 |
| Q-056 | basse | Éditeur de type : « non enregistré » avant la fin du chargement | [admin/TypeEditorView.vue:138](../../web/src/views/admin/TypeEditorView.vue#L138) | 2026-12-28 | corrigé | Lot G, 2026-12-28 |
| Q-057 | basse | Un attribut oui / non s'affiche « true » ou « false » | [lib/schema.ts:659](../../web/src/lib/schema.ts#L659) | 2026-12-28 | corrigé | Lot G, 2026-12-28 |
| Q-058 | basse | Listes de choix coupées à 100 sans le dire | [item/RecommendDialog.vue:107](../../web/src/components/item/RecommendDialog.vue#L107) | 2026-12-28 | corrigé | Lot G, 2026-12-28 |
| Q-059 | basse | Gestes de la visionneuse et synchronisation des couvertures sans test | [composables/useLightboxGestures.ts:1](../../web/src/composables/useLightboxGestures.ts#L1) | 2026-12-28 | corrigé | Lot G, 2026-12-28 |
| Q-060 | basse | Saisie faite pendant l'enregistrement du profil perdue | [account/ProfileCard.vue:211](../../web/src/components/account/ProfileCard.vue#L211) | 2026-12-28 | corrigé | Lot G, 2026-12-28 |
| Q-061 | basse | Pluriels et deux-points composés à la main | [fr/offline.ts:29](../../web/src/i18n/locales/fr/offline.ts#L29) | 2026-12-28 | corrigé | Lot G, 2026-12-28 |
| Q-062 | basse | `outils.sh` faussé par un `NODE_ENV=production` hérité | [scripts/outils.sh:74](../../.claude/skills/audit/scripts/outils.sh#L74) | 2026-12-28 | corrigé | Lot F, 2026-12-28 |
| Q-063 | basse | Aucun test ne valide les seeds musique, vidéo et jeux | [store/export_integration_test.go:380](../../server/internal/store/export_integration_test.go#L380) | 2026-12-28 | corrigé | Lot F, 2026-12-28 |
| C-029 | moyenne | Politique de confidentialité : copie hors ligne dite « demandée », elle est automatique | [fr/privacy.md:72](../../web/src/legal/templates/fr/privacy.md#L72) | 2026-12-28 | corrigé | Lot B ; réglage du compte (`users.offline_copy`), décision dans [decisions.md](../decisions.md) § 8 |
| C-030 | moyenne | Quatre chargements en échec encore montrés comme un état vide | [composables/useSubRelations.ts:55](../../web/src/composables/useSubRelations.ts#L55) | 2026-12-28 | corrigé | Lot E, 2026-12-28 |
| C-031 | basse | La spec ne déclare que 5 des 29 sortes de notification | [api/openapi.yaml:3113](../../api/openapi.yaml#L3113) | 2026-12-28 | corrigé | Lot F, 2026-12-28 |
| C-032 | basse | Quinze schémas de réponse sans `required` | [api/openapi.yaml:1632](../../api/openapi.yaml#L1632) | 2026-12-28 | corrigé | Lot F, 2026-12-28 |
| C-033 | basse | Paramètres, réponses et statuts inexacts dans la spec | [api/openapi.yaml:10112](../../api/openapi.yaml#L10112) | 2026-12-28 | corrigé | Lot F, 2026-12-28 |
| C-034 | basse | Exemples de la spec restés à l'ancien vocabulaire | [api/openapi.yaml:1029](../../api/openapi.yaml#L1029) | 2026-12-28 | corrigé | Lot F, 2026-12-28 |
| C-035 | basse | État de page encore dans des `ref` locaux | [views/ProposalsView.vue:117](../../web/src/views/ProposalsView.vue#L117) | 2026-12-28 | corrigé | Lot G, 2026-12-28 |
| C-036 | basse | `watch(() => [a, b])` : sept écarts, dont une double lecture | [item/ItemHistoryCard.vue:252](../../web/src/components/item/ItemHistoryCard.vue#L252) | 2026-12-28 | corrigé | Lot G, 2026-12-28 |
| C-037 | basse | « Ajouter une langue » : la procédure mène à des refus du serveur | [docs/conception.md:208](../../docs/conception.md#L208) | 2026-12-28 | corrigé | Lot F, 2026-12-28 |
| C-038 | basse | Politique de confidentialité : données d'un compte fermé incomplètes | [fr/privacy.md:26](../../web/src/legal/templates/fr/privacy.md#L26) | 2026-12-28 | corrigé | Lot F, 2026-12-28 |
| C-039 | basse | Clé `title` lue en dur dans l'aperçu d'import | [lib/externalPlan.ts:79](../../web/src/lib/externalPlan.ts#L79) | 2026-12-28 | corrigé | Lot G, 2026-12-28 |
| C-040 | basse | Exemple de valeurs en dur dans l'éditeur de schéma | [common/SchemaFieldConstraints.vue:119](../../web/src/components/common/SchemaFieldConstraints.vue#L119) | 2026-12-28 | corrigé | Lot G, 2026-12-28 |
| C-041 | basse | Six petits écarts de la documentation | [docs/versions.md:47](../../docs/versions.md#L47) | 2026-12-28 | corrigé | Lot F, 2026-12-28 |
| C-042 | basse | Renvois de décisions ambigus, exception de `released_as` non dite | [config/config.go:67](../../server/config/config.go#L67) | 2026-12-28 | corrigé | Lot F, 2026-12-28 |

## Audits réalisés

| Date | Commit | Périmètre | Rapport | Nouveaux | Corrigés |
| ---- | ------ | --------- | ------- | -------- | -------- |
| 2026-12-28 | 6ac89d7 | tout | [rapport](2026-12-28.md) | 55 | 55 |
