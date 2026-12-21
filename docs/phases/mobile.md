# Phase 5 — Mobile : appareil photo et scanner : conception

Raffinage du 2026-10-25, branche `phase5-mobile`, un commit par lot. Les lots et leurs cases à cocher sont dans
[`docs/conception.md`](../conception.md) § 8, Phase 5 ; ce document porte les cas d'usage, les décisions et les détails techniques.

## Décisions du mainteneur

| Sujet            | Décision |
| ---------------- | -------- |
| Support          | **L'application installable (PWA) existante**, pas d'application native : l'appareil photo et le scanner passent par les API du navigateur (`<input capture>`, `getUserMedia`, `BarcodeDetector`). Rien à publier sur un store, une seule base de code. |
| Recadrage        | **cropperjs 2** (MIT, composants web, gestes tactiles) ; cadre contraint au ratio de la catégorie (`x-image-categories`), rotation par quarts de tour, image déplaçable et zoomable. Correction de perspective en amont (M4, JavaScript pur). |
| Prise de vue     | **Dans l'application** (`getUserMedia` + `ImageCapture.takePhoto` quand il existe) plutôt que `<input capture>` : sur Android, ce dernier peut n'ouvrir que le gestionnaire de fichiers (retour v0.4.0). L'appareil du téléphone reste proposé en repli. |
| Images en grand  | Visionneuse **maison** (`ImageLightbox` : zoom borné, balayage, rotation, clavier), après un essai d'`ElImageViewer` abandonné aux retours v0.4.0 (barre héritant du thème sombre, déplacement non borné). |
| Lecture des codes | **`BarcodeDetector` natif** quand le navigateur l'offre (Chrome Android), sinon le ponyfill **barcode-detector** (MIT) sur **zxing-wasm** (MIT). Le `.wasm` (≈ 0,9 Mo) est servi par l'application elle-même (jamais depuis un CDN) et précaché par le service worker : le scanner marche aussi hors ligne. |
| Taille des photos | Réduites dans le navigateur à **2000 px** de côté (JPEG qualité 0,9 ; le PNG garde sa transparence) : une couverture n'a pas besoin de 12 Mpx, et `MAX_UPLOAD_SIZE` (10 Mo) n'est plus atteint. |
| Où scanner       | Partout où l'on saisit ou cherche un code : recherche du catalogue, ajout à une collection, consultation hors ligne, champ `x-identifier` d'un formulaire, recherche d'éditions dans les sources externes ; plus une page « Scanner » dédiée au geste « je suis en boutique, est-ce que je l'ai déjà ? ». |
| HTTPS            | L'accès à l'appareil photo exige un **contexte sécurisé** (HTTPS, ou `localhost` en développement) : déjà requis par l'application installable ([README](../../README.md) « Mise en production »). |

## État de départ

- `ImageGalleryField` (widget `image-gallery`) : un `<input type="file">` par catégorie ; sur mobile le navigateur
  propose déjà l'appareil photo, mais la photo part telle quelle (plusieurs Mo, cadrage approximatif) et une catégorie
  `strict` la **refuse** si le ratio ne colle pas.
- Les identifiants scannables sont stockés **en chiffres seuls** : `isbn` (`^97[89][0-9]{10}$`), `ean` et `barcode`
  (`^[0-9]{8,14}$`), tous `x-identifier`. La recherche plein texte de `GET /items` (`search`) indexe ces chaînes :
  un code scanné la trouve tel quel, sans nouvel endpoint ; la recherche hors ligne (`lib/offlineSearch.ts`) aussi.
- `POST /items/duplicates` signale un item du même type portant déjà l'identifiant (P4-3b) : utile après un scan à la
  création.
- Les sources externes cherchent une édition par ISBN (BnF) ou code-barres (MusicBrainz) : `ExternalEditionSearch`,
  mode « code ».

## Cas d'usage

