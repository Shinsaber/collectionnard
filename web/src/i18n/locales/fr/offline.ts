// Catalogue « offline » (français) : application installable et consultation hors ligne (lot E5).
export default {
  update: {
    title: "Nouvelle version",
    message: "Une nouvelle version de Collectionnard est disponible.",
    missing:
      "Cette partie de l'application n'a pas pu être chargée : une nouvelle version a sans doute été publiée. Rechargez la page pour continuer ; ce qui n'est pas enregistré sera perdu.",
    reload: "Recharger",
    later: "Plus tard",
  },
  title: "Hors ligne",
  subtitle: "Copie de mes collections, consultable sans réseau",
  dataOf: "Données du {date}",
  never: "Pas encore de copie sur cet appareil",
  noCopy:
    "Aucune copie hors ligne sur cet appareil : demandez-la dans Mon profil, puis ouvrez l'application une fois avec du réseau.",
  // Réglage du compte (audit C-029)
  copyTitle: "Copie hors ligne",
  copyHelp:
    "Pour consulter vos collections sans réseau, en magasin par exemple. La copie, vignettes comprises, se garde sur chaque appareil où vous vous connectez, et s'efface à la déconnexion.",
  copyEnabled: "Garder une copie hors ligne de mes collections",
  copyOn: "Copie hors ligne demandée",
  copyOff: "Copie hors ligne arrêtée",
  offlineNow: "Pas de réseau",
  onlineNow: "En ligne",
  sync: "Synchroniser",
  syncing: "Synchronisation…",
  banner: "Pas de réseau : seule la copie de vos collections est consultable.",
  bannerLink: "Ouvrir la copie",
  retry: "Réessayer",
  search: "Titre, numéro, ISBN…",
  searchLabel: "Rechercher dans mes collections",
  allCollections: "Toutes",
  collectionFilter: "Filtrer par collection",
  results: "Aucun item | {n} item | {n} items",
  more: "{n} autre résultat : affinez la recherche. | {n} autres résultats : affinez la recherche.",
  empty: "Aucun item ne correspond.",
  // Couvertures (lot E5d)
  coversTitle: "Couvertures hors ligne",
  coversHelp:
    "Vignettes légères des items de vos collections, gardées sur l'appareil jusqu'au plafond choisi ; au-delà, les moins récemment consultées sont retirées.",
  coversEnabled: "Garder les couvertures",
  coversLimit: "Plafond",
  coversUsage:
    "{count} couverture, {size} sur {limit} | {count} couvertures, {size} sur {limit}",
  storageUsage: "Espace utilisé par l'application : {size}",
  clear: "Vider",
  clearConfirm:
    "Supprimer la copie hors ligne et les couvertures de cet appareil ? Elles seront refaites à la prochaine synchronisation.",
  cleared: "Données hors ligne supprimées",
};
