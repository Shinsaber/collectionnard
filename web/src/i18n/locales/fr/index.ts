// Catalogue français — langue de référence : sa forme (`Messages`) est imposée aux autres
// langues par le compilateur. Un fichier par espace de noms (`t("items.title")`…).
import account from "./account";
import admin from "./admin";
import articles from "./articles";
import auth from "./auth";
import batch from "./batch";
import groups from "./groups";
import collections from "./collections";
import common from "./common";
import dashboard from "./dashboard";
import errors from "./errors";
import friends from "./friends";
import gifts from "./gifts";
import graph from "./graph";
import history from "./history";
import items from "./items";
import layout from "./layout";
import legal from "./legal";
import merge from "./merge";
import loans from "./loans";
import moderation from "./moderation";
import appeals from "./appeals";
import notices from "./notices";
import welcome from "./welcome";
import notifications from "./notifications";
import offline from "./offline";
import proposals from "./proposals";
import recommendations from "./recommendations";
import reviews from "./reviews";
import scan from "./scan";
import schema from "./schema";
import sharing from "./sharing";
import stats from "./stats";

const fr = {
  account,
  admin,
  articles,
  auth,
  batch,
  groups,
  collections,
  common,
  dashboard,
  errors,
  friends,
  gifts,
  graph,
  history,
  items,
  layout,
  legal,
  merge,
  loans,
  moderation,
  appeals,
  notices,
  welcome,
  notifications,
  offline,
  proposals,
  recommendations,
  reviews,
  scan,
  schema,
  sharing,
  stats,
};

export type Messages = typeof fr;

export default fr;
