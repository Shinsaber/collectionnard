import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useAuthStore } from "@/stores/auth";

/** Icônes de navigation (tracés au trait des maquettes, viewBox 24). */
export const NAV_ICONS = {
  home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  catalog: "M4 3h6v18H4zM12 6h5v15h-5zM19 7l2 13",
  collections: "M6 3h12v18l-6-4-6 4z",
  more: "M4 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M10.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M17 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0",
  types: "M12 2l9 5v10l-9 5-9-5V7zM12 12l9-5M12 12v10M12 12L3 7",
  stats: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  proposals: "M4 4h16v12H8l-4 4zM8 9h8M8 12h5",
  members:
    "M12 11a4 4 0 1 0 0-8a4 4 0 1 0 0 8M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1",
  loans: "M4 12h11M11 8l4 4-4 4M20 4v16",
  offline:
    "M3 3l18 18M8.6 8.6A5 5 0 0 0 7 18h10.6M20.4 16.4A4 4 0 0 0 18 9a6 6 0 0 0-7.7-3.8",
  importExport: "M12 3v12M7 10l5 5 5-5M4 21h16",
  recommendations: "M22 2L11 13M22 2l-7 20-4-9-9-4z",
  moderation: "M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6zM9 12l2 2 4-4",
  scan: "M4 5v14M8 5v14M12 5v9M16 5v14M20 5v9M12 17v2M20 17v2",
  images: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9a1.5 1.5 0 1 0 0 .01",
  domains: "M12 3l9 5-9 5-9-5zM3 12.5l9 5 9-5M3 16.5l9 5 9-5",
  legal: "M6 3h9l3 3v15H6zM15 3v3h3M9 11h6M9 15h6M9 7h3",
  users:
    "M9 11a4 4 0 1 0 0-8a4 4 0 1 0 0 8M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M16 3.5a4 4 0 0 1 0 7M22 21v-1a6 6 0 0 0-4-5.7",
  external:
    "M7 18a5 5 0 0 1-.6-9.96A6 6 0 0 1 18 9a4 4 0 0 1 0 9zM12 11v6M9 14l3 3 3-3",
  admin:
    "M4 7h10M18 7h2M14 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M4 17h2M10 17h10M6 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  /** Graphe d'un item (hors navigation, même jeu de tracés). */
  graph:
    "M4 6a2 2 0 1 0 4 0a2 2 0 1 0-4 0M16 6a2 2 0 1 0 4 0a2 2 0 1 0-4 0M10 19a2 2 0 1 0 4 0a2 2 0 1 0-4 0M7 7.8l4 9.4M17 7.8l-4 9.4",
} as const;

export type NavIconName = keyof typeof NAV_ICONS;

export interface NavLink {
  to: string;
  label: string;
  icon: NavIconName;
}

/** Lien « Types » du menu : son premier onglet ; les autres sortes de types l'activent aussi. */
const TYPES_PATH = "/admin/item-types";

/** Un lien est actif sur sa route et ses sous-routes (`/items` couvre `/items/:id`) ; `/` seulement sur elle-même. */
export function isNavActive(to: string, path: string): boolean {
  if (to === "/") return path === "/";
  if (to === TYPES_PATH) return /^\/admin\/[a-z]+-types(\/|$)/.test(path);
  return path === to || path.startsWith(`${to}/`);
}

/** Section « Plus » de la barre d'onglets mobile : statistiques, hors ligne et pages d'administration. */
export function isMoreActive(path: string): boolean {
  return (
    path.startsWith("/admin") ||
    isNavActive("/scan", path) ||
    isNavActive("/stats", path) ||
    isNavActive("/members", path) ||
    isNavActive("/loans", path) ||
    isNavActive("/recommendations", path) ||
    isNavActive("/proposals", path) ||
    isNavActive("/moderation", path) ||
    isNavActive("/offline", path)
  );
}

export function useNavigation() {
  const { t } = useI18n();
  const auth = useAuthStore();

  const mainLinks = computed<NavLink[]>(() => [
    { to: "/", label: t("layout.nav.dashboard"), icon: "home" },
    { to: "/items", label: t("layout.nav.catalog"), icon: "catalog" },
    {
      to: "/collections",
      label: t("layout.nav.collections"),
      icon: "collections",
    },
    { to: "/scan", label: t("layout.nav.scan"), icon: "scan" },
    { to: "/stats", label: t("layout.nav.stats"), icon: "stats" },
    { to: "/proposals", label: t("layout.nav.proposals"), icon: "proposals" },
    { to: "/members", label: t("layout.nav.members"), icon: "members" },
    { to: "/loans", label: t("layout.nav.loans"), icon: "loans" },
    {
      to: "/recommendations",
      label: t("layout.nav.recommendations"),
      icon: "recommendations",
    },
    { to: "/offline", label: t("layout.nav.offline"), icon: "offline" },
  ]);

  /** Liens de la feuille « Plus » (mobile), avant l'administration. */
  const sheetLinks = computed<NavLink[]>(() => [
    { to: "/scan", label: t("layout.nav.scan"), icon: "scan" },
    { to: "/stats", label: t("layout.nav.stats"), icon: "stats" },
    { to: "/proposals", label: t("layout.nav.proposals"), icon: "proposals" },
    { to: "/members", label: t("layout.nav.members"), icon: "members" },
    { to: "/loans", label: t("layout.nav.loans"), icon: "loans" },
    {
      to: "/recommendations",
      label: t("layout.nav.recommendations"),
      icon: "recommendations",
    },
    { to: "/offline", label: t("layout.nav.offline"), icon: "offline" },
  ]);

  /** Onglets mobiles : libellés courts (le 4ᵉ onglet, « Plus », ouvre une feuille). */
  const tabLinks = computed<NavLink[]>(() => [
    { to: "/", label: t("layout.nav.dashboard"), icon: "home" },
    { to: "/items", label: t("layout.nav.catalog"), icon: "catalog" },
    {
      to: "/collections",
      label: t("layout.nav.collectionsTab"),
      icon: "collections",
    },
  ]);

  /** Section « Administration » : tout pour un admin ; les sources externes pour un contributeur, la
   * modération pour un modérateur. */
  const allAdminLinks = computed<
    (NavLink & { contributor?: boolean; moderator?: boolean })[]
  >(() => [
    {
      to: "/moderation",
      label: t("layout.nav.moderation"),
      icon: "moderation",
      moderator: true,
    },
    { to: "/admin/users", label: t("layout.nav.users"), icon: "users" },
    { to: "/admin/domains", label: t("layout.nav.domains"), icon: "domains" },
    { to: TYPES_PATH, label: t("layout.nav.types"), icon: "types" },
    {
      to: "/admin/import-export",
      label: t("layout.nav.importExport"),
      icon: "importExport",
    },
    {
      to: "/admin/external-import",
      label: t("layout.nav.externalImport"),
      icon: "external",
      contributor: true,
    },
    { to: "/admin/images", label: t("layout.nav.images"), icon: "images" },
    { to: "/admin/legal", label: t("layout.nav.legal"), icon: "legal" },
  ]);

  const adminLinks = computed<NavLink[]>(() =>
    auth.isAdmin
      ? allAdminLinks.value
      : allAdminLinks.value.filter(
          (l) =>
            (l.contributor && auth.canEditCatalog) ||
            (l.moderator && auth.canModerate),
        ),
  );

  return { mainLinks, tabLinks, sheetLinks, adminLinks };
}