| Cas | Lot | Détail |
| --- | --- | ------ |
| Photographier une couverture et la recadrer | **M1** | Tuile « Photo » (écrans tactiles, `capture="environment"`) → dialogue de recadrage au ratio de la catégorie → réduction → envoi. Un fichier hors format n'est plus refusé : le recadrage est proposé. |
| Chercher un item du catalogue par son code | **M2** | Bouton scanner dans la barre de recherche du catalogue (`?search=<code>`), dans le dialogue d'ajout à une collection et dans la consultation hors ligne. |
| Enregistrer un code à la création d'un item | **M2** | Bouton scanner dans tout champ `x-identifier` de `DynamicForm` (création, modification, proposition, correction d'un nœud externe). Les doublons restent signalés. |
| Importer depuis les sources externes par le code | **M2** | Bouton scanner dans `ExternalEditionSearch` (mode code : ISBN ou code-barres selon le connecteur). |
| Redresser une couverture photographiée de biais | **M4** | Étape « Redresser » avant le recadrage : bords détectés automatiquement (fond contrasté), quatre coins ajustables, homographie en JavaScript pur (pas d'OpenCV). D'office pour une photo, sur demande pour un fichier. |
| Photographier l'état d'un exemplaire | **M5** | Propriété `photos` (galerie, catégorie `condition`, ratio 3/4) du type de collection « Possession » (paquet `collections` v3) ; vignettes dans la liste d'une collection, la fiche d'un item et les pages publiques. |
| « Est-ce que je l'ai déjà ? » | **M3** | Page `/scan` : caméra permanente, chaque code lu interroge le catalogue ; résultat avec « Dans N de mes collections », ouverture de la fiche, ajout à une collection ; sinon raccourcis vers les sources externes (code prérempli) ou la création. Mode continu : les codes lus s'empilent dans une liste pour inventorier une pile de livres. |
| Remplir la 4ᵉ de couverture d'un tome en la photographiant | **M6** | Bouton « Lire un texte » sur tout champ de texte multilingue → photo → cadrage de la zone de texte → lecture dans le navigateur (Tesseract.js) → texte relu puis inséré dans le champ ; champ « Quatrième de couverture » du Tome, hors de la licence du catalogue. Essai sur photos réelles et décisions : § M6. |

### Plus tard (tracés, non planifiés)

- **Recadrer une image déjà dans la galerie** (re-téléchargement puis nouvel envoi) : simple à ajouter sur M1.
- **OCR** : la lecture d'un texte de 4ᵉ de couverture est devenue le lot **M6** (essai et décisions du 2026-12-21,
  branche `lecture-de-texte`). Reste ici la lecture d'un titre sur la couverture ou la tranche pour préremplir la recherche quand il n'y a
  pas de code-barres (BD anciennes, vinyles), que l'essai ne rend pas prometteuse : les polices de titre sont mal lues.
- **QR code des liens de partage** (P4-2) affiché sur la page de partage, pour passer une collection d'un écran à
  l'autre (lib `qrcode`, MIT, ≈ 20 ko).
- **Scan d'étagère** : plusieurs codes dans une même image (`BarcodeDetector.detect` en rend déjà plusieurs) ;
  dépend du mode continu de M3.

## M1 — Photo de couverture et recadrage

- `lib/images.ts` : `imageSize`, `fitWithin`, `outputType` / `outputName`, `encodeImage` (canvas → Blob, fond blanc
  sous un JPEG), `shrinkIfNeeded` (photo gardée telle quelle mais réduite à `MAX_EDGE`).
- `components/common/ImageCropDialog.vue` : cropperjs instancié à l'ouverture (gabarit maison : pas de création de cadre
  par glissement, le fond déplace l'image ; huit poignées ; grille et croisée), cadre initial = plus grande zone de
  l'image au ratio, « Ajuster », rotation ±90°, « Sans recadrage », « Recadrer » (`$toCanvas()` à la résolution
  d'origine puis `encodeImage`). Le dialogue est `append-to-body` (il s'ouvre au-dessus du dialogue d'édition).
- `ImageGalleryField.vue` : tuile « Photo » quand `(pointer: coarse)` ; une photo passe toujours par le recadrage ;
  un fichier dont les contrôles bloquent (`strict`) ouvre le recadrage avec le motif, au lieu d'être refusé. Après
  recadrage, les contrôles sont rejoués (la taille minimale peut encore manquer) puis l'envoi a lieu.
- Pas de nouvelle extension `x-*` : tout vient de `x-image-categories` (ratio).

## M2 — Scanner de codes-barres

- `lib/barcode.ts` : `supportedFormats` (EAN-13, EAN-8, UPC-A, UPC-E, Code 128, Code 39, ITF, QR), `createDetector()`
  (natif si `BarcodeDetector` existe et sait lire l'EAN-13, sinon import dynamique du ponyfill avec le `.wasm` local
  via `prepareZXingModule({ overrides: { locateFile } })`), `normalizeCode` (UPC-A à 12 chiffres rendu tel quel ;
  le front ne reformate jamais un identifiant).
- `components/common/BarcodeScannerDialog.vue` : `getUserMedia` (caméra arrière, 1280 px), aperçu `<video playsinline>`,
  boucle de détection (`requestVideoFrameCallback` sinon toutes les 150 ms), lampe torche si la piste l'offre
  (`torch`), arrêt des pistes à la fermeture ; sans caméra ou accès refusé : repli sur un `<input capture>` et détection
  dans la photo. Émet `detected(code, format)` et se ferme (M3 ajoute le mode continu).
- `components/common/ScanButton.vue` : bouton icône `pi-barcode` qui ouvre le dialogue, utilisé par les points
  d'intégration ci-dessus. Visible partout (une webcam convient aussi) ; le dialogue explique quand rien n'est
  disponible.
