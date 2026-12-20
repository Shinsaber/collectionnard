// Catalogue « appeals » (français, langue de référence) : exposé des motifs d'un masquage et sa contestation
// (Phase 8, lot 4b ; règlement (UE) 2022/2065, art. 17 et 20).
export default {
  grounds: {
    terms: "Règles des conditions d'utilisation",
    illegal: "Contenu illicite",
  },
  groundPrompt: "Fondement de la décision",
  decision: {
    title: "Décision de modération",
    intro:
      "Un de vos contenus a été masqué par la modération. Voici les motifs de cette décision.",
    kind: "Votre {kind}, masqué le {date}",
    reason: "Motif",
    ground: "Fondement",
    noGround: "Non précisé (décision antérieure à ce relevé)",
    human: "Décision prise par un modérateur, sans traitement automatisé.",
    excerpt: "Contenu au moment de la décision",
    stillHidden: "Le contenu est toujours masqué.",
    restored: "Le contenu a été rétabli depuis.",
    openItem: "Voir la fiche",
    redress:
      "Vous pouvez contester cette décision ci-dessous : un autre modérateur, ou un administrateur, la réexamine. Vous pouvez aussi saisir un organe de règlement extrajudiciaire des litiges certifié, ou la justice.",
    unknown: "Aucune décision de modération ne concerne ce contenu.",
  },
  appeal: {
    title: "Contester la décision",
    message: "Pourquoi la décision vous paraît-elle injustifiée ?",
    help: "10 caractères au moins. Un autre modérateur, ou un administrateur, vous répondra.",
    submit: "Envoyer la contestation",
    sent: "Contestation envoyée.",
    open: "Contestation envoyée le {date}, en attente de réponse.",
    upheld: "Contestation rejetée le {date} : la décision est maintenue.",
    overturned: "Contestation acceptée le {date} : le contenu est rétabli.",
    yours: "Votre contestation",
    answer: "Réponse de la modération",
  },
  moderation: {
    tab: "Contestations",
    empty: "Aucune contestation.",
    onlyOpen: "En attente seulement",
    by: "Contestation de {name}",
    hiddenBy: "Masqué par {name} le {date}",
    message: "Message de l'auteur",
    own: "Vous avez masqué ce contenu : un autre modérateur, ou un administrateur, décide de sa contestation.",
    upheld: "Maintenir le masquage",
    overturned: "Rétablir le contenu",
    decision: "Motifs, lus par l'auteur",
    save: "Enregistrer la décision",
    saved: "Décision enregistrée.",
    status: { upheld: "Masquage maintenu", overturned: "Contenu rétabli" },
  },
};
