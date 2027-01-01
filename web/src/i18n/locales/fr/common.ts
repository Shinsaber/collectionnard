// Vocabulaire partagé par toutes les vues (boutons, états, confirmations).
export default {
  actions: "Actions",
  add: "Ajouter",
  back: "Retour",
  cancel: "Annuler",
  close: "Fermer",
  loadError: {
    failed: "Chargement impossible",
    notFound: "Introuvable",
    retry: "Réessayer",
  },
  closeGuard: {
    message: "Fermer sans terminer ? Ce qui a été choisi ou saisi sera perdu.",
    close: "Fermer",
  },
  // Page quittée avec une saisie non enregistrée (useLeaveGuard).
  leaveGuard: {
    message: "Quitter sans enregistrer les modifications ?",
    unsent: "Quitter sans envoyer ce texte ? Il sera perdu.",
    leave: "Quitter",
    unsaved: "Modifications non enregistrées",
  },
  confirm: "Confirmer",
  confirmation: "Confirmation",
  cover: "Couverture",
  create: "Créer",
  delete: "Supprimer",
  description: "Description",
  edit: "Modifier",
  loading: "Chargement…",
  // Deux-points : l'espace qui les précède est propre au français (audit Q-061).
  labelled: "{label} : {value}",
  colon: "{label} :",
  name: "Nom",
  no: "Non",
  none: "Aucun",
  noChoice: "Aucun choix ne correspond",
  save: "Enregistrer",
  search: "Rechercher",
  type: "Type",
  yes: "Oui",
  error: "Erreur",
  enlarge: "Agrandir : {name}",
  // Scanner de codes-barres (lot M2)
  scan: {
    button: "Scanner un code-barres",
    title: "Scanner un code-barres",
    preview: "Aperçu de la caméra",
    hint: "Visez le code-barres (ISBN, EAN…) : la lecture est automatique. Si le code reste illisible, prenez-le en photo.",
    detected: "Code lu : {code}",
    torchOn: "Allumer la lampe",
    torchOff: "Éteindre la lampe",
    fromPhoto: "Depuis une photo",
    noCamera: "Aucune caméra disponible : utilisez « Depuis une photo ».",
    denied:
      "Accès à la caméra refusé : autorisez-le dans le navigateur, ou utilisez « Depuis une photo ».",
    unsupported:
      "La lecture des codes-barres est indisponible sur ce navigateur.",
    failed: "Lecture du code-barres impossible",
    nothingFound: "Aucun code-barres lisible dans cette image.",
  },
  // Lecture d'un texte imprimé (lot M6) : quatrième de couverture, dos d'une boîte…
  textScan: {
    button: "Lire un texte",
    buttonFor: "Lire un texte : {field} ({lang})",
    title: "Lire un texte – {field}",
    intro:
      "Photographiez le texte imprimé, puis cadrez-le. Il est lu sur cet appareil : la photo n'est ni envoyée ni gardée.",
    takePhoto: "Prendre une photo",
    chooseImage: "Choisir une image",
    cameraHint:
      "Approchez-vous assez pour que le texte soit net, sans reflet, puis déclenchez.",
    cropReason:
      "Cadrez le texte à lire, sans le reste : prix, code-barres ou illustrations gêneraient la lecture.",
    loading: "Chargement de la lecture de texte…",
    reading: "Lecture {n} sur 2…",
    done: "Texte lu : relisez-le avant de l'insérer.",
    empty:
      "Aucun texte lu dans cette zone. Essayez une photo plus nette ou un cadrage plus serré.",
    result: "Texte lu ({lang})",
    otherReading: "Voir l'autre lecture",
    firstReading: "Revenir à la première lecture",
    otherPhoto: "Autre photo",
    replace: "Remplacer",
    append: "Ajouter à la suite",
    insert: "Insérer",
    publisher:
      "Texte d'un éditeur ? Il a sa place dans « {field} », hors de la licence du catalogue.",
    toPublisher: "Mettre dans « {field} »",
    failed: "Lecture du texte impossible",
    retry: "Réessayer",
    closeGuard: "Fermer sans insérer le texte lu ?",
  },
  // Visionneuse plein écran (retours v0.4.0)
  viewer: {
    title: "Image en grand",
    tools: "Outils de la visionneuse",
    counter: "{n} / {total}",
    zoomIn: "Agrandir",
    zoomOut: "Réduire",
    fit: "Ajuster à l'écran",
    rotateLeft: "Pivoter vers la gauche",
    rotateRight: "Pivoter vers la droite",
    previous: "Image précédente",
    next: "Image suivante",
  },
};
