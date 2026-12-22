// "legal" catalog (English): legal texts of the instance (Phase 8, lot 1).
import type fr from "../fr/legal";

const en: typeof fr = {
  kinds: {
    legal_notice: "Legal notice",
    terms: "Terms of use",
    privacy: "Privacy",
    sources: "Sources and licences",
  },
  footer: "Legal information",
  report: "Report content",
  version: "Version {version}, published on {date}",
  otherLang:
    "This text is not translated yet: it is shown in its original language.",
  notPublished: "This text is not published yet.",
  storage: {
    title: "Storage on your device",
    intro:
      "What the application keeps in your browser. Nothing is used to track you; only the session tokens are sent to the server.",
    area: "Storage",
    lifetime: "Lifetime",
    exemption: "No consent needed, because it is",
    areas: {
      local: "Local storage",
      session: "Tab storage",
      indexedDB: "IndexedDB database",
      cache: "Browser cache",
    },
    exemptions: {
      authentication: "needed for authentication",
      preference: "keeping a choice you made",
      requested: "serving a feature you asked for",
    },
    lifetimes: {
      logout: "until you sign out",
      tab: "as long as the tab",
      persistent: "until you clear the site data",
      update: "until the next version of the application",
    },
    purposes: {
      session:
        "Account whose session is open on this device (its identifier, no secret); the session itself lives in a cookie only the server reads",
      pendingLogout:
        "Sign-out made without network, still to be sent to the server: sent when the network is back, then erased",
      legacyAccessToken:
        "Former session token, written by an earlier version: erased when this one starts",
      legacyRefreshToken:
        "Former renewal token, written by an earlier version: erased when this one starts",
      lang: "Language of the interface",
      theme: "Light or dark theme",
      cropBeforeUpload: "Whether to crop an image before sending it",
      catalogFilters: "Catalogue filter panel open or closed",
      offlineCoverSettings: "Settings of the covers kept offline",
      scanEntries: "Codes read on the “Scan” page",
      offlineDb: "Offline copy of your collections",
      offlineCovers: "Covers kept offline",
      appShell: "Application files, to open it offline",
    },
  },
  thirdParty: {
    title: "Software and fonts",
    intro:
      "The application is built with this free software and these fonts, each under its own licence.",
    fullTexts: "Full texts of the licences",
    unavailable:
      "The list is produced when the application is built: it is missing in development.",
  },
  register: {
    accept: "I am old enough and I accept the {link}.",
    link: "terms of use",
  },
  accept: {
    title: "Terms of use",
    intro:
      "The terms of use have changed. Read them, then accept them to continue.",
    submit: "I accept the terms of use",
    logout: "Sign out",
    refuse:
      "You do not accept them? Sign out, or download your data and delete your account below; you can also write to the address of the legal notice.",
    accepted: "Thank you, terms accepted.",
    changed:
      "A new version has just been published: here it is, read it before accepting.",
  },
  admin: {
    title: "Legal texts",
    intro:
      "Each publication creates a new version, at once visible to all; the previous ones remain readable.",
    current: "Version {version}, published on {date}",
    none: "No version published.",
    lang: "Language",
    text: "Text ({lang})",
    write: "Write",
    preview: "Preview",
    emptyPreview: "Nothing to show.",
    fromTemplate: "Start from the template",
    templateConfirm:
      "Replace the {lang} text with the template? What you wrote in this language will be lost.",
    placeholders:
      "The text still contains passages in square brackets to fill in.",
    requiresAcceptance: "Ask members to accept this version",
    requiresHint:
      "For a significant change; a correction of form need not be accepted again.",
    publish: "Publish version {version}",
    publishConfirm:
      "Publish version {version}? It will at once be visible to all.",
    publishConfirmAccept:
      "Publish version {version}? It will at once be visible to all, and every member will have to accept it on their next visit.",
    published: "Version {version} published.",
    leaveConfirm: "Leave without publishing? Your changes will be lost.",
  },
};

export default en;
