// "appeals" catalogue (English): statement of reasons of a hide and its appeal (Phase 8, lot 4b; regulation (EU)
// 2022/2065, art. 17 and 20).
export default {
  grounds: {
    terms: "Rules of the terms of use",
    illegal: "Illegal content",
  },
  groundPrompt: "Ground of the decision",
  decision: {
    title: "Moderation decision",
    intro:
      "One of your contents was hidden by the moderation. Here are the reasons for this decision.",
    kind: "Your {kind}, hidden on {date}",
    reason: "Reason",
    ground: "Ground",
    noGround: "Not stated (decision older than this record)",
    human: "Decision made by a moderator, without automated processing.",
    excerpt: "Content at the time of the decision",
    stillHidden: "The content is still hidden.",
    restored: "The content has been restored since.",
    openItem: "Open the item",
    redress:
      "You can contest this decision below: another moderator, or an admin, examines it again. You can also turn to a certified out-of-court dispute settlement body, or to the courts.",
    unknown: "No moderation decision concerns this content.",
  },
  appeal: {
    title: "Contest the decision",
    message: "Why does the decision seem unjustified to you?",
    help: "At least 10 characters. Another moderator, or an admin, will answer.",
    submit: "Send the appeal",
    sent: "Appeal sent.",
    open: "Appeal sent on {date}, waiting for an answer.",
    upheld: "Appeal rejected on {date}: the decision stands.",
    overturned: "Appeal granted on {date}: the content is restored.",
    yours: "Your appeal",
    answer: "Answer of the moderation",
  },
  moderation: {
    tab: "Appeals",
    empty: "No appeal.",
    onlyOpen: "Waiting only",
    by: "Appeal by {name}",
    hiddenBy: "Hidden by {name} on {date}",
    message: "Message of the author",
    own: "You hid this content: another moderator, or an admin, decides on its appeal.",
    upheld: "Keep it hidden",
    overturned: "Restore the content",
    decision: "Reasons, read by the author",
    save: "Save the decision",
    saved: "Decision saved.",
    status: { upheld: "Hide upheld", overturned: "Content restored" },
  },
};
