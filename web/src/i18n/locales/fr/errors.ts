// Messages d'erreur : `api.<code>` traduit le champ `error` des réponses d'erreur de l'API
// (voir APIError dans api/openapi.yaml) ; le `message` du serveur n'est qu'un repli.
export default {
  unknown: "Erreur inconnue",
  network: "Serveur injoignable",
  required: "Ce champ est requis",
  requiredOneOf: "Renseignez au moins un de ces champs : {fields}",
  // Vérification d'un champ contre son schéma avant l'envoi (lib/validateValue.ts).
  check: {
    type: "Type attendu : {type}",
    enum: "Valeur non permise",
    pattern: "Format attendu : {hint}",
    minLength: "Au moins {n} caractère | Au moins {n} caractères",
    maxLength: "Au plus {n} caractère | Au plus {n} caractères",
    minimum: "Valeur minimale : {n}",
    maximum: "Valeur maximale : {n}",
    date: "Date invalide (AAAA-MM-JJ)",
    uri: "URL invalide",
    email: "Adresse e-mail invalide",
    minItems: "Au moins {n} élément | Au moins {n} éléments",
    maxItems: "Au plus {n} élément | Au plus {n} éléments",
    uniqueItems: "Éléments en double",
    requiredKey: "« {key} » est requis",
    keyPattern: "Clé non permise : {key}",
    unknownKey: "Clé non prévue : {key}",
    json: "JSON invalide",
    jsonAt: "JSON invalide (ligne {line}, colonne {column})",
    types: {
      string: "texte",
      integer: "nombre entier",
      number: "nombre",
      boolean: "oui / non",
      array: "liste",
      object: "objet",
    },
  },
  api: {
    bad_request: "Requête invalide",
    unauthorized: "Authentification requise ou identifiants incorrects",
    forbidden: "Action non autorisée pour votre rôle",
    not_found: "Élément introuvable",
    conflict: "Conflit : cet élément existe déjà ou est encore utilisé",
    payload_too_large: "Fichier ou requête trop volumineux",
    image_too_large:
      "Image trop grande (25 mégapixels au plus) : réduisez-la avant de l'envoyer.",
    upload_quota:
      "Quota d'envoi d'images atteint pour cette heure : réessayez plus tard.",
    storage_quota:
      "Vous avez atteint la place réservée à vos images : retirez-en d'abord que vous n'utilisez plus.",
    validation_error: "Données invalides",
    rate_limited: "Trop de tentatives, réessayez dans un instant",
    timeout: "Le serveur a mis trop de temps à répondre",
    internal: "Erreur interne du serveur",
    connector_unavailable:
      "Types introuvables dans le catalogue : {missing}. Installez ou mettez à jour le domaine depuis Administration → Domaines.",
    external_unavailable:
      "Source externe (Wikidata, BnF) injoignable, réessayez plus tard",
    item_type_not_allowed:
      "Ce type d'item n'est pas accepté par cette collection ou son type",
    invalid_sort:
      "Tri impossible : un tri par attribut demande une collection qui n'accepte qu'un type d'item",
    invalid_quantity:
      "Quantité impossible : de 1 à 100 000 exemplaires, et un lot scindé en garde au moins un",
    lot_lent: "Un de ces lots est prêté : terminez ses prêts d'abord.",
    attributes_too_large:
      "Les détails de cet exemplaire sont trop longs (16 Kio au plus) : raccourcissez-les.",
    import_running:
      "Un import est déjà en cours sur votre compte : attendez qu'il se termine.",
    lots_not_mergeable:
      "Seuls deux lots différents du même item peuvent fusionner",
    account_disabled:
      "Ce compte est désactivé : contactez un admin de l'instance.",
    invalid_invitation:
      "Ce lien d'invitation n'est plus valable (déjà utilisé, expiré ou retiré).",
    account_exists:
      "Ce nom d'utilisateur ou cette adresse e-mail est déjà utilisé.",
    invalid_username:
      "Nom d'utilisateur : 2 à 100 lettres, chiffres, « _ », « . » ou « - ».",
    invalid_email: "Adresse e-mail invalide.",
    weak_password:
      "Mot de passe trop court (8 caractères au moins) ou trop long.",
    invalid_reset_link:
      "Ce lien de réinitialisation n'est plus valable : demandez-en un nouveau à un admin.",
    wrong_password: "Mot de passe actuel incorrect.",
    self_lockout:
      "Vous ne pouvez ni désactiver votre compte ni vous retirer le rôle admin.",
    last_admin: "L'instance doit garder au moins un admin actif.",
    invitation_used:
      "Cette invitation a déjà servi : elle ne peut plus être retirée.",
    proposal_state:
      "Cette proposition a changé d'état entre-temps : rechargez la page.",
    proposal_quota:
      "Trop de propositions en attente : patientez jusqu'à leur relecture.",
    proposal_invalid:
      "La proposition ne passe pas les contrôles du catalogue (champs invalides).",
    proposal_conflict:
      "Des fiches ont changé depuis la proposition : tranchez les conflits.",
    proposal_meta_types:
      "Une proposition ne modifie que des items et des relations.",
    own_proposal: "On ne relit pas ses propres propositions.",
    reviews_closed: "Les avis sont fermés sur ce type d'item.",
    report_exists: "Vous avez déjà signalé ce contenu.",
    own_content: "Impossible sur votre propre contenu.",
    moderation_state: "Ce contenu a changé entre-temps : rechargez la page.",
    comments_closed: "Ce fil de commentaires est fermé.",
    recommendations_refused: "Ce membre n'accepte pas les recommandations.",
    already_recommended: "Vous lui avez déjà recommandé cet item.",
    friendship_exists:
      "Vous êtes déjà amis, ou votre demande attend sa réponse.",
    member_blocked: "Vous avez bloqué ce membre : débloquez-le d'abord.",
    not_lendable: "Ce type de collection n'ouvre pas les prêts.",
    borrower_not_friend:
      "Ce membre n'est pas votre ami : prêtez-lui sous un simple nom, ou invitez-le d'abord.",
    loan_exceeds_lot:
      "Il ne reste pas assez d'exemplaires disponibles dans ce lot.",
    gift_state: "Ce cadeau est déjà remis : il ne se modifie plus.",
    reservation_exceeds_lot:
      "Il ne reste pas assez d'exemplaires à réserver : un autre ami a été plus rapide.",
    friend_links_limit:
      "Vous avez déjà 10 liens d'ami valides : révoquez-en un d'abord.",
    blocked: "Ce membre n'accepte pas vos interactions.",
    author_not_named:
      "Ce contenu ne nomme pas son auteur : il ne se bloque pas, signalez-le.",
    terms_required:
      "Acceptez les conditions d'utilisation pour créer votre compte.",
    terms_outdated:
      "Les conditions d'utilisation viennent de changer : relisez-les, puis acceptez la nouvelle version.",
    terms_pending:
      "Les conditions d'utilisation ont changé : acceptez-les avant de continuer.",
    challenge_failed:
      "La vérification anti-robot a échoué ou expiré : réessayez.",
    notice_state: "Ce signalement est déjà décidé.",
    appeal_exists: "Une contestation de cette décision est déjà en cours.",
    appeal_state:
      "Cette contestation ne peut plus changer : le contenu n'est plus masqué, ou la décision est prise.",
    own_decision:
      "Un autre modérateur, ou un administrateur, décide de la contestation de votre propre masquage.",
    item_merged: "Cette fiche a été fusionnée dans une autre.",
    merge_types: "Ces deux fiches ne sont pas du même type.",
  },
};
