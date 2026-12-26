# Correctifs de l'audit du 2026-11-11 — lots 0 et A à G

**État** : terminé. Lots 0 et A à D livrés le 2026-11-11, lots E à G le 2026-11-13, derniers points tranchés le
2026-11-14. Le détail de chaque correctif et de ses tests est dans l'historique git de ce fichier.

Source : le [rapport d'audit du 2026-11-11](../audits/2026-11-11.md), 37 constats ouverts (1 haut, 8 moyens, 28 bas),
nés pour la plupart des phases 6 et 7, jamais auditées jusque-là. L'état de chaque constat est dans
[`suivi.md`](../audits/suivi.md). Ce document garde les décisions, les règles qui en sont sorties et ce qui reste ouvert.
Les règles de test sont dans la [politique de tests](../tests.md), adoptée avec ce plan.

## Décisions du mainteneur

Prises le 2026-11-11, sauf mention contraire.

| N° | Sujet | Décision | Écarté | Lot |
| --- | --- | --- | --- | --- |
| 1 | Blocage depuis un contenu anonyme (S-008) | **On ne bloque plus depuis un contenu qui ne nomme pas son auteur** : « Signaler » suffit. Un blocage vise toujours un membre que le bloqueur sait nommer | Garder le blocage anonyme, sans effet sur le contenu signé ; masquer le seul contenu (« Masquer cet avis ») | A |
| 2 | Clé `order` des relations (C-008) | **Extension `x-sort`** à la racine du RelationType | `order` documenté comme repli officiel | F |
| 3 | Version de Node (C-011) | **Node 26 partout** : flake, CI, image, `@types/node` | Retour à Node 22 dans l'image | D |
| 4 | Planchers de couverture | **Validés**, avec leurs cibles ; valeurs à jour dans [tests.md](../tests.md) § 2 | — | 0 et E |
| 5 | Ce qu'un blocage masque | **Seulement les contenus dont l'auteur est nommé au lecteur** : un commentaire ou un article « Un membre » d'un bloqué n'est ni retiré ni marqué | Garder la limite acceptée en I-4 (ces contenus devenaient des traces) | A |
| 6 | Composants sans test propre (garde G5) | **Un composant sans fonctionnel peut être admis** ; un composant qui porte de la logique reçoit son test. Tri validé le 2026-11-13 : 22 admis | Un test propre pour chacun, sans distinction | E |

**Pourquoi la décision 1.** Le bloqueur sait toujours qui il a bloqué : tout masquage d'un contenu non nommé désigne son
auteur, par comparaison avant et après. Sans blocage anonyme, il n'y a plus rien à comparer. Ce que la règle retire : un
membre ne fait plus taire lui-même l'auteur d'un contenu anonyme. Il le signale et la modération tranche ; il peut aussi
fermer le fil de son propre avis ou article. La règle complète est dans [`interactions.md`](interactions.md), I-4.

**Ce que « sans fonctionnel » veut dire (décision 6).** Le composant rend ses props et relaie des clics. Il n'a ni état
propre, ni appel d'API, ni valeur émise qu'il construit, et le test d'un parent le rend vraiment.

Prises le 2026-11-14, sur les points laissés ouverts par les lots E à G :

- **Textes de la modération** génériques (« Rétablir ce contenu ? »), valables pour un avis, un commentaire ou un article.
  Une cible disparue se lit « Contenu supprimé depuis le signalement. » : un modérateur masque et ne supprime jamais.
- **C-018 accepté** : la migration qui retire `rating` du type Watching est la seule à nommer un type. Le retrait d'une
  propriété par un paquet se déclare depuis la version 1.0 (`removals`).
- **Compte inconnu ou invisible** : bloquer un nom inconnu, un compte désactivé, un profil non visible ou un compte
  disparu donne la même réponse 404, pour que personne n'énumère les comptes.
- **Redirection de l'ancien lien d'ami `/friend/:token` retirée** avant tout déploiement : elle écrivait encore le jeton
  dans le journal d'accès.
- **Majeures de Node ignorées par Dependabot** : elles se montent à la main, aux trois endroits que compare le garde de
  version.
- **Gardés tels quels** : les libellés des catégories d'images propres à chaque type (« Pochette », « Jaquette »,
  « Quatrième de couverture »…) ; le rang affiché « #2.3 », que son infobulle explique ; la galerie `photos`
  d'`Ownership` fermée aux clés inconnues, comme les autres galeries des paquets.

