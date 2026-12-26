# Phase 5 — Mobile : appareil photo, scanner et lecture de texte

Phase close le 2026-12-21 (M1 à M5 en octobre 2026, M6 le 2026-12-21) ; reste la mesure de la lecture de texte sur un
téléphone (§ M6). Le détail de la livraison (code, écrans, tests) est dans l'historique git.

## Décisions du mainteneur

Prises le 2026-10-25, sauf mention d'une autre date.

- **Support : l'application installable (PWA)**, pas d'application native. L'appareil photo et le scanner passent par les
  API du navigateur : rien à publier sur un store, une seule base de code.
- **HTTPS** : l'accès à la caméra exige un contexte sécurisé (HTTPS, ou `localhost` en développement).
- **Prise de vue dans l'application** (2026-10-31, retours de la v0.4.0) plutôt que `<input capture>` : sur certains
  Android, ce dernier n'ouvre que le gestionnaire de fichiers. L'appareil du téléphone reste proposé en repli.
- **Recadrage par cropperjs 2** (MIT, gestes tactiles), au ratio de la catégorie d'image.
- **Lecture des codes par `BarcodeDetector`** quand le navigateur l'offre et sait lire l'EAN-13 (Chrome sur Android),
  sinon par **zxing-wasm** (MIT). Le `.wasm` (environ 0,9 Mo) est servi par l'application, jamais par un CDN, et
  précaché : le scanner marche hors ligne.
- **Photos réduites à 2000 px** de côté dans le navigateur (JPEG de qualité 0,9 ; un PNG garde sa transparence) : une
  couverture n'a pas besoin de 12 Mpx, et la limite d'envoi n'est plus atteinte.
- **Scanner partout où l'on saisit ou cherche un code**, plus une page dédiée au geste « je suis en boutique, est-ce que
  je l'ai déjà ? ».
- **Visionneuse maison** (2026-10-31) : `ElImageViewer` d'Element Plus, essayé d'abord, héritait des couleurs du thème
  sombre (icônes claires sur boutons clairs) et laissait l'image sortir de l'écran.

## M1 — Photo de couverture et recadrage

- Une photo prise à l'instant passe toujours par le recadrage. Un fichier hors format n'est plus refusé : le recadrage
  est proposé, puis les contrôles sont rejoués (la taille minimale peut encore manquer).
