// Catalogue « merge » (anglais) : fusion de doublons (version 1.0, lot 7).
export default {
  action: "Merge a duplicate…",
  title: "Merge a duplicate",
  step: "Step {n} of 2",
  steps: { find: "Find the duplicate", check: "Check" },
  help: "Look for the other record of the same work. Nothing changes before the next step.",
  preview: "See what changes",
  keep: "Record to keep",
  keepHelp: "The other disappears; its old address will lead to the kept one.",
  current: "Open record",
  duplicate: "Record found",
  createdOn: "created on {date}",
  conflicts: "Different information",
  conflictsHelp:
    "Empty fields of the kept record are filled from the other. For these, choose.",
  noConflict:
    "No conflicting information: empty fields of the kept record are filled from the other.",
  fromKept: "kept record",
  fromRetired: "removed record",
  effects: "What moves to the kept record",
  nothing: "Nothing else to move.",
  counts: {
    relations_moved: "{n} relation | {n} relation | {n} relations",
    relations_merged:
      "{n} relation already there, joined | {n} relation already there, joined | {n} relations already there, joined",
    relations_removed:
      "{n} relation between the two records, removed | {n} relation between the two records, removed | {n} relations between the two records, removed",
    lots: "{n} lot in members' collections | {n} lot in members' collections | {n} lots in members' collections",
    reviews_moved: "{n} review | {n} review | {n} reviews",
    reviews_removed:
      "{n} review removed, its author has a later one (they are told) | {n} review removed, its author has a later one (they are told) | {n} reviews removed, their authors have a later one (they are told)",
    articles: "{n} article | {n} article | {n} articles",
    recommendations:
      "{n} recommendation | {n} recommendation | {n} recommendations",
    proposals:
      "{n} proposal or report | {n} proposal or report | {n} proposals or reports",
  },
  irreversible: "A merge cannot be undone.",
  submit: "Merge",
  done: "Records merged.",
};