- `vite.config.ts` : `**/*.wasm` précaché par Workbox (≈ 0,9 Mo, sous la limite par défaut de 2 Mio).
- nginx (`web/nginx-security-headers.conf`) : `Permissions-Policy: camera=(self)` (était `camera=()`, ce qui
  interdisait la caméra), CSP `script-src 'self' 'wasm-unsafe-eval'` (sans quoi Chrome refuse de compiler le wasm),
  `img-src blob:` déjà présent pour l'aperçu du recadrage ; `gzip_types application/wasm`.

## M3 — Page « Scanner »

- `views/ScanView.vue` (`/scan`, liens « Scanner » dans le menu latéral et la feuille « Plus ») : `BarcodeScannerDialog`
  en mode `continuous` ; chaque code lu devient une entrée (le plus récent en premier ; un code déjà lu remonte sans
  nouvelle requête) cherchée par `GET /items?search=<code>` puis, pour chaque item trouvé, `GET /items/{id}/collections`
  (« Dans N de mes collections » / « Dans aucune de mes collections »). Le dernier résultat s'affiche aussi sous
  l'aperçu de la caméra (slot par défaut du dialogue) : on enchaîne les codes sans quitter le scanner.
- Actions : ouvrir la fiche, « Ajouter à une collection » (`AddToCollectionDialog`, collections déjà présentes
  exclues) ; code inconnu : « Chercher dans les sources externes » (`/admin/external-import?code=…`, la recherche
  d'édition se lance d'office en mode code, `?connector=` facultatif) ou « Créer l'item » / « Proposer l'item »
  (`ItemEditDialog` avec `prefill-code` : au choix du type, les propriétés `x-identifier` de premier niveau dont le
  `pattern` accepte le code sont préremplies — `lib/barcode.ts` `identifierPrefill`, rien de métier).
- Après création ou proposition, le code est recherché à nouveau pour refléter le catalogue.

## M4 — Redressement de la perspective

- `lib/perspective.ts` (JavaScript pur, sans OpenCV ni WebAssembly supplémentaire, testé sur des images de synthèse) :
  `detectQuad` cherche sur une copie de 320 px l'objet le plus grand qui se distingue du fond (couleur médiane de la
  bordure, seuil d'Otsu sur l'écart RVB, plus grande composante connexe), prend les quatre coins extrêmes de son
  enveloppe convexe et valide la forme (convexe, côtés francs, ≥ 85 % de l'enveloppe, ≥ 70 % de remplissage) ; sinon
  null (fond uniforme, couverture pleine image, objet trop petit, disque). `homography` (huit équations, Gauss à pivot
  partiel) et `warpPerspective` (correspondance inverse, bilinéaire, blanc hors champ) redressent le quadrilatère vers
  un rectangle de la taille moyenne de ses côtés, borné à 2000 px (source ramenée à 2500 px).
- `components/common/PerspectiveEditor.vue` : aperçu + SVG par-dessus (polygone, quatre poignées déplaçables au
  pointeur ou aux flèches, 1 % par appui, 10 % avec Maj) ; « Détecter les bords », « Image entière », « Passer »,
  « Redresser » → fichier redressé rendu au dialogue.
- `ImageCropDialog.vue` : étape `straighten` avant `crop` (prop `straighten`, posée par `ImageGalleryField` pour une
  photo prise à l'instant) ; bouton « Redresser » dans la barre du recadrage pour un fichier ; le recadrage au ratio
  porte sur l'image redressée. Limites connues : le fond doit contraster avec la couverture et celle-ci ne doit pas
  toucher les bords du cadre ; sinon les coins se posent à la main.

## M5 — Photos de l'état d'un exemplaire

> Les photos d'exemplaire sont servies comme toutes les images : sans connexion, sous un nom non devinable (empreinte du
> contenu), mises en cache un an. Une adresse divulguée reste valable jusqu'à la purge de l'image, même si la collection
> repasse en privé (décision consignée dans `docs/conception.md` § 5, audit S-006).

- Paquet `collections` **v3** : le `CollectionType` « Possession » (`Ownership`) gagne `photos` (`image-gallery`,
  catégorie `condition`, ratio 3/4, sans contrôle de tolérance : cadre 3/4 au recadrage, photo libre sinon), libellés
  fr / en, en dernier dans `x-order`. Mise à jour par fusion (page « Domaines » ou `install-domain collections`) : les
  instances modifiées localement gardent leurs champs, `photos` s'ajoute. Pas `x-private` : le propriétaire peut le
  cacher par collection (`hidden_fields`).
- Affichage : `lib/schema.ts` `galleryUrls(schema, attrs, key?)` ; `components/common/GalleryThumbs.vue` (vignettes
  `?w=240` cliquables, « +n ») dans `CollectionItemList` (colonne par galerie sur bureau, ligne de vignettes sur
  mobile ; donc aussi pages publiques et liens de partage) et `ItemCollectionsCard` (onglet « Dans vos collections »).
- Rien de métier : tout `CollectionType` portant une propriété `image-gallery` a le même rendu ; l'envoi d'images est
  déjà ouvert à tout compte connecté et la purge garde les images référencées par `collection_items`.

## Retours de la v0.4.0 (essais sur téléphone, 2026-10-31)

Branche `retours-mobile`, fusionnée dans `main` (v0.4.1). Quatre retours du mainteneur après une version de test sur Android.

- **Le sélecteur photo n'ouvrait que le gestionnaire de fichiers.** `<input type="file" capture="environment">` est
  laissé au navigateur, qui sur certains Android (application installée, permission caméra non déléguée) ignore `capture`.
  La tuile « Photo » ouvre désormais `components/common/CameraCaptureDialog.vue` : caméra arrière dans la page
  (`composables/useCamera.ts`, partagé avec le scanner : démarrage, lampe torche, arrêt), « Prendre la photo » via
  `ImageCapture.takePhoto()` (pleine résolution, Chrome Android) sinon l'image vidéo courante (`lib/images.ts`
  `frameOf`, aperçu demandé en 2048 × 1536) ; puis redressement et recadrage comme avant. Le bouton « Appareil photo du
  téléphone » garde l'ancien chemin (et c'est le seul quand `getUserMedia` manque ou que l'accès est refusé). La tuile
  « Ajouter » accepte `image/*` (Android propose alors ses photos) ; un format non accepté par le serveur mais décodable
  par le navigateur (HEIC sur iPhone, AVIF…) passe par le recadrage et ressort en JPEG (`UPLOAD_TYPES`, « Sans
  recadrage » réencode aussi).
