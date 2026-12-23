// "notifications" catalog (English): in-app notifications (P4-3c).
import type fr from "../fr/notifications";

const en: typeof fr = {
  title: "Notifications",
  open: "Notifications ({n} unread)",
  none: "No notification.",
  markAll: "Mark all as read",
  toReview:
    "no proposal to review | 1 proposal to review | {n} proposals to review",
  toModerate:
    "no content to moderate | 1 content to moderate | {n} contents to moderate",
  kinds: {
    proposal_accepted: "{by} accepted “{title}”",
    proposal_rejected: "{by} rejected “{title}”",
    proposal_changes_requested: "{by} requests changes on “{title}”",
    proposal_comment: "{by} wrote on “{title}”",
    review_hidden: "One of your reviews was hidden by the moderation: {reason}",
    review_restored: "One of your reviews was restored by the moderation",
    review_merged:
      "Two records were merged: of your two reviews, the latest is kept",
    review_comment: "{by} commented on a review",
    comment_hidden:
      "One of your comments was hidden by the moderation: {reason}",
    comment_restored: "One of your comments was restored by the moderation",
    article_published: "Your article was published",
    article_rejected: "Your article was refused: {reason}",
    article_hidden:
      "One of your articles was hidden by the moderation: {reason}",
    article_restored: "One of your articles was restored by the moderation",
    profile_hidden: "Your profile was hidden by the moderation: {reason}",
    profile_restored: "Your profile was restored by the moderation",
    appeal_upheld: "Your appeal was rejected: {decision}",
    appeal_overturned:
      "Your appeal was granted, the content is restored: {decision}",
    article_comment: "{by} commented on an article",
    recommendation: "{by} recommends an item to you",
    friend_request: "{by} would like to be friends",
    friend_accepted: "You and {by} are now friends",
    loan_started: "{by} lent you an item",
    loan_overdue: "Overdue loan: {borrower}",
    gift_given: "{by} gave you a gift from your list",
    gift_received: "{by} received your gift",
    gift_declined:
      "{by} says they did not receive your gift: the reservation is cancelled",
    gift_expiring: "Your reservation for {by} expires on {date}",
    gift_left_list: "A gift reserved for {by} left their list",
    loan_overdue_borrowed: "{by} is waiting for a loan to come back",
  },
  someone: "A moderator",
  reviewAuthor: "The author of the review",
  member: "A member",
};

export default en;
