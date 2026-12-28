import type fr from "../fr/account";

// "account" catalogue: accounts, invitations, profile (Phase 4, P4-0).
const en: typeof fr = {
  email: "Email address",
  displayName: "Display name",
  bio: "About",
  role: "Role",
  roles: {
    user: "Member",
    contributor: "Contributor",
    moderator: "Moderator",
    admin: "Admin",
  },
  avatarAlt: "Avatar of {name}",
  register: {
    subtitle: "Create your account",
    invalid:
      "This invitation link is no longer valid (already used, expired or withdrawn). Ask for a new one.",
    usernameHelp:
      "2 to 100 characters: letters, digits, « _ », « . » or « - ».",
    offlineCopyHelp:
      "To browse them without network. You can change this at any time in My account.",
    submit: "Create my account",
  },
  reset: {
    subtitle: "Choose a new password",
    submit: "Save the password",
    done: "Password changed: you can sign in.",
    incomplete:
      "This link is incomplete: its token is missing. Copy it in full, or ask an administrator for a new one.",
  },
  myData: {
    title: "My data",
    intro:
      "At any time, download everything the application keeps about you, change your email address or delete your account.",
    leaveIntro:
      "You refuse the new terms? Download everything the application keeps about you, then delete your account.",
    exportTitle: "Export my data",
    exportHelp:
      "A JSON file: your account, collections, reviews, comments, loans, gifts, friends, notifications…",
    export: "Download my data",
    emailTitle: "Email address",
    emailCurrent: "Current address: {email}",
    emailNew: "New address",
    emailSubmit: "Change address",
    emailChanged: "Email address changed.",
    deleteTitle: "Delete my account",
    deleteHelp:
      "Deletion is immediate and final. Your collections, loans, reserved gifts, friends and notifications go with the account; your catalogue contributions remain, without your name. As the law requires of the host, your email address is kept for five years and your username for one year, then erased; your password is not kept. Your username stays reserved for a year: nobody can sign up under it, you included, unless an administrator releases it.",
    delete: "Delete my account…",
    dialogTitle: "Delete my account",
    dialogExport:
      "Before leaving, download your data: nothing can be recovered.",
    erase: "Also erase my reviews, comments and articles",
    eraseHelp:
      "Without this box, they remain, anonymous: your ratings still count in the averages. With it, they are erased; a comment leaves its place empty in its discussion.",
    password: "Password",
    confirmDelete: "Delete for good",
    confirmQuestion: "Delete your account for good? This cannot be undone.",
    deleted: "Your account is deleted.",
  },
  password: {
    title: "Password",
    current: "Current password",
    new: "New password",
    confirm: "Confirm the password",
    help: "At least {n} characters.",
    tooShort: "Too short: at least {n} characters.",
    mismatch: "The two entries differ.",
    submit: "Change the password",
    saved: "Password changed; your other sessions are closed.",
  },
  profile: {
    title: "My profile",
    subtitle: "Account {username} · {email}",
    section: "Profile",
    security: "Security",
    avatarChoose: "Choose an avatar",
    avatarRemove: "Remove the avatar",
    saved: "Profile saved",
    hidden:
      "Your profile is hidden by the moderation: {reason}. You still see and edit it, but other members only see your username until the moderation restores it.",
    hiddenDecision: "See the decision and contest it",
  },
  link: {
    once: "This link is shown only once: copy it and pass it on yourself.",
    expires: "Valid until {date}, for a single use.",
    copy: "Copy the link",
    copied: "Copied",
    closeUncopied: "This link won't be shown again. Close without copying it?",
  },
  invitations: {
    title: "Invitations",
    help: "A single-use link lets someone create an account on this instance.",
    days: "Validity (days)",
    note: "Memo",
    notePlaceholder: "For whom? (optional)",
    create: "Create an invitation",
    none: "No invitation",
    by: "by {name}",
    pending: "Pending, until {date}",
    used: "Used by {name}",
    expired: "Expired",
    withdraw: "Withdraw the invitation",
    withdrawConfirm: "Withdraw this invitation? Its link will stop working.",
    linkTitle: "Invitation link",
  },
  users: {
    title: "Users",
    help: "Accounts of the instance: role, activation, password reset (a link to pass on, no email).",
    roleOf: "Role of {name}",
    active: "Active",
    activeOf: "Account of {name} active",
    resetLink: "Reset link",
    resetLinkFor: "Reset link for {name}",
    delete: "Delete",
    deleteFor: "Delete the account of {name}",
    deleteSelf: "Your own account is deleted from “My profile”.",
    deleteConfirm:
      "Delete the account of {name}? Their reviews, comments and articles are erased, their email address kept for five years and their username for one (an obligation of the host), their username reserved for a year. This cannot be undone.",
    deleted: "Account of {name} deleted.",
    resetLinkTitle: "Password reset for {name}",
    disable: "Disable",
    disableConfirm:
      "Disable the account of {name}? Their sessions are closed and they can no longer sign in. Reason, shown to them when they sign in:",
    saved: "Account of {name} updated",
    promoteConfirm:
      "Give the “{role}” role to {name}? The new rights apply immediately.",
    demoteConfirm:
      "Remove the “Admin” role from {name}? The account becomes “{role}”.",
  },
  reserved: {
    title: "Reserved usernames",
    help: "The username of a deleted account stays reserved for a year: nobody can sign up under it, not even its former holder, whom nothing allows to recognise. If you have recognised them, release their username before inviting them.",
    username: "Username",
    release: "Release",
    confirm:
      "Release the username “{name}”? Anyone invited will be able to sign up under it.",
    released: "The username “{name}” is released.",
    notReserved: "No username “{name}” is reserved.",
  },
};

export default en;