## Règles générales

Elles valent pour tout le projet, au-delà de ces lots.

**Méthode**

- Le test vient d'abord : il échoue sur l'ancien code, puis le correctif le fait passer. Il porte le numéro du constat.
- Une liste d'exceptions ne fait que diminuer. Corriger un écart retire son entrée, sinon le garde échoue.
- On teste avant de déplacer : le lot E couvre `ModerationView`, le lot G la découpe ensuite.
- Un lot qui déplace des fixtures ou des imports reconstruit les deux images avant de se clore. Le contexte de l'image
  du front est `web/` seul : un import qui en sort casse la construction, pas les tests.
- Un test qui compte ce que contient le seed prend sa propre copie de la base (`seededStore`). Les tests d'intégration
  sont mélangés : une base partagée les rend dépendants de leur ordre.

**Vie privée et sécurité**

- Le blocage coupe tout contact : rappels de prêt, modification et remise d'un cadeau, demandes d'ami. Les prêts à un
  membre sont limités par heure, car chacun le notifie.
- Une notification suit la même règle que le contenu : « Un membre a commenté » part à tous. Si elle manquait au seul
  bloqueur, elle lui dirait qui a écrit.
- La charge d'une proposition se lit en liste blanche. Un champ non classé est refusé : un champ ajouté à l'export du
  catalogue ne passe donc jamais par défaut. Le contrôle rejoue à l'acceptation, pour les charges déjà enregistrées.
- Aucun jeton ne figure dans un chemin d'URL, et `Referrer-Policy` vaut `no-referrer` : nginx écrit le `Referer` dans son
  journal d'erreurs quel que soit le format du journal d'accès.
- La copie hors ligne suit la session : elle s'efface quand le serveur ferme la session, pas quand le réseau manque.
  Elle ne se relit que pour le compte qui l'a écrite.
- `v-html` n'est employé que par `MarkdownBody.vue`. Le risque accepté est décrit dans
  [`conception.md`](../conception.md) § 5.

**Fiabilité**

- Un état qui autorise une écriture se vérifie dans la requête SQL, pas seulement avant elle (réservations de cadeaux).
  Les verrous se prennent dans le même ordre partout : le lot, puis la réservation.
- L'import d'une collection et la réception d'un cadeau respectent les prêts en cours : un lot prêté absent du fichier
  est une erreur, pas une suppression.
- Un signalement ne survit pas à sa cible. Cette clôture automatique ne compte pas contre le signaleur.
- Un rappel en échec ne retient pas les autres, et chaque passage est borné. Pour un prêt, seul l'échec du rappel au
  prêteur le fait rejouer.
- À l'arrêt, le serveur attend les requêtes en vol, puis les tâches de fond.
- Un stockage du navigateur refusé ou plein n'empêche pas l'application de démarrer.
- Toute clé étrangère a un index, sauf exception listée avec sa raison.

**Contrat et généricité**

- Tout code d'erreur est traduit, listé dans la spec et nommé par la réponse de même statut. Un statut déclaré ne suffit
  pas : le front affiche le code.
- Le socle ne connaît aucune clé d'attribut. Le tri des relations vient de `x-sort`, l'ordre des champs de `x-order`, lu
  par `label.PropertyKeys` côté Go et par `lib/schema.ts` côté front. Hors `x-order`, les clés suivent l'ordre
  alphabétique, car un JSONB ne garde pas l'ordre d'écriture. Des cas partagés tiennent les deux côtés alignés.
- L'éditeur de schéma rend chaque schéma des paquets à l'identique : un mot-clé qu'il ne connaît pas est conservé.
- Un changement qui vient du socle, et non de l'instance, se pose sur le type installé **et** sur sa copie de référence.
  Sinon la fusion du paquet suivant le prend pour une modification locale.

## Lots

