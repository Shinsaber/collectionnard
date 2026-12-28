import type fr from "../fr/offline";

const en: typeof fr = {
  update: {
    title: "New version",
    message: "A new version of Collectionnard is available.",
    missing:
      "This part of the application could not be loaded: a new version has probably been published. Reload the page to continue; anything not saved will be lost.",
    reload: "Reload",
    later: "Later",
  },
  title: "Offline",
  subtitle: "Copy of my collections, available without network",
  dataOf: "Data from {date}",
  never: "No copy on this device yet",
  noCopy:
    "No offline copy on this device: ask for it in My profile, then open the app once with network.",
  copyTitle: "Offline copy",
  copyHelp:
    "To browse your collections without network, in a shop for example. The copy, thumbnails included, is kept on every device you sign in on, and erased when you sign out.",
  copyEnabled: "Keep an offline copy of my collections",
  copyOn: "Offline copy requested",
  copyOff: "Offline copy stopped",
  offlineNow: "No network",
  onlineNow: "Online",
  sync: "Synchronize",
  syncing: "Synchronizing…",
  banner: "No network: only the copy of your collections is available.",
  bannerLink: "Open the copy",
  retry: "Retry",
  search: "Title, number, ISBN…",
  searchLabel: "Search my collections",
  allCollections: "All",
  collectionFilter: "Filter by collection",
  results: "No item | {n} item | {n} items",
  more: "{n} more result: refine the search. | {n} more results: refine the search.",
  empty: "No item matches.",
  coversTitle: "Offline covers",
  coversHelp:
    "Light thumbnails of the items in your collections, kept on the device up to the chosen limit; beyond it, the least recently viewed are removed.",
  coversEnabled: "Keep covers",
  coversLimit: "Limit",
  coversUsage:
    "{count} cover, {size} of {limit} | {count} covers, {size} of {limit}",
  storageUsage: "Space used by the app: {size}",
  clear: "Clear",
  clearConfirm:
    "Delete the offline copy and covers from this device? They will be rebuilt at the next synchronization.",
  cleared: "Offline data deleted",
};

export default en;
