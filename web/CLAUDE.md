# Frontend Vue : conventions

Vue 3.5 (`<script setup lang="ts">`), TypeScript 6, Element Plus 2, Tailwind 4, Pinia, Vue Router, vue-i18n, Vite 8.
Alias `@` → `src/`. Les chemins de ce document partent de `src/` ; ceux des § 16 et 17 partent de `web/`.

Les raisons des choix sont dans [docs/decisions.md](../docs/decisions.md), la politique de tests dans
[docs/tests.md](../docs/tests.md). Les codes `U-`, `S-`, `Q-` et `C-nnn` sont des constats d'audit : ils se retrouvent
dans les commentaires du code et des tests.

## Sommaire

1. [L'essentiel](#1-lessentiel)
2. [Trajet des données](#2-trajet-des-données)
3. [Organisation](#3-organisation)
4. [Données, API et session](#4-données-api-et-session)
5. [Schémas, libellés et formulaires](#5-schémas-libellés-et-formulaires)
6. [Navigation et état d'une page](#6-navigation-et-état-dune-page)
7. [Dialogues et confirmations](#7-dialogues-et-confirmations)
8. [Mise en page, Element Plus et identité graphique](#8-mise-en-page-element-plus-et-identité-graphique)
9. [Accessibilité](#9-accessibilité)
10. [Langues](#10-langues)
11. [Domaines fonctionnels](#11-domaines-fonctionnels)
12. [Images, scanner et lecture de texte](#12-images-scanner-et-lecture-de-texte)
13. [Hors ligne et application installable](#13-hors-ligne-et-application-installable)
14. [Stockage et vie privée](#14-stockage-et-vie-privée)
15. [Tests et gardes](#15-tests-et-gardes)
16. [Contrôles dans un navigateur](#16-contrôles-dans-un-navigateur)
17. [Construction, dépendances et avis de sécurité](#17-construction-dépendances-et-avis-de-sécurité)
18. [Avant de finir](#18-avant-de-finir)

## 1. L'essentiel

- **Rien de métier en dur** : ni type, ni champ (« Series », « title »…), ni UUID de paquet. Tout affichage d'attributs
  passe par `lib/schema.ts` (garde G7).
- **Un seul point d'appel HTTP** : `api/client.ts`. Pas d'`axios` dans une vue ou un composant.
- **Aucun texte d'interface en dur** : une clé dans `i18n/locales/fr/` **et** dans `en/`.
- **Aucune couleur Tailwind brute** ni variante `dark:` : seulement les utilitaires sémantiques de `main.css`.
- **Aucune erreur silencieuse** : `notifyError(e)` pour une action, `LoadError` pour un chargement.
- **Un `.vue` ne dépasse pas 400 lignes** : extraire un composant ou un composable au-delà (garde G6).
- **Tout nouveau code arrive avec ses tests**, dans le même commit.

## 2. Trajet des données

```mermaid
flowchart TD
  vue["Vue ou composant"]
  composable["Composable (composables/)"]
  store["Store Pinia (stores/)"]
  client["Client API (api/client.ts)"]
  session["Session (api/session.ts)"]
  serveur["Serveur Go (/api/v1)"]
  cache["Méta-types en cache (stores/metaTypes.ts)"]
  schema["Lecture des schémas (lib/schema.ts)"]
  champs["Champs d'un schéma (lib/formFields.ts)"]
  formulaire["DynamicForm"]
  libelles["Libellés et valeurs affichés"]

  vue --> composable
  vue --> store
  composable --> client
  store --> client
  vue --> client
  client -->|"jeton d'accès"| session
  client -->|"HTTP"| serveur
  serveur -->|"JSON Schema et extensions x-*"| cache
  cache --> schema
  schema --> champs
  champs --> formulaire
  schema --> libelles
  formulaire -->|"attributs validés"| vue
  libelles --> vue
```

Le JSON Schema d'un méta-type décrit ses attributs. Le front en tire le formulaire, les filtres, les libellés et l'ordre
des champs, sans connaître le type. Le serveur valide de nouveau tout ce qu'il reçoit.

## 3. Organisation

| Chemin | Rôle |
| --- | --- |
| `api/` | `client.ts` (appels, erreurs), `session.ts` (jeton en mémoire), `types.ts` (miroir de `server/internal/model`) |
| `router/index.ts` | Routes chargées à la demande, garde d'accès, titres |
| `stores/` | `auth`, `metaTypes` (cache des quatre sortes de méta-types), `notifications`, `offline` |
| `views/` | Pages des membres ; `admin/` : administration ; `public/` : pages lisibles sans compte |
| `components/common/` | Briques partagées : formulaire dynamique, éditeur de schéma, images, scanner, `PageHeader`, `LoadError`… |
| `components/layout/` | Coquilles `AppLayout` (membre), `PublicLayout` (visiteur), `AuthShell` (connexion) ; menus et cloche |
| `components/item/` | Catalogue et fiche : recherche, filtres, relations, historique, fusion |
| `components/collection/` | Collections et lots : ajout, actions groupées, regroupement par parent |
| `components/external/` | Import depuis les sources externes |
| `components/admin/` | Listes et éditeur de méta-types, rapport d'un paquet de domaine (`DomainReport`) |
| `components/graph/` | Graphe d'un item : dessin (`GraphCanvas`, `GraphCard`), détail d'un nœud, liste des nœuds (`GraphNodeList`) |
| `components/review/`, `moderation/`, `proposals/` | Avis, commentaires, articles ; modération ; propositions des membres |
| `components/account/`, `sharing/`, `loans/`, `gifts/` | Compte et amis ; partage ; prêts ; cadeaux réservés |
| `components/legal/`, `stats/`, `offline/` | Textes légaux ; statistiques ; consultation hors ligne |
| `composables/` | État et comportement partagés entre pages |
| `lib/` | Fonctions sans composant Vue, chacune avec ses tests |
| `i18n/` | Registre des langues (`langs.ts`) et catalogues `locales/<langue>/<espace>.ts` |
| `assets/main.css` | Thème Tailwind, jetons de couleur, réglages d'Element Plus |
| `plugins/elementPlus.ts` | Composants d'Element Plus enregistrés un à un |
| `legal/templates/` | Modèles de textes légaux livrés avec le logiciel |
| `../tests/` | Préparation de Vitest, aides, fixtures, listes d'exceptions des gardes |
| `../e2e/` | Contrôles dans un navigateur (Playwright) |
| `../scripts/` | Budget, planchers de couverture, licences, fichiers de lecture de texte, fixtures |

### Composables à connaître avant d'en écrire un

| Besoin | Composable |
| --- | --- |
| Message d'erreur ou de succès | `useNotify` |
| Confirmation, motif demandé | `useConfirmDialog` (promesse booléenne), `useReasonPrompt` (`askReason`, `askHide`) |
| Fermeture d'un dialogue de saisie | `useCloseGuard` |
| Page quittée avec une saisie non enregistrée | `useLeaveGuard` (changement de page, fermeture et rechargement de l'onglet) |
| État gardé dans l'URL | `useQueryState` ; `useLotQueryUrl` pour les lots d'une collection |
| Liste paginée par le serveur | `usePagination` (20 par page), sa page tenue par `useQueryState` |
| Liste entière, pour un choix ou un filtre local | `fetchAll` (`lib/fetchAll.ts`) : toutes les pages, l'une après l'autre |
| Bouton « Enregistrer » grisé sans modification | `useDirty` |
| Titre de l'onglet, annonce vocale | `usePageTitle`, `useAnnounce` |
| Taille d'écran, pointeur, mouvement réduit | `useMediaQuery` (`MOBILE_QUERY`, `WIDE_QUERY`, `prefersReducedMotion()`) |
| Langue, thème | `useLang`, `useTheme` |
| Validation d'un schéma, rang suivant | `useSchemaValidation`, `useNextRank` |
| Relations d'une fiche | `useItemRelations`, `useRelationActions`, `useSubRelations`, `useParts` |
| Chargement d'un bloc (attente, échec) | `useLoad`, avec `common/LoadError` |
| Demandes concurrentes, seule la dernière compte | compris dans `useLoad` et `usePagination` ; sinon `useLatest` |
| Étapes d'une page dans l'historique du navigateur | `useStepHistory` |
| Graphe d'un item : textes, zoom et déplacement | `useGraphLabels`, `useZoomCanvas` |
| Lots d'une collection | `useCollectionLots`, `useGrouping`, `useLotSelection` |

## 4. Données, API et session

### Appels

- Ajouter une fonction dans `client.ts`, jamais un appel direct. `isAxiosError` est le seul import d'axios admis
  ailleurs.
- Quand un modèle Go change, mettre `types.ts` à jour dans le même changement.
- `Accept-Language` porte la langue de l'interface : le serveur trie les titres selon elle.
- `extractApiError(e)` rend le code, le message traduit, les erreurs par champ, le motif (`reason`) et l'item gardé
  après une fusion (`mergedInto`).
- Le jeton d'un lien (partage, invitation, ami, suivi d'un signalement) part dans l'en-tête `X-Token` par `linkToken`,
  jamais dans l'adresse d'un appel : les journaux la gardent (`api/linkTokens.test.ts`). L'adresse de la **page** garde
  son `?token=`, jamais un segment de chemin (S-010).
- Les appels publics (`publicApi`, `sharedApi`) sont marqués `publicRead` : ils sont rejoués sans jeton si la session ne
  se renouvelle pas.
- Le front ne filtre pas les champs cachés : le serveur les retire.

### Méta-types

- `useMetaTypes()` garde les types d'item, de relation, de collection et d'avis. Appeler `invalidate()` après toute
  écriture d'un administrateur.
- L'API ne joint pas les types aux relations (Q-001) : les compléter par `withTypes` de `lib/relations.ts`.

### Session

- Le refresh token est dans un cookie `HttpOnly` que le script ne lit pas. Le jeton d'accès reste en mémoire
  (`getAccessToken`). L'appareil ne garde que le compte de la session (`sessionAccount`).
- `client.ts` demande un jeton à `/auth/refresh` avant le premier appel d'une page et sur un 401, sous un verrou Web
  Locks partagé par les onglets.
- Tout appel qui ouvre ou renouvelle une session porte l'en-tête `X-Colec-Client` (`sessionCall`, S-015).
- Une déconnexion faite sans réseau est notée (`pendingLogout`), dite au membre, puis rejouée par `finishLogout` au
  lancement et au retour du réseau. Une nouvelle connexion l'oublie : elle a remplacé le cookie (S-027).
- **Seul un refus (401, 403) ferme la session** : `isSessionRefused` le dit partout (S-036). Un renouvellement qui
  échoue autrement (réseau, 429, 5xx) fait échouer l'appel avec cette erreur, session gardée ; `fetchMe` laisse alors
  le routeur mener à `/offline`.
- Toute fin de session passe par `clearSession` (`stores/auth`), qui efface aussi la copie hors ligne et la liste du
  scanner (S-038).
- Une écriture refusée par un 403 `terms_pending` passe par `termsGate`, qui relit le compte et mène à `/accept-terms`.

### Erreurs

- Action : `notifyError(e)` affiche le message de l'API, 413 d'un envoi compris. Un `catch` sans message se justifie par
  un commentaire (partage annulé, simple aide à la saisie).
- **Chargement** d'une page, d'un onglet, d'une carte ou d'un dialogue : `common/LoadError` (alerte, « Réessayer »,
  « introuvable » sur un 404) à la place du contenu, jamais un toast suivi d'un état vide, qui ferait croire qu'il n'y a
  rien (U-027). `useLoad` porte l'attente et l'échec ; `inset` retire le fond et l'ombre dans une carte ou un dialogue.
  Un formulaire qui dépend du chargement ne s'ouvre pas et ne se valide pas en cas d'échec.
- **Demandes concurrentes** : une réponse dépassée par une demande plus récente s'ignore, son échec aussi (Q-040). La
  fonction donnée à `useLoad` **rend une fonction qui écrit** ce qu'elle a lu (`return () => (list.value = data)`),
  appelée seulement si le chargement est encore le dernier. `load` de `usePagination` et de `useLoad` rend `true` quand
  le résultat s'affiche : c'est la condition d'une annonce. Ailleurs, `useLatest`. Le test répond dans l'ordre inverse
  (`tests/slowApi.ts`).
- Le test d'un chargement passe par `tests/loadError.ts` : échec montré, état vide absent, « Réessayer » recharge.

## 5. Schémas, libellés et formulaires

### Lecture

- `lib/schema.ts` lit toutes les extensions `x-*`. C'est le pendant de `server/internal/label` : les deux partagent
  `../tests/fixtures/label-cases.json` et changent ensemble.
- Libellé d'une instance : `itemLabel`. Champ : `fieldLabel`. Valeur : `displayValue` ou `fieldValue` (libellés d'enum).
  Ordre : `orderedKeys`. Méta-type : `typeTitle` et `typeDescription`, jamais `name` brut à l'écran.
- La fiche rend les attributs par `lib/attributeView.ts` et `item/AttributeValue`.
- Une nouvelle extension se traite dans `DynamicForm` **et** `SchemaBuilder`, se lit par `lib/schema.ts`, et se
  documente (voir le `CLAUDE.md` racine).

### `common/DynamicForm.vue`

- `formFields` (`lib/formFields.ts`) choisit le contrôle de chaque propriété ; un type inconnu se saisit en JSON.
- Champs spécialisés : `I18nTextField`, `ImageGalleryField`, `LinksField`, `LanguageField`, `ValueListField` (étiquettes
  libres), `SliderField` (quand `minimum` et `maximum` existent). `DateField` sert aux prêts et aux cadeaux, hors
  schéma.
- Validation avant l'envoi : `useSchemaValidation` et `lib/validateValue.ts`. Elle a lieu à la sortie d'un champ, puis à
  chaque saisie tant qu'il est en erreur. `validate()` contrôle tout et place le focus sur le premier champ en erreur.
- Pour une erreur venue du serveur : `setErrors`, puis `focusFirstError()`.
- Un `anyOf` racine se lit « au moins un de ces champs » (`requiredOneOf`) ; l'erreur va sur le premier.
- `aria-required`, `aria-invalid` et le message relié sont posés sur l'`input` même par la directive `v-control-aria`
  (`lib/controlAria.ts`, U-016).
- Le formulaire émet `busy` pendant l'envoi d'une image : bloquer « Enregistrer » tant qu'il est vrai (U-017).
- Un JSON invalide est gardé et signalé avec sa ligne et sa colonne.
- `DateField` enregistre à la sortie ou à Entrée, jamais à chaque segment saisi ; une date incomplète est annulée
  (U-021).
- L'aide d'un champ (`x-help`) s'affiche par `FieldHint`.
- Le formulaire passe en deux colonnes selon la largeur de son **conteneur** (container query).

### Éditeur de types

- `views/admin/TypeEditorView` sert les quatre sortes (`item`, `relation`, `collection`, `review`), décrites dans
  `typeKinds.ts`. Les listes passent par `admin/AdminTypeList` ; l'identité par `admin/TypeIdentityCard`.
- `SchemaBuilder` conserve les mots-clés qu'il ne connaît pas. Conversion schéma ↔ champs : `schemaBuilderConvert.ts`.
  Les extensions de la racine se règlent dans `SchemaRootCard`.
- `views/admin/TypesLayout` : un lien de menu, un onglet par sorte, liés à l'URL.

## 6. Navigation et état d'une page

- Accès : `meta.public` (sans compte), `meta.admin`, `meta.moderation`. Sans session, `/` mène à `/welcome` ; un lien
  profond mène à `/login?redirect=…`.
- Droits dans une page : `auth.canEditCatalog` (admin ou contributeur) pour écrire dans le catalogue, `auth.isAdmin`
  pour supprimer un item, `auth.canModerate` pour modérer. Un membre sans droit d'écriture **propose** : la page des
  sources externes lui est ouverte.
- Tout retour vers `?redirect=` passe par `safeRedirect` (`lib/navigation.ts`), qui n'admet qu'un chemin interne
  (Q-036).
- Tant que `pending_terms_version` est posé, le routeur mène à `/accept-terms`. Les textes légaux restent lisibles.
- Un état à retrouver au retour sur la page (onglet, page, recherche, tri) vit dans l'URL par `useQueryState`, jamais
  dans un `ref` local (U-029, C-035). Une liste paginée : `usePagination(lire, { page: useQueryState("page", 1) })`,
  puis `watch(page, load)` ; une page dépassée revient à la dernière. Deux listes sur une même page prennent chacune leur
  clé (`fpage`, `rpage`, `lpage`). Changer d'onglet, de filtre ou de regroupement ramène à la page 1. Une fiche ouverte
  depuis une liste reçoit de quoi y revenir (`from` d'un type, `listQuery` d'une proposition).
- **Exception** : la liste secondaire d'une carte garde sa page dans la mémoire du composant (membres bloqués de
  `BlocksCard`, lots d'un groupe de `CollectionGroupCard`, fils et sections d'avis). On y revient rarement, et l'adresse
  porterait une clé par carte.
- Une route nommée a son titre dans `layout.titles.<nom>` (le test du routeur l'exige). Une page au titre propre appelle
  `usePageTitle` (U-026).
- Barre latérale : l'administration est un sous-menu replié (`AppSidebar`), ouvert sur ses pages ; replié sur l'une
  d'elles, son bouton en porte la marque. Un rôle qui n'a qu'un lien d'administration le voit directement.
- La navigation pose `aria-current` par `isNavActive` (`components/layout/navigation.ts`), sous-pages comprises, jamais
  par le seul `RouterLink` (U-047).
- **« Retour » du navigateur** ferme la fenêtre du dessus en cliquant son bouton de fermeture, donc avec sa confirmation
  (`lib/overlayBack.ts`, installé avant `createWebHistory`). Rien à faire pour `ElDialog`, `ElMessageBox` et
  `ElDrawer` ; une fenêtre maison marque son bouton de `data-overlay-close`. Pendant la question de `useLeaveGuard`, une
  navigation attend déjà : un retour ferme la question, et aucune entrée d'historique ne s'ajoute (Q-039).
- **Étapes d'une page** : `useStepHistory` donne à chacune son entrée d'historique (`?step=`), pour que « retour »
  ramène à la précédente. L'adresse ne porte que le nom de l'étape ; ce qu'elle montre doit encore être à jour
  (`reachable`), sinon la page s'arrête avant.
- Un `watch` sur plusieurs valeurs prend un **tableau de sources** : `watch([() => a, () => b])`. `watch(() => [a, b])`
  rend un tableau neuf à chaque rendu du parent et relit pour rien.

## 7. Dialogues et confirmations

- La mise en forme d'`ElDialog` et d'`ElMessageBox` est globale (`main.css`) : corps qui défile, en-tête et pied fixes,
  feuille du bas sous 768 px. Ne leur donner ni hauteur ni marges ; une `width` est permise (ignorée sur mobile).
- Actions dans `#footer` : bouton texte « Annuler », puis bouton principal.
- Un dialogue de saisie porte `:before-close` par `useCloseGuard` (garde G18), qui sert aussi « Annuler ». Son troisième
  argument pose une question propre (lien montré une seule fois, U-019).
- Une saisie hors dialogue (profil, avis, article, commentaire, signalement, import…) se garde par `useLeaveGuard`
  (garde G19) : changement de page ou de fiche, fermeture ou rechargement de l'onglet. Un texte à envoyer passe le
  message `common.leaveGuard.unsent`, et son « Annuler » passe par `useCloseGuard`. Le composant exige un routeur dans
  ses tests (`tests/router.ts`).
- Un dialogue ouvert depuis un autre dialogue, un onglet ou une barre fixe prend `append-to-body` : sinon il reste dans
  le plan de son parent et son pied passe sous la barre d'onglets.
- Les étapes d'un dialogue ou d'un import déplacent le focus sur le titre de la nouvelle étape.
- Une réponse dépassée par un choix plus récent s'ignore (`useLatest`, § 4).
- Une collection choisie dans un dialogue décide des détails à saisir : un autre **type** de collection les vide, le même
  type les garde (Q-041).

## 8. Mise en page, Element Plus et identité graphique

### Element Plus

- Les composants `El*` sont globaux, enregistrés **un à un** avec leur style dans `plugins/elementPlus.ts`. Jamais
  `app.use(ElementPlus)` ni `dist/index.css` dans l'application ; `elementPlus.test.ts` compare la liste aux gabarits.
- Aucune autre bibliothèque de composants, jamais de licence non libre (PrimeVue ≥ 5 est exclu pour cette raison).
- `ElTable` : le slot `#default="{ row }"` n'est pas générique, écrire `(row as Item)`. Une colonne fixe est opaque
  (`main.css`), sinon les colonnes qui défilent se lisent au travers.
- Une ligne d'`ElTable` ne prend pas le focus et `highlight-current-row` ne fait que surligner : une ligne cliquable
  porte un `RouterLink`, un choix parmi des résultats se fait par des radios natives (garde G9, U-003).
- Pagination serveur : `ElPagination` et `pag.goToPage(p)` (garde G11).
- `ElPopover` transmet `role` et `aria-label`, mais ni `focus-on-show` ni `trapping` : gérer le focus du panneau dans le
  composant, comme `NotificationBell`.
- Boutons voisins : une rangée `flex` et son `gap`. `main.css` y retire la marge d'Element Plus ; un bouton poussé à
  droite après un autre bouton prend `ml-auto!`.
- Une liste déroulante est un `common/ChoiceSelect` (`options` : valeur, libellé, précision) : au-delà de 8 choix, elle se
  filtre en tapant, sans accents ni casse. Choix tirés de types : `typeChoices` (`lib/choices.ts`). Restent en `ElSelect`
  deux ou trois choix écrits un à un, et une recherche au serveur (`remote`) (garde G24).
- Pas de nombre à flèches empilées (`controls-position="right"`) : elles font 15 px de haut.
- Une étiquette à retirer est un `RemovableTag` (vrai bouton nommé, U-062) ; dans un sélecteur multiple, `SelectTags`.

### Identité « Étiquette »

- Couleurs et ombres **sémantiques** dans `main.css` (`bg-canvas`, `bg-surface`, `bg-soft`, `text-ink`, `text-muted`,
  `bg-primary` / `text-primary-ink`, `text-link`, `bg-tint` / `text-tint-ink`, `shadow-card`…), redéfinies sous
  `html.dark`. Le relief vient des ombres, pas de bordures grises.
- Polices servies par l'application (`@fontsource`) : `font-sans` (Schibsted Grotesk) et `font-mono` (IBM Plex Mono,
  pour numéros, références et libellés en capitales).
- Une pastille (état, compte, valeur courte) est un `common/AppBadge` : `tone` pour la couleur, `caps` pour l'état d'un
  dossier. Une étiquette en petites capitales (libellé de champ, titre de groupe, type) porte la classe `label-caps`, en
  11 px, ou en 12 avec `text-xs` (garde G22).
- Une carte porte la classe `card` et sa marge (`card p-5`) ; un message à la place d'une liste vide, `empty-note`
  (garde G23). Un échec de chargement reste `LoadError`.
- Logo : `layout/AppLogo`, même tracé que `../public/favicon.svg`.
- Exception voulue : `common/ImageLightbox`, table lumineuse en `bg-black` et `text-white`.

### Repères et classes de `main.css`

| Repère | Usage |
| --- | --- |
| `data-fab` | Bouton flottant : le `scroll-padding` lui réserve sa place ; il s'efface pendant une sélection de lots |
| `data-save-bar` | Barre fixe d'enregistrement |
| `data-selection-bar` | Barre de sélection de lots, à placer **hors d'`ElTabs`**, dont le contenu rogne et casse `sticky` |
| `--sticky-top` | Hauteur sous laquelle colle un en-tête ; aucun ancêtre en `overflow: hidden`, prendre `overflow-clip` |
| `field-btn` | Bouton collé à un champ : bordure du champ au lieu de l'ombre (`ScanButton` la porte d'office) |
| `row-action` | Action d'une ligne (modifier, « ⋮ ») : 32 px à la souris, 44 px au toucher |
| `tabs-wrap` | Onglets nombreux, qui passent à la ligne sous `sm` (U-064) |

- Le contenu d'`AppLayout` laisse `pb-28` sous `lg` pour la barre d'onglets fixe.

## 9. Accessibilité

- Un `aria-label` sur tout bouton sans texte, `aria-hidden` sur son icône `pi pi-*`, un `alt` sur toute image, un
  `label for` relié à chaque champ (`useId()`).
- Un nom accessible commence par le texte visible et nomme l'objet d'un bouton répété (« Simuler : Livres », U-048).
- **Cibles** : 44 px au toucher, 24 px à la souris. Le bloc `@media (pointer: coarse)` de `main.css` règle Element Plus.
  Un lien d'action est un `common/TextLink` (page, adresse ou bouton), un retour en haut de page un `common/BackLink` :
  la zone est comprise ; `inline` pour un lien au milieu d'une phrase (garde G21).
  Une cible maison prend `pointer-coarse:size-11` ou `pointer-coarse:min-h-11`, jamais un agrandissement sous `md`
  seul : une tablette en paysage est tactile. Champ, sélecteur et bouton d'une même rangée ont la même hauteur.
- **Contrastes** : un couple de jetons ajouté se déclare dans `../tests/contrast-pairs.json` (garde G10).
- **Annonces** : un résultat affiché sans être dit (nombre de résultats, rapport) passe par `useAnnounce` (U-028). La
  région `AnnounceRegion` est dans `AppLayout` et `PublicLayout`, pas dans `AuthShell`.
- **Focus** : après le retrait d'un élément de liste, `focusItem` (`lib/focus.ts`) le place sur le suivant (U-032).
- **Titres** : un `h2` par panneau. Une carte montrée dans un onglet de la fiche (`bare`) garde le sien en `sr-only`
  (U-046).
- **Mouvement** : `main.css` coupe transitions (0 s, jamais 0,01 ms, U-076) et animations sous `prefers-reduced-motion`.
  En JavaScript (défilement, graphiques, graphe), interroger `prefersReducedMotion()` (U-057).
- **Dessins** : un graphique a son résumé et ses valeurs dans un tableau replié (U-037) ; les fiches du graphe
  sont des boutons, et la liste `GraphNodeList` donne tous les nœuds, repliés compris (U-033).

## 10. Langues

- `const { t } = useI18n()`, et la même clé dans toutes les langues : le compilateur et `i18n.test.ts` l'exigent. Le
  français est la référence typée. Hors composant : `i18n.global.t`.
- Une liste d'options ou un libellé qui dépend de la langue est un `computed`. Ne pas nommer `t` une variable de boucle.
- **Deux-points** : « libellé : valeur » s'écrit par `common.labelled`, un libellé seul par `common.colon`, ou
  `labelled()` (`lib/labelled.ts`) hors d'un composant. L'espace qui les précède est propre au français (Q-061).
- **Compte variable** : deux formes, `"{n} image | {n} images"`, et le nombre en dernier argument de `t`. Jamais
  « image(s) ».
- `useLang()` donne `lang` et `setLang`. Dates et nombres : `toLocale…(lang.value)`.
- Seul le français est dans le chargement initial (Q-032). `setLang` est **asynchrone** : la langue change une fois le
  catalogue chargé. `main.ts` monte l'application après `langReady`.
- Ajouter une langue : `docs/conception.md`, section « Langues ».

## 11. Domaines fonctionnels

### Catalogue et fiche d'un item

- Un item dans une liste est un `item/ItemLine` : vignette, titre, type **dessous**, puis les détails de la page en slot
  (garde G20). Dans un tableau, où la vignette a sa colonne, `item/ItemTitle` tient titre et type dans un seul lien.
- L'URL du catalogue reprend les paramètres de `GET /items` (`lib/itemSearch.ts`). `UnlistedToggle` montre les types
  masqués par défaut (`x-unlisted`), dans la seule liste sans recherche ni filtre.
- Les relations de la fiche sont paginées par l'API (100 par page). L'appartenance (« tome 3 de… ») se lit à part, par
  `part_of=true` (Q-022), et se déduit de `x-completeness` et `x-sort`.
- Onglets : Relations, Dans vos collections, Images (s'il y en a), Avis (si le type les ouvre), Actualités, Historique.
- `ItemHistoryCard` montre les versions et leurs différences (`lib/history.ts`), et permet de revenir à l'une d'elles.
- L'ancienne adresse d'une fiche fusionnée mène à la fiche gardée (`mergedInto`).
- `ItemEditDialog` signale les doublons (`x-identifier`) au premier clic, enregistre au second ; en mode `propose`, il
  envoie une proposition. Fusion et charge des propositions : `lib/proposals.ts`. `ProposalGraph`
  (`lib/proposalGraph.ts`) montre une proposition de plusieurs relations dans `GraphCanvas`.

### Collections, lots, prêts et cadeaux

- `ItemSearchPicker` est la brique de choix d'un item (radios natives, scanner, annonce des résultats).
- Dialogues d'un lot : passer par `LotDialogs` (`open(kind, lot, gift?)`, `decline`). Aides : `lib/lots.ts`.
- `LotTargetPicker` choisit le lot qui reçoit les exemplaires quand l'item est déjà dans la collection.
- Ajout groupé : `BatchAddDialog` et `lib/batch.ts` (plage « 1-12, 15 » lue par `parseRanks`). Les items déjà possédés
  sont signalés et décochés ; à la fin d'un import (`preselect` faux), rien n'est coché d'avance, sauf dans une
  collection qui choisit ses types.
- Regroupement par parent : `CollectionGroups`, page et groupes ouverts dans l'URL. Les lots d'un groupe se chargent à
  l'ouverture. `GroupMissing` n'apparaît que dans sa propre collection.
- `CollectionItemList` en `nested` rend des lignes `LotCard`, sans tableau ; un attribut non déclaré lui est transmis.
- Prêts (`x-lendable`) et cadeaux (`x-reservable`) : `lib/loans.ts`, `lib/gifts.ts`, page `/loans` à quatre onglets.
  Une réservation ne se montre **jamais** au propriétaire de la liste.

### Import depuis les sources externes

- Étapes : recherche, sélection, simulation, import (`views/admin/ExternalImportView`). Un membre envoie une
  proposition.
- `lib/externalPlan.ts` lit l'aperçu. Le `role` d'un nœud est le vocabulaire du connecteur, jamais un ItemType.
- Changer l'œuvre d'une édition ou l'univers refait l'aperçu et garde les choix (`usePlacements`, `keepSelection`).
- Une correction passe par `DynamicForm` et part dans `overrides`.
- Simulation réussie : `ExternalOverview` montre l'import depuis l'item d'où l'on en voit le plus (`overviewRoot`).
  `ExternalPlanGraph`, commun aux deux cas, porte le graphe et la correction d'une fiche.
- Simulation refusée : `ExternalIssues` dit chaque cause dans la langue du lecteur (`useFieldErrors`, à défaut le message
  du serveur) et la montre dans `GraphCanvas` (`marks`). `lib/externalIssues.ts` rattache les id du rapport aux nœuds ;
  les relations d'un item nouveau refusé ne comptent pas comme des erreurs à part.
- Textes propres à un connecteur : `admin.external.connectors.<id>.*`.
- Changer de source demande confirmation si un travail serait perdu (U-060).

### Partage, amis et visiteurs

- Pages publiques : `/u/:username`, `/c/:id`, `/share`, `/welcome`, `/legal/…`, `/report`. `PublicCollectionPage` est en
  lecture seule et reçoit ses chargeurs en props.
- Champs cachés d'une collection : `null` pour le défaut du type (`x-private`), ou une liste propre.
- `/friend` ouvre un lien d'ami ; la page demande une connexion et y revient.

### Avis, modération et signalements

- Le Markdown d'un membre est rendu par markdown-it sans HTML brut, puis DOMPurify en liste blanche (`lib/markdown.ts`).
  **Le seul `v-html` du projet est dans `review/MarkdownBody.vue`** (S-014, garde G7). Sa prop `document` sert aux
  textes légaux d'un admin.
- Sections d'avis et d'articles : les importer de `review/lazy.ts`, pour garder markdown-it hors de la fiche (Q-021).
- « Bloquer » ne s'affiche que si la réponse nomme l'auteur : sur un avis anonyme, bloquer permettrait de retrouver
  son auteur. Un contenu anonyme se signale (S-008).
- Un profil se signale par son nom d'utilisateur, jamais par un identifiant de compte.
- Masquer demande un fondement et un motif (`askHide`), montrés à l'auteur sur `/decision/:kind/:id`, d'où il conteste.
  Le modérateur qui a masqué ne traite pas la contestation, sauf un admin.
- `/report` est ouvert à toute personne. `lib/pow.ts` résout le défi anti-robot par WebCrypto, donc en HTTPS ou sur
  `localhost`.
- La cloche ajoute aux non lues les propositions à relire (admins et contributeurs) et ce qui attend un modérateur. Les
  deux cloches partagent une requête.

### Textes légaux et compte

- Pages `/legal/notice|terms|privacy|sources` (`lib/legal.ts`) ; `LegalFooter` est dans les trois coquilles.
- La politique de confidentialité est suivie de `StorageList`, tirée du registre des stockages.
- « Sources et licences » lit `/third-party-licenses.json`, produit par `npm run build` : absent en développement.
- `MyDataCard` exporte les données et supprime le compte. Avec `leaving`, elle sert aussi à qui refuse les conditions
  (S-026). `auth.deleteAccount` purge l'appareil.
- Un lien d'invitation ou de réinitialisation ne se montre qu'une fois (`OneTimeLinkDialog`).

### Statistiques

- `StatsChart` dessine par ECharts, en SVG, avec les jetons `--c-*`. Ne **jamais** l'importer de façon statique depuis
  une vue chargée au démarrage : ECharts pèse environ 190 ko compressé. Passer par `defineAsyncComponent`.

### Graphe d'un item

- `lib/graphLayout.ts` place tout, sans DOM : une colonne par profondeur (parents à gauche, enfants à droite), un
  panneau par relation et par item de rattachement. Les tailles des fiches y sont fixées : changer celle de
  `GraphCard` se fait là.
- Un item n'a qu'une fiche, rangée de préférence par une relation `x-completeness` ; ses autres relations sont en
  pointillés, et le détail du nœud les dit toutes en mots.
- Le déplacement est le défilement du navigateur (`useZoomCanvas`) : le focus amène une fiche dans la vue sans code.

## 12. Images, scanner et lecture de texte

- **Envoi** (`ImageGalleryField`) : réduction à 2 000 px et réencodage en JPEG des formats hors `UPLOAD_TYPES`
  (`lib/images.ts`), contrôles de `x-image-categories` par `checkImage` et `useImageVerdict`. Un envoi en échec se
  reprend par « Réessayer » (U-018).
- **Photo** : `CameraCaptureDialog` et `useCamera` ; `ImageCapture.takePhoto`, sinon l'image de la vidéo, sinon
  l'appareil photo du téléphone.
- **Recadrage** (`ImageCropDialog`) : étape « Redresser » (`PerspectiveEditor`, `lib/perspective.ts`, d'office pour une
  photo), puis cadre au ratio de la catégorie. Il est aussi proposé à la place d'un refus `strict`. Recadrer une image
  déjà envoyée ajoute une nouvelle image.
- **Vignettes** : une image de liste ou de galerie passe par `thumbUrl` (`lib/uploads.ts`, seul à connaître
  l'adresse des envois et la largeur servie) ; l'original reste à la visionneuse et à la grande couverture d'une fiche
  (Q-042).
- **Visionneuse** (`ImageLightbox`) : tout déclencheur porte l'`aria-label` `common.enlarge`. L'image ne sort jamais de
  l'écran (`lib/lightbox.ts`).
- **Codes-barres** (`lib/barcode.ts`) : détecteur natif s'il lit l'EAN-13, sinon zxing en wasm servi par l'application.
  Un code 1D est confirmé par deux lectures. `ScanButton` ouvre le scanner ; les codes se cherchent par `search`.
- **Page `/scan`** : codes lus gardés pour la session de l'onglet, effacés à la déconnexion (U-030). `identifierPrefill`
  remplit les propriétés `x-identifier` dont le `pattern` accepte le code.
- **Lecture de texte** (`lib/ocr.ts`, `lib/textImage.ts`, `TextScanDialog`) : tesseract.js, son worker, ses cœurs et ses
  modèles sont servis par l'application sous `assets/ocr/<empreinte>/`, hors du précache et sans stockage. Modèle de
  chaque langue : `OCR_MODELS` (`i18n/langs.ts`). **La photo ne quitte pas l'appareil.** Le texte est relu avant d'être
  inséré, ou envoyé au champ `x-third-party` du type.

## 13. Hors ligne et application installable

- `pwa.ts` et `VitePWA` (`vite.config.ts`) : le service worker garde l'application seule, **aucune réponse de l'API**.
  La mise à jour est proposée, jamais imposée. nginx sert `sw.js` et le manifeste en `no-cache`.
- `missingFile.ts` : un fichier hors du précache peut avoir disparu du serveur après un déploiement. L'application
  propose alors de recharger ; elle active d'abord le nouveau service worker, l'ancien resservirait l'ancienne page.
  Sans réponse du serveur, elle dit « Serveur injoignable ».
- La copie de `GET /me/offline` vit dans IndexedDB (`stores/offline.ts`, `lib/offlineDb.ts`), pour le membre qui l'a
  demandée (`offline_copy` du compte, `OfflineCopyCard` ; C-029). `AppLayout` suit ce réglage par `offline.follow`.
  Elle s'efface à la déconnexion et quand le serveur ferme la session, pas sur une coupure de réseau. La copie d'un
  autre compte est ignorée et effacée (S-012).
- **Toute écriture dans la copie prend `offlineGuard()` avant de se préparer et le redemande avant de se faire** : un
  effacement entre-temps l'annule (S-038).
- La recherche hors ligne ignore les accents et lit un ISBN avec ou sans tirets (`lib/offlineSearch.ts`).
- Couvertures : vignettes `?w=240` dans Cache Storage, plafond réglable, les moins récemment vues partent d'abord
  (`lib/offlineCovers.ts`).

## 14. Stockage et vie privée

- `lib/storage.ts` est le **registre** de tout ce que l'application garde dans le navigateur, avec le motif d'exemption
  de consentement et la durée. La politique de confidentialité le publie. Obligations :
  [docs/cadre-legal.md](../docs/cadre-legal.md) § 2.1.
- Lire et écrire par `readStored`, `writeStored` et `removeStored`, qui absorbent un stockage indisponible. Un nouveau
  stockage se déclare d'abord dans le registre (garde G13).
- Aucun cookie écrit par le script, aucune ressource tierce : polices, wasm et modèles viennent de l'application (la CSP
  l'impose, garde G14 côté serveur).

## 15. Tests et gardes

La politique commune est dans [docs/tests.md](../docs/tests.md).

### Écrire un test

- Vue ou composant : un test de montage (rendu nominal, une interaction, un cas d'erreur). Fonction de `lib/` : ses cas.
  Un composant remplacé par un bouchon dans le test de son parent n'est pas testé : il lui faut le sien.
- Un bug corrigé a son test, écrit avant le correctif et vu en échec.
- Seule frontière simulée : `api/client.ts`, plus ce que jsdom n'a pas (presse-papiers, caméra, `indexedDB`, canvas).
- Monter avec `global.plugins: [ElementPlus]` ; `../tests/setup.ts` ajoute vue-i18n et charge toutes les langues. Les
  tests tournent en français ; passer en anglais : `await useLang().setLang("en")`.
- Session : `openSession`, puis `closeSession` ; l'état du module survit d'un test à l'autre. La sortie vers `/login` se
  vérifie en espionnant `navigation.toLogin`, car jsdom ne navigue pas.
- Confirmation : `answerConfirm(ok)` (`../tests/messageBox.ts`), puis `vi.waitFor` : la promesse de la boîte se résout
  après sa transition de sortie.
- Accessibilité : `await expectAccessible(wrapper, "Sujet")` (`../tests/a11y.ts`) ; passer `document.body` pour un
  contenu téléporté. Les règles de mise en page sont coupées, jsdom ne les mesure pas. Tout composant touché gagne un
  appel.
- Les 60 schémas des paquets sont dans `../tests/fixtures/seed-schemas.json`. Les régénérer quand un paquet change,
  depuis `web/` :

```bash
node scripts/seed-fixtures.mjs tests/fixtures/seed-schemas.json \
  ../server/internal/domains/packages/{collections,common,tv,video,books,music,games}.json
npx prettier --write tests/fixtures/seed-schemas.json
```

### Pièges

- `Array.prototype.at` n'est pas dans la cible TypeScript : `.slice(-1)[0]`.
- `beforeEach(() => mock.mockReset())` sans accolades renvoie le mock, que Vitest appelle comme nettoyage.
- La recherche différée d'`ElAutocomplete` (300 ms) survit au démontage et atteint le test suivant.
- `setValue` déclenche aussi `change`.
- Un bouchon par nom ne remplace pas un composant `defineAsyncComponent` : son `import()` survit au fichier (« Vite
  module runner has been closed »). Remplacer le module qui l'exporte : `vi.mock("@/components/review/lazy")`.
- @vue/test-utils remplace les transitions : `after-enter` et `show` n'arrivent jamais sans
  `stubs: { transition: false }`.
- Une prop nommée `ariaLabel` n'est pas remplie par `aria-label` aux yeux de vue-tsc : la nommer autrement (`label`).
- jsdom n'a pas `crypto.subtle` : `lib/pow.test.ts` tourne dans l'environnement node.
- Vitest rend vide un CSS importé, même en `?raw` ; `test.css.include` laisse passer `main.css` pour G10.

### Couverture

- Planchers dans `../scripts/coverage-floors.mjs`, en instructions / branches / fonctions / lignes : ensemble
  88 / 87 / 81 / 89 %, `src/lib/**` 96 / 91 / 96 / 96 %. Ils ne baissent pas sans décision du mainteneur.
- `npm run test:coverage` les vérifie, puis lance le cliquet : une mesure qui dépasse son plancher de 2 points échoue.
  Le relever à l'entier sous la mesure, dans le même commit (Q-027).
- Le fournisseur est **istanbul** : v8 compte pour zéro les fichiers qu'aucun test ne charge.

### Gardes

Les gardes de `conventions.test.ts` tournent avec les autres tests. Leurs listes d'exceptions sont dans `../tests/`. Une
entrée inutile ou sans raison fait échouer le garde ; en ajouter une est une décision du mainteneur.

| Garde | Règle | Liste |
| --- | --- | --- |
| G5 | Tout `.vue` de `views/` et `components/` est importé par un `*.test.ts` | `untested.json` : composants sans logique, rendus par le test du parent qu'ils nomment |
| G6 | Aucun `.vue` au-dessus de 400 lignes | `oversized.json` |
| G7 | `v-html`, `axios`, clés `x-*`, noms et UUID des paquets aux seuls endroits prévus | `single-points.json` |
| G8 | La fixture des schémas correspond aux paquets | `fixtures-missing.json` |
| G9 | Un `ElTable` qui choisit une ligne porte un `RouterLink` | `row-selection.json` |
| G10 | Contrastes dans les deux thèmes : 4,5:1 pour un texte, 3:1 pour un graphique ou un contour | `contrast-pairs.json` |
| G11 | Un `.vue` qui appelle `usePagination` contient une `ElPagination` | `pagination.json` |
| G12 | Aucun `text-[Npx]` sous 11 px hors d'une icône ; 12 px pour du contenu, 11 px pour une étiquette en capitales | aucune |
| G13 | Tout stockage passe par le registre ; `offlineDb.ts` et `offlineCovers.ts` y prennent leurs noms | aucune |
| G18 | Un dialogue de saisie porte `:before-close` | aucune |
| G19 | Un formulaire de page avec une zone de texte appelle `useLeaveGuard` | aucune |
| G20 | Une `ItemCover` va avec `ItemLine` ou `ItemTitle` | `item-lines.json` |
| G21 | Un lien à la couleur des liens passe par `TextLink` ou `BackLink` | aucune |
| G22 | Pastilles par `AppBadge`, petites capitales par `label-caps` | `labels.json` |
| G23 | Cartes par `card`, listes vides par `empty-note` | aucune |
| G24 | Une liste déroulante (`v-for`) passe par `ChoiceSelect` | aucune |
| Watch | Plusieurs sources d'un `watch` passent en tableau (C-036) | aucune |
| Deux-points | « libellé : valeur » vient du catalogue (Q-061) | aucune |
| Listes entières | `per_page: 100` seulement dans `lib/fetchAll.ts` (Q-058) | aucune |
| Node | Même version majeure dans `Dockerfile`, `@types/node` et le Node des tests (C-011) | aucune |
| Playwright | `@playwright/test` à la version du Chromium de nixpkgs | aucune |
| Imports | Rien hors de `web/`, seul contexte de l'image du front ; `import.meta.glob` n'est pas contrôlé | aucune |

Violations connues d'axe-core : `../tests/a11y-known.json`, liste qui ne fait que diminuer.

## 16. Contrôles dans un navigateur

À lancer dès qu'une vue, un composant ou `main.css` change. Depuis `web/` :

```bash
nix develop .#e2e -c npm run e2e
CAPTURES=avant nix develop .#e2e -c npm run e2e:captures   # images dans e2e/captures/avant/
```

- `e2e/stack.sh` lance une pile jetable : PostgreSQL 55440, serveur 18080 avec le rôle `colec_app` comme en production
  (S-021), `vite preview` 4180 sous la CSP de production (`scripts/preview-csp.mjs`).
- `layout.spec.ts` contrôle sa liste `PAGES` en `mobile` (375 px), `tablette` (768 px) et `bureau` (1 280 px) :
  défilement en largeur, taille des cibles, rien sous une barre fixe, aucune cible rognée, textes lus en entier.
  axe-core tourne en `mobile` et `bureau`. Une page s'ajoute à `PAGES` ; elle peut ouvrir un dialogue (`ouvrir`) et ne
  mesurer que lui (`racine`).
- `parcours.spec.ts` suit un membre de l'inscription à la suppression de son compte, et un visiteur qui signale.
- `donnees.setup.ts` crée par l'API ce que le seed n'a pas. Écarts connus : `e2e/connus.json`.
- Se connecter par `connecter(page, compte)` à chaque contrôle : le cookie de session ne sert qu'une fois.

Pièges :

- Chromium vient de nixpkgs, jamais de `npx playwright install`. Il n'a pas le « headless shell », d'où
  `channel: "chromium"`.
- Sans `gracefulShutdown`, Playwright tue la pile par SIGKILL et PostgreSQL survit en gardant son port.
- `pgrep postgres` montre aussi les conteneurs Docker : ne jamais les arrêter.
- La fonction passée à `page.evaluate` est sérialisée : rien d'importé, tout dedans.
- Les deux workers se partagent la pile : une première page peut attendre ses données plus de 5 s. Attendre le `h1` 15
  s, jamais moins.
- Un projet TypeScript référencé (`tsconfig.e2e.json`) ne peut pas être en `noEmit` : ses déclarations vont dans
  `node_modules/.tmp`.

## 17. Construction, dépendances et avis de sécurité

### Budget du bundle

- `npm run budget`, après `npm run build` : chargement initial ≤ 265 KiB gzip, précache ≤ 3 000 KiB, fiche d'un item
  sans markdown-it.
- Hors du précache : ce que liste `scripts/precache-ignores.mjs` (statistiques, graphe, avis et articles, recadrage,
  import externe, lecture de texte, éditeur de types, police SVG). Le budget échoue si l'un d'eux est renommé ou
  revient. Une page lourde qui ne sert pas hors ligne s'y ajoute.

### Installation

- En CI et dans l'image : `npm ci --ignore-scripts` (S-030, garde `TestSupplyChainPinsAndScripts` côté serveur). Aucun
  script d'installation ne s'exécute. Celui de `tesseract.js` n'affiche qu'un message, `fsevents` ne sert que sous
  macOS ; une dépendance qui aurait besoin du sien se construit autrement.
- La CI vérifie aussi les signatures et attestations du registre (`npm audit signatures`).
- `tesseract.js-core` 7.0.0 est publié par le mainteneur de la 6.1.2 et de `tesseract.js` 7.0.0. Son étiquette `latest`,
  restée sur 6.1.2, est un oubli de publication, pas un signe de compromission (vérifié le 2026-12-22).

### Versions liées

- `vitest` et `@vitest/coverage-istanbul` montent ensemble.
- `@playwright/test` suit nixpkgs : une montée change les deux. Node monte aux trois endroits du garde.
- `vue-tsc` est **épinglé en 3.3.13** : la 3.3.14 refuse du code valide (`ArticleSection.vue`, `auth.isAuthenticated`
  dans un gabarit, TS2339). À réessayer à chaque audit, sans toucher au code pour la contourner.

### Avis acceptés

La CI lance `npm audit --audit-level=high`. Un avis sous ce seuil, sans correctif publié, est accepté quand il ne touche
que l'outillage. **Aucun avis ouvert au 2026-12-31.**

- Quand un paquet garde une dépendance vulnérable dont le correctif existe, `overrides` (`package.json`) impose la
  version corrigée. Une entrée se retire dès que le paquet qui la demande a suivi :

  | Imposé | Avis corrigés | Demandé par |
  | --- | --- | --- |
  | `glob` ≥ 15.0.14 | GHSA-3g3m-2fjr-6pw4, GHSA-qxr8-q827-836c, GHSA-ph72-6qx5-m2gq, GHSA-w4g8-mp59-hhc3 | js-beautify (de @vue/test-utils), workbox-build (de vite-plugin-pwa) |
  | `minimatch` ≥ 11.0.8, pour editorconfig seul | GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4 | editorconfig (de js-beautify) |

- Jamais `minimatch` pour tous les paquets : `filelist` a besoin de la 5, dont l'interface diffère.
- Sous `NODE_ENV=production`, `npm audit` ne regarde pas l'outillage et répond « 0 » : ajouter `--include=dev`.
  `npm install` et `npm ci` retirent alors l'outillage de `node_modules` : même option.
- Avis retirés par GitHub : deepmerge ≤ 4.3.1 (faible, GHSA-gcqx-w48m-w2h4) et picomatch ≤ 4.0.7 (élevé,
  GHSA-fc5q-39xc-vjpf, ReDoS, hors du bundle). Le mainteneur a accepté le risque du second le 2026-11-18 : republié, il
  reste accepté. Mettre picomatch à jour dès qu'une version corrigée paraît.
- À réévaluer à chaque audit. `npm audit fix` est permis ; **jamais `npm audit fix --force`**, qui rétrograde
  vite-plugin-pwa et @vue/test-utils (essayé à blanc le 2026-12-22).

## 18. Avant de finir

```bash
nix develop -c npm run lint            # lint:fix pour corriger
nix develop -c npm run format:check    # format pour réécrire
nix develop -c npm run type-check
nix develop -c npm run test:coverage   # npm test pendant le développement
nix develop -c npm run build
nix develop -c npm run budget
nix develop -c npm audit --audit-level=high --include=dev
nix develop -c npm run lint:openapi    # si api/openapi.yaml a changé
```

S'y ajoutent les contrôles dans un navigateur (§ 16) si l'affichage a changé.