- **Le doigt cache le coin dans l'outil de redressement.** Chaque coin a une zone de prise invisible 2,6 fois plus
  large que la poignée (plus grande elle aussi) et, pendant le déplacement, une **loupe** (128 px, grossissement ×3)
  montre le voisinage du coin avec le polygone et une croisée, dans l'angle supérieur gauche de la scène ou à droite
  quand le coin s'y trouve. Le point reste donc visible et précis sans déporter la poignée.
- **Tourner la photo avant de recadrer.** Les boutons de rotation par quarts de tour existaient à l'étape de recadrage
  ; ils sont ajoutés à l'étape de redressement : l'image est redessinée tournée (bitmap et aperçu remplacés) et les
  coins suivent (`lib/perspective.ts` `rotateQuad`), sans relancer la détection.
- **Voir les images en grand.** `components/common/ImageLightbox.vue` (ElImageViewer : zoom, rotation, précédente /
  suivante, fermeture au clic hors image) ouvert depuis la couverture de la fiche (toutes les images de la fiche, la
  couverture en premier), l'onglet « Images » (les images de la catégorie) et les vignettes `GalleryThumbs` (toute la
  galerie, « +n » ouvre la première image cachée). Dans le formulaire d'édition, le clic garde son rôle : choisir
  l'image par défaut.

### Seconde série (même jour)

- **Relations d'une fiche** : vignette de l'item lié (`ItemCover`, image par défaut sinon initiales) devant le libellé ;
  modifier et supprimer regroupés dans un menu « ⋮ » par ligne (deux boutons tenaient trop de place sur mobile), la
  flèche des sous-relations reste seule à côté.
