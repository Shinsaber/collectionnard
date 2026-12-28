import type fr from "../fr/errors";

const en: typeof fr = {
  unknown: "Unknown error",
  network: "Server unreachable",
  required: "This field is required",
  requiredOneOf: "Fill in at least one of these fields: {fields}",
  check: {
    type: "Expected type: {type}",
    enum: "Value not allowed",
    pattern: "Expected format: {hint}",
    minLength: "At least {n} character | At least {n} characters",
    maxLength: "At most {n} character | At most {n} characters",
    minimum: "Minimum value: {n}",
    maximum: "Maximum value: {n}",
    date: "Invalid date (YYYY-MM-DD)",
    uri: "Invalid URL",
    email: "Invalid email address",
    minItems: "At least {n} item | At least {n} items",
    maxItems: "At most {n} item | At most {n} items",
    uniqueItems: "Duplicate items",
    requiredKey: "« {key} » is required",
    keyPattern: "Key not allowed: {key}",
    unknownKey: "Unexpected key: {key}",
    json: "Invalid JSON",
    jsonAt: "Invalid JSON (line {line}, column {column})",
    types: {
      string: "text",
      integer: "whole number",
      number: "number",
      boolean: "yes / no",
      array: "list",
      object: "object",
    },
  },
  api: {
    bad_request: "Invalid request",
    unauthorized: "Authentication required or invalid credentials",
    forbidden: "Action not allowed for your role",
    not_found: "Not found",
    conflict: "Conflict: this element already exists or is still in use",
    payload_too_large: "File or request too large",
    image_too_large:
      "Image too large (25 megapixels at most): shrink it before sending.",
    upload_quota: "Image upload quota reached for this hour: try again later.",
    storage_quota:
      "You have used up the room kept for your images: remove some you no longer use first.",
    validation_error: "Invalid data",
    rate_limited: "Too many attempts, please retry in a moment",
    timeout: "The server took too long to respond",
    internal: "Internal server error",
    connector_unavailable:
      "Types not found in the catalogue: {missing}. Install or update the domain from Administration → Domains.",
    external_unavailable:
      "External source (Wikidata, BnF) unreachable, try again later",
    item_type_not_allowed:
      "This item type is not accepted by this collection or its type",
    invalid_sort:
      "Impossible sort: sorting by an attribute requires a collection that accepts a single item type",
    invalid_quantity:
      "Impossible quantity: from 1 to 100,000 copies, and a split lot keeps at least one",
    lot_lent: "One of these lots is on loan: end its loans first.",
    attributes_too_large:
      "The details of this copy are too long (16 KiB at most): shorten them.",
    import_running:
      "An import is already running on your account: wait for it to finish.",
    lots_not_mergeable:
      "Only two different lots of the same item can be merged",
    account_disabled:
      "This account is disabled: contact an admin of the instance.",
    invalid_invitation:
      "This invitation link is no longer valid (already used, expired or withdrawn).",
    account_exists: "This username or email address is already in use.",
    invalid_username:
      "Username: 2 to 100 letters, digits, « _ », « . » or « - ».",
    invalid_email: "Invalid email address.",
    weak_password: "Password too short (at least 8 characters) or too long.",
    invalid_reset_link:
      "This reset link is no longer valid: ask an admin for a new one.",
    wrong_password: "Current password is incorrect.",
    self_lockout:
      "You cannot disable your own account or remove your own admin role.",
    last_admin: "The instance must keep at least one active admin.",
    invitation_used:
      "This invitation has been used: it can no longer be withdrawn.",
    proposal_state: "This proposal changed state meanwhile: reload the page.",
    proposal_quota: "Too many proposals waiting: wait for their review.",
    proposal_invalid:
      "The proposal fails the catalogue checks (invalid fields).",
    proposal_conflict:
      "Records changed since the proposal: resolve the conflicts.",
    proposal_meta_types: "A proposal changes items and relations only.",
    own_proposal: "Nobody reviews their own proposals.",
    reviews_closed: "Reviews are closed on this item type.",
    report_exists: "You already reported this content.",
    own_content: "Not possible on your own content.",
    moderation_state: "This content changed meanwhile: reload the page.",
    comments_closed: "This comment thread is closed.",
    recommendations_refused: "This member does not accept recommendations.",
    already_recommended: "You already recommended this item to them.",
    friendship_exists:
      "You are already friends, or your request is awaiting an answer.",
    member_blocked: "You blocked this member: unblock them first.",
    not_lendable: "This type of collection does not open loans.",
    borrower_not_friend:
      "This member is not your friend: lend under a mere name, or invite them first.",
    loan_exceeds_lot: "Not enough copies left to lend in this lot.",
    gift_state:
      "This gift is already handed over: it can no longer be changed.",
    reservation_exceeds_lot:
      "Not enough copies left to reserve: another friend was quicker.",
    friend_links_limit:
      "You already have 10 valid friend links: revoke one first.",
    blocked: "This member does not accept your interactions.",
    author_not_named:
      "This content does not name its author: it cannot be blocked, report it instead.",
    terms_required: "Accept the terms of use to create your account.",
    terms_outdated:
      "The terms of use have just changed: read them again, then accept the new version.",
    terms_pending:
      "The terms of use have changed: accept them before you go on.",
    challenge_failed: "The anti-robot check failed or expired: try again.",
    notice_state: "This notice is already decided.",
    appeal_exists: "An appeal of this decision is already open.",
    appeal_state:
      "This appeal can no longer change: the content is no longer hidden, or the decision is made.",
    own_decision:
      "Another moderator, or an admin, decides on the appeal of your own hide.",
    item_merged: "This record was merged into another one.",
    merge_types: "These two records are not of the same type.",
  },
};

export default en;
