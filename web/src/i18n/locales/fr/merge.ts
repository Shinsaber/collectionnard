// Catalogue « merge » (français) : fusion de doublons (version 1.0, lot 7).
export default {
  action: "Fusionner un doublon…",
  title: "Fusionner un doublon",
  step: "Étape {n} sur 2",
  steps: { find: "Trouver le doublon", check: "Vérifier" },
  help: "Cherchez l'autre fiche de la même œuvre. Rien n'est changé avant l'étape suivante.",
  preview: "Voir ce qui change",
  keep: "Fiche gardée",
  keepHelp:
    "L'autre disparaît ; son ancienne adresse mènera à la fiche gardée.",
  current: "Fiche ouverte",
  duplicate: "Fiche trouvée",
  createdOn: "créée le {date}",
  conflicts: "Informations différentes",
  conflictsHelp:
    "Les champs vides de la fiche gardée sont complétés par l'autre. Pour ceux-ci, choisissez.",
  noConflict:
    "Aucune information contradictoire : les champs vides de la fiche gardée sont complétés par l'autre.",
  fromKept: "fiche gardée",
  fromRetired: "fiche retirée",
  effects: "Ce qui est déplacé vers la fiche gardée",
  nothing: "Rien d'autre à déplacer.",
  counts: {
    relations_moved: "{n} relation | {n} relation | {n} relations",
    relations_merged:
      "{n} relation déjà présente, réunie | {n} relation déjà présente, réunie | {n} relations déjà présentes, réunies",
    relations_removed:
      "{n} relation entre les deux fiches, supprimée | {n} relation entre les deux fiches, supprimée | {n} relations entre les deux fiches, supprimées",
    lots: "{n} lot dans les collections des membres | {n} lot dans les collections des membres | {n} lots dans les collections des membres",
    reviews_moved: "{n} avis | {n} avis | {n} avis",
    reviews_removed:
      "{n} avis supprimé, son auteur en a un plus récent (il est prévenu) | {n} avis supprimé, son auteur en a un plus récent (il est prévenu) | {n} avis supprimés, leurs auteurs en ont un plus récent (ils sont prévenus)",
    articles: "{n} article | {n} article | {n} articles",
    recommendations:
      "{n} recommandation | {n} recommandation | {n} recommandations",
    proposals:
      "{n} proposition ou signalement | {n} proposition ou signalement | {n} propositions ou signalements",
  },
  irreversible: "Une fusion ne s'annule pas.",
  submit: "Fusionner",
  done: "Fiches fusionnées.",
};
