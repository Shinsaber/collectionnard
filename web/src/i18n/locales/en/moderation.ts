import type fr from "../fr/moderation";

const en: typeof fr = {
  title: "Moderation",
  help: "Contents reported by members. No sanction is automatic: the summaries inform the decision.",
  queue: "To handle",
  log: "Journal",
  empty: "No reported content.",
  gone: "Content deleted since the report.",
  recap:
    "Hidden {recent} time in 90 days ({total} in all) | Hidden {recent} times in 90 days ({total} in all)",
  reporterDismissed:
    "no dismissed report | 1 dismissed report | {n} dismissed reports",
  hide: "Hide",
  restore: "Restore",
  dismiss: "Dismiss",
  reasonPrompt: "Reason of the hiding, shown to the author:",
  by: "by {name}",
  historyOf: "Record of {name}",
  openHistory: "{name}: see their record",
  logEmpty: "No decision yet.",
  noHistory: "Nothing of this member was moderated.",
  dismissedReports: "Their dismissed reports",
  commentBy: "Comment by {name}",
  inThreadOf: "In the thread of this review:",
  kinds: {
    review: "review",
    comment: "comment",
    article: "article",
    profile: "profile",
  },
  pendingArticles: "Articles to approve",
  noPendingArticles: "No article waiting.",
  publish: "Publish",
  reject: "Refuse",
  rejectPrompt: "Reason of the refusal, shown to the author:",
  inThreadOfArticle: "In the thread of this article:",
  actions: { hide: "Hidden", restore: "Restored", dismiss: "Dismissed" },
  confirm: {
    publish: "Publish this article? Its author will be told.",
    restore: "Restore this content? Its author will be told.",
    dismiss: "Dismiss the reports of this content?",
  },
  done: {
    publish: "Article published, author told",
    reject: "Article refused, author told",
    hide: "Content hidden, author told",
    restore: "Content restored, author told",
    dismiss: "Reports dismissed",
  },
};

export default en;
