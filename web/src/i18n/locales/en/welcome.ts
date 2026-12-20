import type fr from "../fr/welcome";

// "welcome" catalogue (English): welcome page of the visitors (Phase 8, lot 6).
const en: typeof fr = {
  title: "The catalog of your collections",
  intro:
    "Collectionnard lists what you collect — series and films, books, comics and manga, music, video games — from a catalog shared and enriched by its members.",
  featuresTitle: "What you do here",
  features: {
    catalogue: {
      title: "A shared catalog",
      text: "Works, editions, episodes and tracks, linked together, completed from open databases (Wikidata, BnF, MusicBrainz).",
    },
    copies: {
      title: "Your copies",
      text: "Condition, price, photos and place of each copy, available even offline.",
    },
    friends: {
      title: "Among friends",
      text: "Collections shared with whom you choose, tracked loans, wish lists where your friends book a gift.",
    },
    reviews: {
      title: "Reviews and recommendations",
      text: "Rate a work, comment, recommend it to a member; the moderation keeps watch.",
    },
  },
  join: {
    title: "Join the instance",
    text: "Joining is by invitation: ask a member or the administrator of the instance for a link.",
    login: "Sign in",
  },
  privacy:
    "No audience measurement, no advertising, no call to another site: your data stays on this server.",
  privacyLink: "Privacy policy",
};

export default en;