- Un format que le serveur refuse mais que le navigateur sait décoder (HEIC d'un iPhone, AVIF) ressort en JPEG, même
  sans recadrage.
- **Piège de cropperjs 2** : `$toCanvas()`, appelé sans taille, rend le cadre à sa taille à l'écran. Une couverture
  recadrée sur un téléphone ne faisait qu'environ 350 px de large. La taille de sortie se calcule donc sur la résolution
  de la photo.
- Aucune extension `x-*` n'est propre au recadrage : tout vient du ratio de `x-image-categories`.

## M2 — Scanner de codes-barres

- Le bouton est sur la recherche du catalogue, l'ajout à une collection, la consultation hors ligne, tout champ
  `x-identifier` d'un formulaire et la recherche d'éditions dans les sources externes. Sans caméra, ou si l'accès est
  refusé, le code se lit dans une photo.
- Les identifiants sont stockés en chiffres seuls : la recherche ordinaire trouve un code scanné, en ligne ou non, sans
  endpoint dédié. Le front ne reformate jamais un code lu.
- **En-têtes nginx nécessaires** : `camera=(self)` dans `Permissions-Policy` et `'wasm-unsafe-eval'` dans la CSP, sans
  quoi Chrome refuse de compiler le module.

## M3 — Page « Scanner »

- La caméra reste ouverte et les codes s'empilent, le plus récent en premier, pour inventorier une pile de livres. Un
  code déjà lu remonte sans nouvelle requête.
- Chaque code dit dans combien des collections du membre se trouve l'item. Un code inconnu mène aux sources externes ou à
  la création (ou proposition) d'un item, code prérempli.
- Le préremplissage ne contient rien de métier : il vise les propriétés `x-identifier` de premier niveau dont le
  `pattern` accepte le code.

## M4 — Redressement de la perspective

- L'étape précède le recadrage : d'office pour une photo, sur demande pour un fichier. Elle est écrite en JavaScript pur :
  OpenCV est écarté (8 Mo).
- La détection cherche le plus grand objet qui se distingue du fond. **Limites** : le fond doit contraster avec la
  couverture, et celle-ci ne pas toucher les bords du cadre. Sinon, les quatre coins se posent à la main.
- Le doigt cache le coin qu'il déplace (retour de la v0.4.0) : une loupe montre le voisinage du coin, et la zone de prise
  est plus large que la poignée. La photo peut aussi se tourner dès cette étape ; les coins suivent.

## M5 — Photos de l'état d'un exemplaire

- La galerie `photos` est une propriété du type de collection « Possession » : l'état appartient à l'exemplaire, pas à
  l'item. Tout CollectionType qui porte une galerie a le même rendu.
- Elle n'est pas `x-private` : le propriétaire peut la cacher collection par collection (`hidden_fields`).
- **Les photos sont servies comme toutes les images** (audit S-006) : sans connexion, sous un nom non devinable
  (empreinte du contenu), en cache un an. Une adresse divulguée reste valable jusqu'à la purge de l'image, même si la
  collection repasse en privé. Décision consignée dans [`docs/conception.md`](../conception.md) § 5.

## Retours de la v0.4.0 (essais sur Android, 2026-10-31)

Outre la prise de vue, la visionneuse et la loupe décrites plus haut :

- modifier et supprimer sont regroupés dans un menu, sur chaque relation d'une fiche et sur la page d'une collection :
  deux boutons par ligne prenaient trop de place, et les cartes de « Mes collections » n'en portent plus ;
- le thème s'applique dès le démarrage, donc aussi sur les pages publiques, qui ont leur bascule clair / sombre.

## M6 — Lecture de texte (OCR)

Conçu à la demande du mainteneur après un essai sur ses photos, décidé et livré le 2026-12-21. Il sert à remplir un champ
de texte en photographiant le texte imprimé, d'abord une quatrième de couverture.

### Essai du 2026-12-21

Neuf photos prises au téléphone par le mainteneur, lues par tesseract.js 7 et le modèle français `best_int`. La mesure est
la part de caractères faux sur le passage attendu ; 1,5 % sur un résumé de 450 caractères fait environ 7 caractères à
corriger. Les photos ne sont pas versionnées (couvertures d'éditeurs).

| Photo                                              | Photo entière       | Zone cadrée | Zone corrigée |
| -------------------------------------------------- | ------------------- | ----------- | ------------- |
| Manga : texte noir sur papier clair, titre orange  | 1,9 %               | 1,4 %       | **0,5 %**     |
| Le même, photo tournée d'un quart de tour          | 83 %                | 3,7 % (1)   | —             |
| BD : texte blanc sur fond rouge                    | 1,1 %               | 0,5 %       | **0,4 %**     |
| Roman : noir sur blanc, photo encombrée            | 1,6 % (2)           | 0,5 %       | 0,5 %         |
| Couverture bleue : texte blanc, dorures            | rien lu             | 1,6 %       | **1,3 %**     |
| Couverture verte à dorures, de face                | 16 %                | **3,2 %**   | 3,5 %         |
| La même, de biais                                  | 28 %                | **1,6 %**   | 2,3 %         |
| Texte clair sur fond sombre, pleine lumière, bougé | 9,5 %               | 4,2 %       | **1,0 %**     |
| Le même texte à l'ombre                            | 67 %                | 37,8 %      | **1,2 %**     |

(1) Après rotation. (2) Et 64 % de texte en trop.

Ce que l'essai impose :

- **Cadrer est indispensable.** Une photo entière rend tout ce qui entoure le résumé (prix, crédits, ISBN), ou rien, sans
  que la confiance baisse.
- **La zone se lit comme un bloc (PSM 6).** La lecture automatique de la page (PSM 3) saute des lignes entières en
  restant sûre d'elle (72 % du texte perdu, confiance 94). La confiance ne dit donc jamais qu'un texte est complet ; elle
  ne sert qu'à comparer deux lectures d'une même zone.
- **Deux lectures, zone brute et zone corrigée ; la plus confiante est proposée**, l'autre reste à portée. Ce choix est
  le bon, ou à égalité, sur les huit photos.
- **Correction d'éclairage** : un seul canal, divisé par le fond, puis contraste étiré. Sur fond sombre (médiane de la
  luminosité sous 128), la luminosité inversée ; sinon, la plus sombre des trois composantes, qui garde noir un titre
  coloré. La **médiane** décide, car les reflets tirent la moyenne et laissaient une couverture sombre non inversée (57 %
  d'erreurs). Le gris par luminance effaçait le titre orange, et le canal le plus sombre partout abîmait les dorures.
- **Le seuillage de Tesseract est écarté** : Sauvola sauve le texte à l'ombre mais casse le reste (fond rouge : de 0,9 % à
  75 %) ; Otsu par tuiles casse tout.
- **Redresser n'apporte presque rien** une fois la zone cadrée (1,6 % à 1,3 %) : c'est proposé, jamais d'office. Une photo
  tournée, en revanche, doit l'être avant la lecture.
- **La moitié de la pleine résolution suffit** et va deux à trois fois plus vite : 0,5 à 1,6 s par lecture sur un PC.
- **Limites** : dorures brillantes (tenir le livre un peu de biais aide), polices décoratives, majuscules accentuées,
  points de suspension. Le texte se relit toujours avant d'être gardé.
- **Poids au premier usage** : environ 2,2 Mo compressés en français, 2,9 Mo en anglais. Le modèle `4.0.0` lit pareil et
  pèse neuf fois plus.

### Décisions du mainteneur (2026-12-21)

- **Le bouton est sur tous les champs `i18n-text`**, titres compris, pour laisser le choix aux membres. Une extension
  `x-ocr` posée par les paquets sur les seuls résumés est écartée.
- **Le Tome reçoit son propre champ** : la quatrième de couverture d'un manga ou d'une BD décrit le plus souvent un tome,
  pas l'œuvre. Laisser le résumé à l'œuvre est écarté.
- **Le texte de l'éditeur a un champ dédié**, `back_cover`, hors de la licence du catalogue comme les images (décision 11
  de la [Phase 8](ouverture-publique.md)) : un texte d'éditeur n'appartient pas à celui qui l'envoie. `description` reste
  le texte des membres, sous CC BY-SA. Sont écartés le bouton sur `description` avec un simple rappel de licence, et le
  bouton réservé aux champs privés d'un exemplaire.
