// "notices" catalog (English): notices of illegal content from anyone (Phase 8, lot 4).
import type fr from "../fr/notices";

const en: typeof fr = {
  title: "Report illegal content",
  intro:
    "This form is open to everyone, with or without an account. For a review or a comment that breaks the rules without being illegal, members have the “Report” button of the content.",
  url: "Address of the page",
  urlHelp: "The address of the page where the content is.",
  category: "Kind of content",
  categories: {
    hate: "Incitement to hatred or violence",
    harassment: "Harassment or threats",
    defamation: "Defamation or insult",
    child_abuse: "Child sexual abuse",
    terrorism: "Terrorist content",
    intellectual_property: "Infringement, copyright",
    privacy: "Breach of privacy, personal data",
    other: "Other illegal content",
  },
  explanation: "Why does this content seem illegal to you?",
  explanationHelp:
    "Point to the content precisely (the review, the comment, the photo…) and explain why it is illegal.",
  name: "Your name",
  email: "Your email address",
  optional: "optional for this kind of content",
  goodFaith:
    "I declare in good faith that the information in this notice is accurate and complete.",
  pharos:
    "Child sexual abuse or terrorist content can also be reported to the French authorities, on PHAROS.",
  submit: "Send the notice",
  solving: "Anti-robot check…",
  sent: "Notice received",
  sentIntro:
    "Thank you. The moderation will examine it promptly. Keep this link to follow its decision: it will not be shown again.",
  link: "Follow-up link",
  copy: "Copy the link",
  copied: "Link copied.",
  status: {
    title: "Follow-up of a notice",
    open: "Waiting for examination",
    actioned: "Content removed or hidden",
    dismissed: "No action",
    received: "Received on {date}",
    decided: "Decided on {date}",
    decision: "Reasons of the decision",
    invalid:
      "This follow-up link is unknown, or the notice was erased one year after its decision.",
    missing: "This follow-up link is incomplete.",
  },
  moderation: {
    tab: "Visitors",
    empty: "No notice from visitors.",
    onlyOpen: "Waiting only",
    openPage: "Open the reported page",
    anonymous: "Anonymous notifier (child sexual abuse)",
    decision: "Reasons, read by the notifier",
    actioned: "Content removed or hidden",
    dismissed: "No action",
    save: "Record the decision",
    saved: "Decision recorded.",
    received: "Received on {date}",
  },
};

export default en;
