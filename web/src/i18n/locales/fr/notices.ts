// Catalogue « notices » (français, langue de référence) : signalement d'un contenu illicite par toute personne
// (Phase 8, lot 4 ; règlement (UE) 2022/2065, art. 16).
export default {
  title: "Signaler un contenu illicite",
  intro:
    "Ce formulaire est ouvert à tous, avec ou sans compte. Pour un avis ou un commentaire qui enfreint les règles sans être illicite, les membres ont le bouton « Signaler » du contenu.",
  url: "Adresse de la page",
  urlHelp: "L'adresse de la page où se trouve le contenu.",
  category: "Nature du contenu",
  categories: {
    hate: "Incitation à la haine ou à la violence",
    harassment: "Harcèlement ou menaces",
    defamation: "Diffamation ou injure",
    child_abuse: "Abus sexuels sur mineurs",
    terrorism: "Apologie du terrorisme",
    intellectual_property: "Contrefaçon, atteinte au droit d'auteur",
    privacy: "Atteinte à la vie privée, données personnelles",
    other: "Autre contenu illicite",
  },
  explanation: "Pourquoi ce contenu vous paraît-il illicite ?",
  explanationHelp:
    "Désignez le contenu précisément (l'avis, le commentaire, la photo…) et expliquez en quoi il est illicite.",
  name: "Votre nom",
  email: "Votre adresse e-mail",
  optional: "facultatif pour ce type de contenu",
  goodFaith:
    "Je déclare de bonne foi que les informations de ce signalement sont exactes et complètes.",
  pharos:
    "Un contenu pédopornographique ou terroriste se signale aussi aux autorités, sur PHAROS.",
  submit: "Envoyer le signalement",
  solving: "Vérification anti-robot…",
  sent: "Signalement reçu",
  sentIntro:
    "Merci. La modération l'examinera rapidement. Gardez ce lien pour suivre sa décision : il ne sera plus montré.",
  link: "Lien de suivi",
  copy: "Copier le lien",
  copied: "Lien copié.",
  status: {
    title: "Suivi d'un signalement",
    open: "En attente d'examen",
    actioned: "Contenu retiré ou masqué",
    dismissed: "Sans suite",
    received: "Reçu le {date}",
    decided: "Décidé le {date}",
    decision: "Motifs de la décision",
    invalid:
      "Ce lien de suivi est inconnu, ou le signalement a été effacé un an après sa décision.",
    missing: "Ce lien de suivi est incomplet.",
  },
  moderation: {
    tab: "Visiteurs",
    empty: "Aucun signalement de visiteur.",
    onlyOpen: "En attente seulement",
    openPage: "Ouvrir la page signalée",
    anonymous: "Notifiant anonyme (abus sexuels sur mineurs)",
    decision: "Motifs, lus par le notifiant",
    actioned: "Contenu retiré ou masqué",
    dismissed: "Sans suite",
    save: "Enregistrer la décision",
    saved: "Décision enregistrée.",
    received: "Reçu le {date}",
  },
};
