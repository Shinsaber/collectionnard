// Catalogue « legal » (français, langue de référence) : textes légaux de l'instance (Phase 8, lot 1).
export default {
  kinds: {
    legal_notice: "Mentions légales",
    terms: "Conditions d'utilisation",
    privacy: "Confidentialité",
    sources: "Sources et licences",
  },
  footer: "Informations légales",
  report: "Signaler un contenu",
  version: "Version {version}, publiée le {date}",
  otherLang:
    "Ce texte n'est pas encore traduit : il est affiché dans sa langue d'origine.",
  notPublished: "Ce texte n'est pas encore publié.",
  storage: {
    title: "Stockage sur votre appareil",
    intro:
      "Ce que l'application garde dans votre navigateur. Rien ne sert à vous suivre ; seuls les jetons de session sont envoyés au serveur.",
    area: "Stockage",
    lifetime: "Durée",
    exemption: "Sans consentement, car",
    areas: {
      local: "Stockage local",
      session: "Stockage de l'onglet",
      indexedDB: "Base IndexedDB",
      cache: "Cache du navigateur",
    },
    exemptions: {
      authentication: "nécessaire à l'authentification",
      preference: "garde un choix que vous avez fait",
      requested: "sert un service que vous avez demandé",
    },
    lifetimes: {
      logout: "jusqu'à la déconnexion",
      tab: "le temps de l'onglet",
      persistent: "jusqu'à ce que vous effaciez les données du site",
      update: "jusqu'à la version suivante de l'application",
    },
    purposes: {
      session:
        "Compte dont la session est ouverte sur cet appareil (son identifiant, sans secret) ; la session elle-même tient dans un cookie que seul le serveur lit",
      pendingLogout:
        "Déconnexion faite sans réseau, à terminer auprès du serveur : envoyée au retour du réseau, puis effacée",
      legacyAccessToken:
        "Ancien jeton de session, écrit par une version précédente : effacé au lancement de celle-ci",
      legacyRefreshToken:
        "Ancien jeton de renouvellement, écrit par une version précédente : effacé au lancement de celle-ci",
      lang: "Langue de l'interface",
      theme: "Thème clair ou sombre",
      cropBeforeUpload: "Recadrer ou non une image avant son envoi",
      catalogFilters: "Panneau des filtres du catalogue ouvert ou fermé",
      offlineCoverSettings: "Réglages des couvertures gardées hors ligne",
      scanEntries: "Codes lus sur la page « Scanner »",
      offlineDb: "Copie hors ligne de vos collections",
      offlineCovers: "Couvertures gardées hors ligne",
      appShell: "Fichiers de l'application, pour l'ouvrir hors ligne",
    },
  },
  thirdParty: {
    title: "Logiciels et polices",
    intro:
      "L'application est construite avec ces logiciels libres et ces polices, chacun sous sa licence.",
    fullTexts: "Textes complets des licences",
    unavailable:
      "La liste est produite à la construction de l'application : elle manque en développement.",
  },
  register: {
    accept: "J'ai l'âge requis et j'accepte les {link}.",
    link: "conditions d'utilisation",
  },
  accept: {
    title: "Conditions d'utilisation",
    intro:
      "Les conditions d'utilisation ont changé. Lisez-les, puis acceptez-les pour continuer.",
    submit: "J'accepte les conditions d'utilisation",
    logout: "Me déconnecter",
    refuse:
      "Vous ne les acceptez pas ? Déconnectez-vous, ou téléchargez vos données et supprimez votre compte ci-dessous ; vous pouvez aussi écrire à l'adresse des mentions légales.",
    accepted: "Merci, conditions acceptées.",
    changed:
      "Une nouvelle version vient d'être publiée : la voici, relisez-la avant d'accepter.",
  },
  admin: {
    title: "Textes légaux",
    intro:
      "Chaque publication crée une nouvelle version, aussitôt visible de tous ; les anciennes restent consultables.",
    current: "Version {version}, publiée le {date}",
    none: "Aucune version publiée.",
    lang: "Langue",
    text: "Texte ({lang})",
    write: "Écrire",
    preview: "Aperçu",
    emptyPreview: "Rien à afficher.",
    fromTemplate: "Partir du modèle",
    templateConfirm:
      "Remplacer le texte en {lang} par le modèle ? Ce que vous avez écrit dans cette langue sera perdu.",
    placeholders:
      "Le texte contient encore des passages entre crochets à compléter.",
    requiresAcceptance: "Demander aux membres d'accepter cette version",
    requiresHint:
      "Pour un changement important ; une correction de forme n'a pas besoin d'être acceptée à nouveau.",
    publish: "Publier la version {version}",
    publishConfirm:
      "Publier la version {version} ? Elle sera aussitôt visible de tous.",
    publishConfirmAccept:
      "Publier la version {version} ? Elle sera aussitôt visible de tous, et chaque membre devra l'accepter à sa prochaine visite.",
    published: "Version {version} publiée.",
    leaveConfirm: "Quitter sans publier ? Vos modifications seront perdues.",
  },
};
