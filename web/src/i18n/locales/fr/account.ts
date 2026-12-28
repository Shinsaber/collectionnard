// Catalogue « account » : comptes, invitations, profil (Phase 4, P4-0).
export default {
  email: "Adresse e-mail",
  displayName: "Nom affiché",
  bio: "Présentation",
  role: "Rôle",
  roles: {
    user: "Membre",
    contributor: "Contributeur",
    moderator: "Modérateur",
    admin: "Admin",
  },
  avatarAlt: "Avatar de {name}",
  register: {
    subtitle: "Créer votre compte",
    invalid:
      "Ce lien d'invitation n'est plus valable (déjà utilisé, expiré ou retiré). Demandez-en un nouveau.",
    usernameHelp:
      "2 à 100 caractères : lettres, chiffres, « _ », « . » ou « - ».",
    offlineCopyHelp:
      "Pour les consulter sans réseau. Ce choix se change à tout moment dans Mon compte.",
    submit: "Créer mon compte",
  },
  reset: {
    subtitle: "Choisir un nouveau mot de passe",
    submit: "Enregistrer le mot de passe",
    done: "Mot de passe changé : vous pouvez vous connecter.",
    incomplete:
      "Ce lien est incomplet : il lui manque son jeton. Recopiez-le en entier, ou demandez-en un nouveau à un administrateur.",
  },
  myData: {
    title: "Mes données",
    intro:
      "À tout moment, téléchargez tout ce que l'application garde de vous, changez votre adresse e-mail ou supprimez votre compte.",
    leaveIntro:
      "Vous refusez les nouvelles conditions ? Téléchargez tout ce que l'application garde de vous, puis supprimez votre compte.",
    exportTitle: "Exporter mes données",
    exportHelp:
      "Un fichier JSON : votre compte, vos collections, avis, commentaires, prêts, cadeaux, amis, notifications…",
    export: "Télécharger mes données",
    emailTitle: "Adresse e-mail",
    emailCurrent: "Adresse actuelle : {email}",
    emailNew: "Nouvelle adresse",
    emailSubmit: "Changer d'adresse",
    emailChanged: "Adresse e-mail changée.",
    deleteTitle: "Supprimer mon compte",
    deleteHelp:
      "La suppression est immédiate et définitive. Vos collections, prêts, cadeaux réservés, amis et notifications partent avec le compte ; vos contributions au catalogue restent, sans votre nom. Comme la loi le demande à l'hébergeur, votre adresse est gardée cinq ans et votre nom d'utilisateur un an, puis effacés ; votre mot de passe n'est pas gardé. Votre nom reste réservé un an : personne ne peut s'inscrire sous ce nom, vous non plus, sauf si un administrateur le libère.",
    delete: "Supprimer mon compte…",
    dialogTitle: "Supprimer mon compte",
    dialogExport:
      "Avant de partir, téléchargez vos données : rien ne pourra être récupéré.",
    erase: "Effacer aussi mes avis, commentaires et articles",
    eraseHelp:
      "Sans cette case, ils restent, anonymes : vos notes comptent toujours dans les moyennes. Avec elle, ils sont effacés ; un commentaire laisse sa place vide dans sa discussion.",
    password: "Mot de passe",
    confirmDelete: "Supprimer définitivement",
    confirmQuestion:
      "Supprimer définitivement votre compte ? Cette action ne s'annule pas.",
    deleted: "Votre compte est supprimé.",
  },
  password: {
    title: "Mot de passe",
    current: "Mot de passe actuel",
    new: "Nouveau mot de passe",
    confirm: "Confirmer le mot de passe",
    help: "Au moins {n} caractères.",
    tooShort: "Trop court : {n} caractères au moins.",
    mismatch: "Les deux saisies diffèrent.",
    submit: "Changer le mot de passe",
    saved: "Mot de passe changé ; vos autres sessions sont fermées.",
  },
  profile: {
    title: "Mon profil",
    subtitle: "Compte {username} · {email}",
    section: "Profil",
    security: "Sécurité",
    avatarChoose: "Choisir un avatar",
    avatarRemove: "Retirer l'avatar",
    saved: "Profil enregistré",
    // Phase 8, lot 4c : profil masqué, mis à l'écart par la modération.
    hidden:
      "Votre profil est masqué par la modération : {reason}. Vous le voyez et le modifiez toujours, mais les autres membres ne voient que votre nom d'utilisateur jusqu'à ce que la modération le rétablisse.",
    hiddenDecision: "Voir la décision et la contester",
  },
  link: {
    once: "Ce lien n'est montré qu'une fois : copiez-le et transmettez-le vous-même.",
    expires: "Valable jusqu'au {date}, pour un seul usage.",
    copy: "Copier le lien",
    copied: "Copié",
    closeUncopied: "Ce lien ne sera plus montré. Fermer sans l'avoir copié ?",
  },
  invitations: {
    title: "Invitations",
    help: "Un lien à usage unique permet de créer un compte sur cette instance.",
    days: "Validité (jours)",
    note: "Mémo",
    notePlaceholder: "Pour qui ? (facultatif)",
    create: "Créer une invitation",
    none: "Aucune invitation",
    by: "par {name}",
    pending: "En attente, jusqu'au {date}",
    used: "Utilisée par {name}",
    expired: "Expirée",
    withdraw: "Retirer l'invitation",
    withdrawConfirm:
      "Retirer cette invitation ? Son lien ne fonctionnera plus.",
    linkTitle: "Lien d'invitation",
  },
  users: {
    title: "Utilisateurs",
    help: "Comptes de l'instance : rôle, activation, réinitialisation du mot de passe (lien à transmettre, sans e-mail).",
    roleOf: "Rôle de {name}",
    active: "Actif",
    activeOf: "Compte de {name} actif",
    resetLink: "Lien de réinitialisation",
    resetLinkFor: "Lien de réinitialisation pour {name}",
    delete: "Supprimer",
    deleteFor: "Supprimer le compte de {name}",
    deleteSelf: "Votre compte se supprime depuis « Mon profil ».",
    deleteConfirm:
      "Supprimer le compte de {name} ? Ses avis, commentaires et articles sont effacés, son adresse gardée cinq ans et son nom un an (obligation de l'hébergeur), son nom réservé un an. Cette action ne s'annule pas.",
    deleted: "Compte de {name} supprimé.",
    resetLinkTitle: "Réinitialisation du mot de passe de {name}",
    disable: "Désactiver",
    // Phase 8, lot 4b : le motif est montré à la personne quand elle tente de se connecter.
    disableConfirm:
      "Désactiver le compte de {name} ? Ses sessions sont fermées et la connexion lui est refusée. Motif, qui lui sera montré à la connexion :",
    saved: "Compte de {name} modifié",
    promoteConfirm:
      "Donner le rôle « {role} » à {name} ? Ses nouveaux droits s'appliquent aussitôt.",
    demoteConfirm:
      "Retirer le rôle « Admin » à {name} ? Son compte devient « {role} ».",
  },
  // Audit S-023 : le nom d'un compte supprimé reste réservé un an ; l'admin le libère pour son ancien titulaire.
  reserved: {
    title: "Noms réservés",
    help: "Le nom d'un compte supprimé reste réservé un an : personne ne peut s'inscrire sous ce nom, pas même son ancien titulaire, que rien ne permet de reconnaître. Si vous l'avez reconnu, libérez son nom avant de l'inviter.",
    username: "Nom d'utilisateur",
    release: "Libérer",
    confirm:
      "Libérer le nom « {name} » ? Toute personne invitée pourra s'inscrire sous ce nom.",
    released: "Le nom « {name} » est libéré.",
    notReserved: "Aucun nom « {name} » n'est réservé.",
  },
};