- **Le marqueur est `x-third-party`** : « cette valeur appartient à un tiers ». Il voyage avec les schémas dans l'export
  du catalogue, dont un réutilisateur voit ainsi les champs exclus de la licence.
- **Un rappel sans blocage** : quand la lecture vise un autre champ d'un type qui a un champ marqué, le dialogue propose
  d'y insérer le texte.
- **Le même champ** est sur l'édition vidéo et l'édition de jeu (texte au dos de la boîte).
- **Rien n'est chargé pour le hors-ligne** : le catalogue ne se modifie pas sans réseau. Les fichiers se chargent au
  premier usage et le cache HTTP du navigateur les garde. Un cache dédié (Cache Storage) est écarté.

### Règles de conception

- **La photo ne quitte pas l'appareil** : elle n'est ni envoyée ni gardée. Seul le texte relu rejoint le formulaire, et
  rien n'est enregistré avant « Enregistrer ».
- **Les fichiers sont servis par l'application.** Par défaut, tesseract.js les prend sur un CDN, que la CSP bloque ; il
  garde aussi ses modèles dans IndexedDB et lance son worker en `blob:`, deux options désactivées. L'adresse des fichiers
  porte leur empreinte, pour qu'un nouveau modèle ne soit pas masqué par le cache d'un an.
- **La langue de l'onglet choisit le modèle.** Ajouter une langue à l'interface demande donc un modèle de plus.
- Le nettoyage recolle les lignes d'un paragraphe, sauf une réplique qui commence par un tiret.
- Les contrôles dans un navigateur tournent sous la CSP de production : worker, wasm et fichiers locaux ne se vérifient
  que là.
- Une instance déjà en service republie son texte « Sources et licences » pour y exclure les textes d'éditeurs.

### À vérifier à la main

**Mesure sur téléphone**, par le mainteneur : le temps d'une lecture sur son Android. Au-delà d'une dizaine de secondes,
la règle devient une seule lecture d'office (zone brute), la seconde à la demande.

## Plus tard

- **Recadrer une image déjà dans la galerie** : simple à ajouter sur M1.
- **Lire un titre** sur la couverture ou la tranche pour préremplir la recherche, quand il n'y a pas de code-barres (BD
  anciennes, vinyles). L'essai ne le rend pas prometteur : les polices de titre sont mal lues.
- **QR code des liens de partage**, pour passer une collection d'un écran à l'autre (bibliothèque `qrcode`, MIT).
- **Scan d'étagère** : plusieurs codes dans une même image, ce que `BarcodeDetector` sait déjà rendre.
- **Cartes à collectionner** : aucun domaine des cartes n'existe. Leur texte imprimé serait un `i18n-text` marqué
  `x-third-party`, donc avec le bouton et la mention ; la lecture d'une carte (petit texte, reflets, symboles) reste à
  essayer sur des photos.
- **Hors du lot M6** : la lecture en continu dans l'aperçu de la caméra et les langues autres que celles de l'interface.
