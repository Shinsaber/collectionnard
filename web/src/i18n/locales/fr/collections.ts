// Catalogue « collections » (français, langue de référence : les autres langues en suivent la forme).
export default {
  // Import d'une collection (CollectionImportDialog)
  import: {
    button: "Importer",
    title: "Importer une collection",
    help: "Choisissez un fichier exporté depuis une collection (JSON). S'il correspond à l'une de vos collections, elle devient exactement le contenu du fichier : les items absents du fichier en sont retirés. Sinon, une nouvelle collection est créée. Les items doivent exister dans le catalogue. Commencez par une simulation.",
    file: "Export de collection (.json)",
    confirm: "Importer « {name} » ?",
    confirmWithRemoval:
      "Importer ce fichier ? | Importer ce fichier ? {n} item absent du fichier sera retiré de la collection. | Importer ce fichier ? {n} items absents du fichier seront retirés de la collection.",
    done: "Collection importée",
  },
  itemCount: "aucun item | {n} item | {n} items",
  // Types d'item acceptés et tri par défaut (P7-1b, CollectionSettingsFields)
  settings: {
    itemTypes: "Types d'item acceptés",
    allTypes: "Tous ceux du type de collection",
    itemTypesHelp:
      "Facultatif. N'en garder qu'un spécialise la collection : elle peut alors se trier par les attributs de ce type (numéro, titre…).",
    specializedHelp:
      "Collection spécialisée : elle peut se trier par les attributs de ce type. Les items déjà présents d'un autre type sont gardés.",
    defaultSort: "Tri par défaut",
  },
  // Recherche et tri des lots d'une collection (CollectionItemsToolbar)
  toolbar: {
    search: "Rechercher dans la collection",
    allTypes: "Tous les types",
    sort: "Trier",
    sortRelevance: "Pertinence",
    sortRecent: "Ajoutés récemment",
    sortOldest: "Ajoutés en premier",
    sortQuantity: "Plus d'exemplaires",
    multiple: "Plusieurs exemplaires",
    noMatch: "Aucun lot ne correspond à ces critères.",
    results: "aucun lot trouvé | {n} lot trouvé | {n} lots trouvés",
  },
  // Lots (P7-1) : exemplaires identiques d'un item ; un item peut former plusieurs lots d'une collection.
  lots: {
    copies: "aucun exemplaire | {n} exemplaire | {n} exemplaires",
    quantity: "Exemplaires",
    quantityShort: "Qté",
    alreadyIn:
      "Déjà dans cette collection | Déjà dans cette collection | Déjà dans cette collection, en {n} lots",
    addTo: "Ajouter au lot de {n}",
    newLot: "Nouveau lot (autre état, autre finition…)",
    noAttributes: "Sans détail",
    copiesToAdd: "Exemplaires à ajouter",
    split: "Scinder le lot",
    splitTitle: "Scinder le lot",
    splitHelp:
      "Ce lot compte {n} exemplaires. Ceux que vous détachez forment un nouveau lot du même item, avec leurs propres détails (une carte abîmée, une autre finition).",
    copiesToMove: "Exemplaires à détacher",
    newLotAttributes: "Détails du nouveau lot",
    splitDone: "Lot scindé",
    merge: "Fusionner dans un autre lot",
    mergeTitle: "Fusionner le lot",
    mergeHelp:
      "L'exemplaire de ce lot rejoint le lot choisi, qui garde ses détails : ceux de ce lot (photos comprises) sont perdus. | L'exemplaire de ce lot rejoint le lot choisi, qui garde ses détails : ceux de ce lot (photos comprises) sont perdus. | Les {n} exemplaires de ce lot rejoignent le lot choisi, qui garde ses détails : ceux de ce lot (photos comprises) sont perdus.",
    noOtherLot: "Cet item ne forme aucun autre lot dans cette collection.",
    mergeDone: "Lots fusionnés",
  },
  loadFailed: "Chargement impossible",
  typesUnavailable: "Types de collection indisponibles",
  list: {
    title: "Mes collections",
    count: "aucune collection | {n} collection | {n} collections",
    new: "Nouvelle collection",
    allTypes: "Tous les types",
    filterByType: "Filtrer par type de collection",
    empty: "Aucune collection. Créez-en une pour commencer !",
    collectionType: "Type de collection",
    choose: "Choisir…",
    namePlaceholder: "Ma collection de…",
    unit: "item | item | items",
    created: "Collection créée",
  },
  // Ajout d'un item en étapes (audit d'ergonomie, lot 3).
  add: {
    step: "Étape {n} sur {total}",
    steps: { find: "Trouver", copies: "Exemplaires", details: "Détails" },
    results: "Résultats de la recherche",
    found: "{n} résultat pour « {search} » | {n} résultats pour « {search} »",
    foundAll: "{n} item | {n} items",
    refine:
      "Les {shown} premiers résultats sur {total} : affinez la recherche.",
    change: "Changer",
    next: "Suivant",
  },
  detail: {
    // Menu « Plus » (retours v0.4.0) : export, modification, suppression
    more: "Plus",
    moreActions: "Autres actions sur la collection",
    exportFormat: "Exporter en {format}",
    editTitle: "Modifier la collection",
    delete: "Supprimer la collection",
    updated: "Collection modifiée",
    deleted: "Collection supprimée",
    confirmDelete:
      "Supprimer la collection « {name} » ? Les items ne seront pas supprimés.",
    addItem: "Ajouter un item",
    item: "Item",
    editAttributes: "Modifier les attributs",
    removeFromCollection: "Retirer de la collection",
    searchItem: "Rechercher un item",
    searchPlaceholder: "Rechercher…",
    notFound: "Collection introuvable",
    unavailable: "Collection indisponible",
    searchFailed: "Recherche impossible",
    noMatch: "Aucun item ne correspond à « {search} »",
    itemAdded: "Item ajouté",
    attributesUpdated: "Attributs modifiés",
    confirmRemove: "Retirer « {label} » de la collection ?",
    remove: "Retirer",
    itemRemoved: "Item retiré",
    export: "Exporter",
    exportFailed: "Export impossible",
    empty: "Cette collection est vide.",
    itemActions: "Actions sur « {label} »",
  },
};