- **Visionneuse** : la barre d'Element Plus héritait de nos variables sombres (boutons clairs à icônes claires) et rien ne
  bornait le déplacement. Remplacée par une visionneuse maison (`components/common/ImageLightbox.vue`, géométrie testée
  dans `lib/lightbox.ts`) : fond noir profond et commandes sombres dans les deux thèmes, pincer ou molette pour zoomer
  autour du point visé (×1 à ×6), double-tap ajusté / ×2,5, déplacement **borné** (les bords de l'image ne rentrent
  jamais dans l'écran ; une image qui tient reste centrée), balayage horizontal pour l'image voisine, rotation par
  quarts de tour, clavier (Échap, flèches, +, −, 0), compteur « 2 / 5 », fermeture au tap hors image.
- **Mes collections** : les cartes de la liste n'ont plus modifier / supprimer ; la page d'une collection gagne un menu
  « Plus » (`components/collection/CollectionMoreMenu.vue`) avec Exporter en JSON / CSV, Modifier la collection (nom,
  description) et Supprimer (confirmation, retour à la liste). En-tête : Partager + Plus (+ Ajouter sur bureau ; sur
  mobile le bouton d'ajout reste en bas de page). La place libérée sur les cartes va au nombre d'items, agrandi, à droite du
  titre avec son unité dessous.
- **Mode sombre oublié sur les pages publiques** (`/u/…`, `/c/…`, `/share/…`) : le thème n'était appliqué qu'au
  chargement du composable par la carte utilisateur, absente de la coquille publique. `main.ts` importe `useTheme` dès
  le démarrage ; et une bascule clair / sombre (`layout/ThemeToggle.vue`) rejoint le sélecteur de langue de l'en-tête
  public, pour les visiteurs sans compte.

## M6 — Lecture de texte (OCR)

Conçu le 2026-12-21 à la demande du mainteneur, après un essai sur ses photos ; décisions prises le même jour
(ci-dessous), branche `lecture-de-texte`. Ni route ni migration : la lecture se fait dans le navigateur, le paquet
`books` porte le nouveau champ.

### Cas d'usage

- Remplir un champ de texte multilingue en photographiant le texte imprimé, d'abord le texte d'une 4ᵉ de couverture
  dans le champ « Quatrième de couverture » d'un tome. Photo, cadrage de la zone, lecture dans le navigateur, texte
  relu et corrigé, puis inséré dans le champ ; rien n'est enregistré avant le bouton « Enregistrer » du formulaire.
- Hors du lot : le texte d'une carte à collectionner, faute de domaine des cartes (voir « Confirmé » ci-dessous), un
  titre lu sur la tranche pour préremplir la recherche (« Plus tard »), la lecture en continu dans l'aperçu de la
  caméra, les langues autres que celles de l'interface.

### Essai du 2026-12-21

Banc hors du dépôt (Node, tesseract.js 7.0.0, modèle français `best_int`), neuf photos prises au téléphone par le
mainteneur, texte exact rédigé pour chacune ; mesure : part des caractères faux sur le passage attendu (le texte en
trop est compté à part). Les photos ne sont pas versionnées (couvertures d'éditeurs).

| Photo | Photo entière | Zone cadrée | Zone cadrée, éclairage corrigé |
| ----- | ------------- | ----------- | ------------------------------ |
| Manga : texte noir sur papier clair, titre orange | 1,9 % | **1,4 %** | 8,1 % (titre perdu) |
| Le même, photo tournée d'un quart de tour | 83 % | **3,7 %** après rotation | — |
| BD : texte blanc sur fond rouge, titre manuscrit | 1,1 % | **0,5 %** | 0,7 % |
| Roman : texte noir sur blanc, photo encombrée (main, objets) | 1,6 %, et 64 % de texte en trop | **0,5 %** | — |
| Couverture rigide bleue : texte blanc, phrases en dorure | rien lu (confiance 95) | 1,6 % | **1,3 %** |
| Couverture rigide verte à dorures, de face | 16 % | **3,2 %** | 3,7 % |
| La même, photographiée de biais | 28 % | **1,6 %** | 1,9 % |
| Texte clair sur fond sombre, pleine lumière, photo bougée | 9,5 % | 4,2 % | **0,3 %** |
| Le même texte à l'ombre | 67 % | 38 % | **1,8 %** |

Photo entière : lecture automatique de la page (PSM 3), à pleine résolution. Zones cadrées : lecture d'un bloc de texte
(PSM 6), à la moitié de la pleine résolution, soit la taille d'une zone dans une photo réduite à 2000 px (M1) ; la
photo tournée, à pleine résolution. 1,5 % d'erreurs sur un résumé de 450 caractères, c'est environ 7 caractères à
corriger.

Constats, qui fixent la conception :

- **Cadrer est indispensable.** Une photo entière rend tout ce qui entoure le résumé (prix, crédits, ISBN) ou rien du
  tout, sans que la confiance baisse.
- **Lecture d'un bloc (PSM 6).** La lecture automatique de la page (PSM 3) saute des lignes entières en gardant une
  confiance élevée (image de synthèse penchée : 72 % du texte perdu, confiance 94). La confiance ne dit donc jamais
  qu'un texte est complet ; elle sert seulement à comparer deux lectures d'une même zone.
- **Correction d'éclairage.** Niveaux de gris, inversion quand le fond est sombre, division par une copie très floue de
  l'image (le fond devient uniforme), contraste étiré : le texte à l'ombre passe de 38 % à 1,8 %. L'inversion se
  décide sur la **médiane** de la luminosité, dominée par le fond : la moyenne, tirée vers le haut par les reflets,
  laissait la couverture verte de biais non inversée (57 % d'erreurs). La correction dégrade d'autres photos (titre
  orange effacé par le passage en gris) : on fait **deux lectures**, zone brute et zone corrigée, et l'on garde la plus
  confiante ; bon choix sur six photos sur sept (pas sur le manga, où le titre se perd).
- **Seuillage de Tesseract à proscrire** (`thresholding_method`) : Sauvola sauve le texte à l'ombre mais casse le reste
  (fond rouge : 0,9 % → 75 %) ; l'Otsu par tuiles casse tout.
- **Redresser n'apporte presque rien une fois la zone cadrée** (couverture de biais : 1,6 % → 1,3 %) : proposé à la
  demande, pas d'office. Une photo tournée, en revanche, se tourne avant la lecture (83 % → 3,7 %).
- **Taille.** Une zone à la moitié de la pleine résolution se lit aussi bien et deux à trois fois plus vite : 0,5 à
  1,6 s par lecture sur un PC. Le téléphone n'est pas mesuré.
- **Limites.** Dorures brillantes (« En l'cy5cice de Benjamiah ») : tenir le livre un peu de biais aide ; polices
  décoratives (« (Dé)rangée » lu « Ve) rangée ») ; majuscule accentuée perdue (« Édéfia » → « Edéfia ») ; « … » lu
  « . ». Le texte se relit toujours avant d'être gardé.
- **Poids** (gzip, premier usage en français) : cœur `tesseract-core-*-lstm.wasm.js` 1,4 Mo (le wasm encodé dans un
  script que charge le worker ; une seule variante selon le navigateur : SIMD détendu, SIMD ou sans), bibliothèque et
  worker 42 Ko, modèle français 691 Ko, soit ≈ 2,2 Mo. L'anglais pèse 2,9 Mo. Le modèle `4.0.0` lit pareil et pèse
  9 fois plus.

### Décisions du mainteneur (2026-12-21)

| Sujet | Décision |
| ----- | -------- |
| Champs qui portent le bouton | **Tous les champs `i18n-text`**, titres compris, pour laisser le choix aux membres. Pas d'extension `x-ocr`. |
| Résumé d'un tome | **Ajouté au Tome** (`Volume`) : `Novel`, `Manga`, `Comic`, `Film` et `Game` ont un `description`, mais le Tome n'avait qu'un titre et un sous-titre, alors que la 4ᵉ de couverture d'un manga ou d'une BD décrit le plus souvent un tome. Paquet `books` v10. |
| Licence du texte lu | **Un champ dédié au texte de l'éditeur** : `back_cover` (« Quatrième de couverture »), `i18n-text`, marqué comme appartenant à un tiers et donc hors de la licence du catalogue, comme les images (décision 11 de la [Phase 8](ouverture-publique.md) : une couverture n'appartient pas à l'envoyeur, un texte d'éditeur non plus). `description` reste le texte des membres, sous CC BY-SA. |
| Hors ligne | **Rien n'est chargé pour le hors-ligne** : le catalogue ne se modifie pas hors ligne. Les fichiers de lecture se chargent au premier usage et le cache HTTP du navigateur les garde, sans service worker ni stockage à déclarer. |

Options écartées : une extension `x-ocr` posée par les paquets sur les seuls résumés ; le résumé laissé à l'œuvre ; le
bouton sur `description` avec un simple rappel de licence, ou réservé aux champs privés d'un exemplaire ; un cache des
fichiers (Cache Storage) pour lire hors ligne.

**Confirmé le même jour** (propositions nées de ces décisions) :

- **Marqueur** : extension `x-third-party` (booléen, sur une propriété d'un ItemType) : « cette valeur appartient à un
  tiers ».
- **Rappel avant d'insérer ailleurs.** Le bouton étant aussi sur `description`, un texte d'éditeur peut y atterrir.
  Quand le type a un champ marqué `x-third-party` et que la lecture vise un autre champ, le dialogue le rappelle
  (« Texte d'un éditeur ? Il a sa place dans « Quatrième de couverture », hors de la licence du catalogue ») et propose
  de l'y insérer, sans rien bloquer.
- **Autres éditions** : le même champ sur l'édition vidéo (`VideoRelease`, dos d'un DVD) et l'édition de jeu
  (`GameRelease`, dos d'une boîte), paquets `video` v8 et `games` v7.
- **Cartes à collectionner** : aucun domaine des cartes n'existe encore. Quand il sera modélisé, le texte imprimé d'une
  carte sera un `i18n-text` marqué `x-third-party` : il aura le bouton et la mention sans rien ajouter. La lecture
  d'une carte (petit texte, reflets, symboles dans le texte) reste à essayer sur des photos de cartes.

### Conception

**Parcours.**

1. Bouton « Lire un texte » (icône, nom accessible qui nomme le champ) dans `I18nTextField`, donc sur tout champ
   `i18n-text`, à côté des onglets de langue : la langue de l'onglet choisit le modèle.
2. `common/TextScanDialog.vue` : photo par la caméra dans la page (`useCamera`, comme `CameraCaptureDialog`) ou un
   fichier, puis `ImageCropDialog` en cadre libre (sans catégorie, déjà permis) avec son propre texte (« Cadrez le
   texte à lire »), la rotation par quarts de tour et « Redresser » à la demande ; photo réduite à 2000 px
   (`lib/images.ts`).
3. Lecture : worker créé à l'ouverture, deux lectures en PSM 6 (zone brute, zone corrigée), la plus confiante gardée ;
   progression annoncée (`useAnnounce`), « Annuler » (`worker.terminate()`), worker arrêté à la fermeture (mémoire du
   téléphone).
4. Résultat : texte nettoyé dans une zone modifiable, « Voir l'autre lecture », puis « Remplacer » ou « Ajouter à la
   suite » ; fermeture confirmée par `useCloseGuard` quand le texte serait perdu.
5. La photo ne quitte pas l'appareil : ni envoyée, ni gardée. Seul le texte inséré rejoint le formulaire.

**Modules.**

- `lib/ocr.ts` : import dynamique de tesseract.js ; fichiers servis par l'application (`workerPath`, `corePath`,
  modèles par `langPath`), `workerBlobURL: false` (pas de
  `blob:` dans la CSP), `cacheMethod: "none"` (pas d'IndexedDB, garde G13) ; modèle de chaque langue de l'interface
  dans le registre `i18n/langs.ts` (`fr` → `fra`, `en` → `eng` ; « Ajouter une langue », § 3 de
  `docs/conception.md`, gagne une étape) ; choix entre deux lectures ; nettoyage (mot coupé en fin de ligne recollé,
  lignes d'un paragraphe recollées **sauf une réplique qui commence par un tiret**, espaces, apostrophes).
- `lib/textImage.ts`, pur et testé sur des images de synthèse comme `lib/perspective.ts` : canal choisi sur la
  médiane de la luminosité (fond sombre : luminosité inversée ; fond clair : canal le plus sombre des trois), division
  par le fond (moyennes par blocs interpolées), contraste étiré ; réglé pendant le lot (« Livré » ci-dessous).
- `common/TextScanButton.vue` et `common/TextScanDialog.vue` (découpé au-delà de 400 lignes, garde G6).
- Marqueur `x-third-party` : lu par `lib/schema.ts` seul (G7) ; `I18nTextField` et la fiche
  (`lib/attributeView.ts`) l'indiquent sous le champ (« Texte de l'éditeur, hors de la licence du catalogue ») ; case
  dans `SchemaBuilder` ; garde G4 côté Go (propriété d'un ItemType) ; README, `docs/conception.md` § 3 et liste des
  extensions de `CLAUDE.md`. Il voyage avec les schémas dans l'export du catalogue, qui garde sa licence unique
  (`CATALOG_LICENSE`) : un réutilisateur voit quels champs en sont exclus.
- Paquets `books` v10 (Tome), `video` v8 (`VideoRelease`) et `games` v7 (`GameRelease`) : `back_cover`
  (`i18n-text`, `x-third-party`, libellés fr / en) ; tableaux des types dans `docs/domaines/livres.md`, `video.md` et
  `jeux-video.md` ; fixture `seed-schemas.json` régénérée (G8).
- « Sources et licences » : une phrase dans les modèles fr / en (`web/src/legal/templates/*/sources.md`) : les textes
  d'éditeurs, comme les quatrièmes de couverture, sont exclus de la licence comme les images. Sur une instance déjà en
  service, l'admin republie le texte (nouvelle version).

**Fichiers servis.** `tesseract.js`, `tesseract.js-core` et `@tesseract.js-data/fra` / `eng` en dépendances ; les trois
cœurs LSTM, le worker et les modèles `best_int` copiés à la construction dans `dist/assets/ocr/<empreinte>/`
(servis aussi en développement). nginx sert déjà `/assets/` avec un cache d'un an, et l'empreinte du contenu dans le
chemin change l'adresse à chaque montée : c'est le cache retenu (décision « Hors ligne »). Ces fichiers sont exclus du
précache, comme le module de tesseract.js qui les charge (`globIgnores` de `vite.config.ts`, le motif `**/*.{js,…}`
les prendrait sinon), sans `runtimeCaching` ni entrée au registre des stockages. nginx compresse déjà les scripts ; les
`.traineddata.gz` partent tels quels. Le budget du chargement initial ne bouge pas (import dynamique, vérifié par
`npm run budget`).

**Sécurité et vie privée.** CSP inchangée : `script-src 'self' 'wasm-unsafe-eval'` couvre le worker et le cœur, et rien
ne vient d'un CDN (par défaut, tesseract.js chargerait tout depuis jsDelivr, ce que la CSP bloque). Caméra déjà permise
(`camera=(self)`). Licences : tesseract.js et son cœur sous Apache 2.0, repris par `scripts/licenses.mjs` ; vérifier que
la notice des modèles (tessdata, Apache 2.0, emballés sous MIT par `@tesseract.js-data`) figure dans les notices.

**Tests** (`docs/tests.md` § 5) : `lib/ocr.test.ts` (nettoyage, choix d'une lecture, modèle d'une langue),
`lib/textImage.test.ts` (images de synthèse : fond sombre à l'ombre, texte coloré), tests de montage des deux composants
(moteur simulé en remplaçant `lib/ocr`, jsdom n'ayant ni worker ni wasm ; lecture, annulation, fichiers introuvables,
axe-core, rappel vers le champ marqué), `I18nTextField` (bouton, langue de l'onglet), `x-third-party` (lecture dans
`lib/schema.ts`, mention sous le champ et sur la fiche, case de `SchemaBuilder` qui garde l'extension, garde G4 côté
Go), paquet `books` v10 (gardes G4 et G8). Playwright : scène du dialogue aux trois largeurs, et
une vraie lecture d'une image de synthèse dans Chromium sur le bundle servi (fichiers locaux, CSP et worker ne se
vérifient que là).

**Mesure sur téléphone** avant de conclure : temps d'une lecture sur l'Android du mainteneur. Au-delà d'une dizaine de
secondes par lecture, une seule lecture d'office (zone brute), la seconde à la demande.

### Livré (2026-12-21)

Lot livré sur la branche `lecture-de-texte` comme conçu ci-dessus, aux écarts près :

- **Éclairage.** Le gris par luminance effaçait le titre orange du manga ; le canal à l'écart type le plus grand prend
  le rouge, où le même titre disparaît ; le canal le plus sombre partout abîme les dorures sur fond sombre. Règle
  retenue : médiane de la luminosité sous 128 (fond sombre), luminosité inversée ; sinon `min(R, G, B)`, qui garde
  noir un texte coloré sur fond pâle. Le fond se calcule par moyennes de blocs (côté : un seizième du grand côté, 8 px
  au moins) interpolées, sans canvas : la fonction reste pure. Banc final, mêmes photos, zone cadrée :

  | Photo | Zone brute | Zone corrigée |
  | ----- | ---------- | ------------- |
  | Manga, titre orange | 1,4 % | **0,5 %** |
  | BD, fond rouge | 0,5 % | **0,4 %** |
  | Roman | 0,5 % | 0,5 % |
  | Couverture bleue, dorures | 1,6 % | **1,3 %** |
  | Couverture verte, de face | **3,2 %** | 3,5 % |
  | La même, de biais | **1,6 %** | 2,3 % |
  | Texte clair, pleine lumière | 4,2 % | **1,0 %** |
  | Le même, à l'ombre | 37,8 % | **1,2 %** |

  La plus confiante des deux lectures est la meilleure, ou à égalité, sur les huit photos. La zone corrigée se lit la
  première (0,8 s contre 1,3 s pour la brute sur un PC) ; l'autre lecture reste à portée (« Voir l'autre lecture »).
- **Fichiers servis** sous `assets/ocr/<empreinte>/` : douze chiffres hexadécimaux du SHA-256 des fichiers, plutôt
  que la version du cœur, pour qu'un nouveau modèle ou worker change aussi l'adresse (`scripts/ocr-assets.mjs`, constante
  `__OCR_BASE__`). Image construite : modèles en `application/octet-stream` sans `Content-Encoding` (tesseract.js les
  décompresse lui-même), scripts compressés par nginx, cache d'un an.
- **Défaut du recadrage trouvé en chemin** : `()` de cropperjs 2, appelé sans taille, rend le cadre à sa
  taille à l'écran. Une couverture recadrée sur un téléphone partait large d'environ 350 px, et un texte se serait lu
  à cette résolution. Le recadrage rend désormais la zone à la résolution de la photo, réduite à 2000 px
  (`cropSize`, `lib/images.ts`, test de non-régression vu en échec) : cela vaut aussi pour les images des galeries.
- **Dialogue** : `TextScanDialog` (étapes, lecture) et `TextScanResult` (texte modifiable, autre lecture, rappel du
  champ réservé), `TextScanButton` chargé avec le formulaire, le dialogue et tesseract.js au premier clic. Une lecture
  en cours est abandonnée dès le début de la fermeture, le worker arrêté à la fin ; un échec propose « Réessayer » sur
  la même zone. `ImageCropDialog` prend un nom sans catégorie (`label`), `CameraCaptureDialog` un conseil (`hint`).
- **Licences** : `scripts/licenses.mjs` déclare les paquets `.js-data/*` en « MIT AND Apache-2.0 » et ajoute
  l'attribution de tessdata, qu'ils n'embarquent pas.
- **CSP sous Playwright** : `vite preview` sert désormais le bundle avec la CSP de production, lue dans
  `nginx-security-headers.conf` (`scripts/preview-csp.mjs`) ; tous les contrôles dans un navigateur tournent sous elle.
  La scène « lecture de texte » lit pour de bon, aux trois largeurs, un texte dessiné dans la police de l'application.

Reste la **mesure sur téléphone** (paragraphe précédent), à faire par le mainteneur.