| Lot | Contenu | Constats |
| --- | --- | --- |
| 0 — Filet | La CI mesure la couverture face à des planchers et fait tourner les gardes G1 à G8. Le fournisseur de couverture du front est istanbul : v8 ignore les fichiers qu'aucun test ne charge. | aucun, prépare les autres |
| A — Anonymat et blocage | Un blocage vise un membre nommé et n'agit que sur ce qui le nomme. Il coupe aussi prêts, cadeaux et demandes d'ami. | S-008, S-011 |
| B — Durcissement rapide | Propositions en liste blanche, jetons hors des journaux, copie hors ligne liée à la session, prêts respectés, un seul `v-html`. | S-009, S-010, S-012, S-013, S-014 |
| C — Modération et fiabilité | Signalements clos avec leur cible, états gardés en SQL, arrêt propre, rappels indépendants, index, listes paginées, `errors.Is` partout (`errorlint`). | Q-013, Q-016 à Q-020, Q-023 |
| D — Contrat | Codes d'erreur traduits et nommés par la spec, variables d'environnement transmises par compose, Node 26 partout, images construites sur chaque pull request. | C-009 à C-012, C-015 à C-017 |
| E — Tests | Toutes les routes, les vues et les composants à logique sont testés, l'intégration est mélangée, la redirection vers la connexion se vérifie. Cinq défauts trouvés ainsi sont corrigés. | Q-005, Q-012, Q-024 |
| F — Généricité | `x-sort` remplace la clé `order`, l'éditeur de schéma ne perd rien, les catégories d'images ont un libellé, une seule lecture des extensions. | C-008, C-018 à C-022 |
| G — Documentation et dette | Documentation à jour, grandes vues découpées, file de modération chargée par lots, avis et articles chargés à la demande sous un budget du bundle, appartenance lue à part (`part_of`). | C-013, C-014, Q-014, Q-015, Q-021, Q-022, Q-025 |

## Constats sans test automatique

- **S-010**, pour les journaux réels : le garde lit la configuration de nginx, pas la sortie des conteneurs. Une
  vérification à la main sur un vrai nginx, faite au lot B, ne trouve plus aucun jeton dans le journal d'accès.
- **C-013, C-014** : de la prose. `outils.sh` relève les motifs périmés à chaque audit, pas en CI.
- **C-016** : un libellé technique, construit depuis la liste des visibilités.
- **C-017** : un renommage dans la spec, vérifié par `redocly lint`.
- **Q-025** : le script d'audit lui-même, vérifié en le relançant.

## Points ouverts

- **Valeur enregistrée hors bornes** : le champ numérique de `DynamicForm` la ramène à sa borne dès le montage, sans
  avertir. L'enregistrement en deux étapes demandé par le mainteneur (formulaire, liste des modifications, validation)
  est estimé, pas engagé.
- **Emprunts** : un emprunteur ne peut pas retirer une entrée de ses emprunts.
- **Import d'une collection** : `default_sort` y est écrit sans contrôle. C'est sans risque, il est revalidé à chaque
  lecture.
- **Contenu signalé puis supprimé par son auteur** : le signalement se clôt sans décision. En garder une trace au journal
  de modération est une piste.

## Hors de ces lots

- **Masquage par contenu** (« Masquer cet avis », sans bloquer personne) : écarté par la décision 1, à reprendre si le
  signalement ne suffit pas.
- **Outillage** : `MockStore` généré depuis l'interface `Store`, `types.ts` généré depuis la spec, `article_count` dans le
  résumé des avis, sens des relations de contexte d'un avis.
- **Majeures npm** : TypeScript 7, `vite-plugin-pwa` 2, `jsdom` 31, un lot chacune. `primeicons` 8 reste exclu pour sa
  licence. `vue-tsc` est épinglé en 3.3.13 et se réessaie à chaque audit ([`web/CLAUDE.md`](../../web/CLAUDE.md)).
- **Surcharge de Go dans `flake.nix`** : à retirer dès que nixpkgs fournit la version surchargée.

Traités depuis : les jetons dans le journal d'erreurs de nginx et le durcissement d'avant l'ouverture, par le lot 5 de la
[Phase 8](ouverture-publique.md) ; le catalogue de langue chargé à la demande, par les correctifs de l'audit du 2026-12-21.
