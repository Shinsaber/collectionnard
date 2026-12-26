import {
  createRouter,
  createWebHistory,
  type RouteLocationNormalized,
} from "vue-router";
import { nextTick } from "vue";
import { termsGate } from "@/api/client";
import { installOverlayBack } from "@/lib/overlayBack";
import { setRouteTitle } from "@/composables/usePageTitle";
import { useAuthStore } from "@/stores/auth";
import { useOfflineStore } from "@/stores/offline";

const PublicLayout = () => import("@/components/layout/PublicLayout.vue");

// Avant createWebHistory : un retour qui ferme une fenêtre ne doit pas atteindre le routeur.
const overlayBack = installOverlayBack();

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: "/login",
      name: "login",
      component: () => import("@/views/LoginView.vue"),
      meta: { public: true },
    },
    {
      path: "/register",
      name: "register",
      component: () => import("@/views/RegisterView.vue"),
      meta: { public: true },
    },
    {
      path: "/reset-password",
      name: "reset-password",
      component: () => import("@/views/ResetPasswordView.vue"),
      meta: { public: true },
    },
    // Pages publiques (P4-2) : sans compte, hors de la coquille de l'application.
    {
      path: "/u/:username",
      component: PublicLayout,
      meta: { public: true },
      children: [
        {
          path: "",
          name: "public-profile",
          component: () => import("@/views/public/PublicProfileView.vue"),
          props: true,
          meta: { public: true },
        },
      ],
    },
    {
      path: "/c/:id",
      component: PublicLayout,
      meta: { public: true },
      children: [
        {
          path: "",
          name: "public-collection",
          component: () => import("@/views/public/PublicCollectionView.vue"),
          props: true,
          meta: { public: true },
        },
      ],
    },
    // Accueil des visiteurs (Phase 8, lot 6) : où mène « / » sans session.
    {
      path: "/welcome",
      component: PublicLayout,
      meta: { public: true },
      children: [
        {
          path: "",
          name: "welcome",
          component: () => import("@/views/public/WelcomeView.vue"),
          meta: { public: true },
        },
      ],
    },
    // Textes légaux de l'instance (Phase 8) : publics, avec ou sans session.
    {
      path: "/legal",
      component: PublicLayout,
      meta: { public: true },
      children: [
        {
          path: ":page(notice|terms|privacy|sources)",
          name: "legal",
          component: () => import("@/views/public/LegalView.vue"),
          meta: { public: true },
        },
      ],
    },
    // Signalement d'un contenu illicite par toute personne (Phase 8, lot 4) : public, avec ou sans session.
    {
      path: "/report",
      component: PublicLayout,
      meta: { public: true },
      children: [
        {
          path: "",
          name: "report",
          component: () => import("@/views/public/ReportView.vue"),
          meta: { public: true },
        },
        {
          path: "status",
          name: "report-status",
          component: () => import("@/views/public/ReportStatusView.vue"),
          meta: { public: true },
        },
      ],
    },
    // Nouvelle version des conditions à accepter : session requise, le garde y mène.
    {
      path: "/accept-terms",
      component: PublicLayout,
      children: [
        {
          path: "",
          name: "accept-terms",
          component: () => import("@/views/AcceptTermsView.vue"),
        },
      ],
    },
    {
      path: "/share",
      component: PublicLayout,
      meta: { public: true },
      children: [
        {
          path: "",
          name: "shared-collection",
          component: () => import("@/views/public/SharedCollectionView.vue"),
          meta: { public: true },
        },
      ],
    },
    {
      path: "/",
      component: () => import("@/components/layout/AppLayout.vue"),
      children: [
        {
          path: "",
          name: "dashboard",
          component: () => import("@/views/DashboardView.vue"),
        },
        // ── Catalogue ──
        {
          path: "items",
          name: "items",
          component: () => import("@/views/ItemsView.vue"),
        },
        {
          path: "items/:id",
          name: "item-detail",
          component: () => import("@/views/ItemDetailView.vue"),
          props: true,
        },
        {
          path: "items/:id/graph",
          name: "item-graph",
          component: () => import("@/views/GraphView.vue"),
          props: true,
        },
        // ── Scanner (docs/decisions.md § 8, M3) ──
        {
          path: "scan",
          name: "scan",
          component: () => import("@/views/ScanView.vue"),
        },
        // ── Collections ──
        {
          path: "collections",
          name: "collections",
          component: () => import("@/views/CollectionsView.vue"),
        },
        {
          path: "collections/:id",
          name: "collection-detail",
          component: () => import("@/views/CollectionDetailView.vue"),
          props: true,
        },
        // ── Administration ──
        // Listes des méta-types : une page à onglets, un onglet par sorte (chemins absolus gardés).
        {
          path: "admin/types",
          component: () => import("@/views/admin/TypesLayout.vue"),
          meta: { admin: true },
          redirect: "/admin/item-types",
          children: [
            {
              path: "/admin/item-types",
              name: "item-types",
              component: () => import("@/views/admin/ItemTypesView.vue"),
              meta: { admin: true },
            },
            {
              path: "/admin/relation-types",
              name: "relation-types",
              component: () => import("@/views/admin/RelationTypesView.vue"),
              meta: { admin: true },
            },
            {
              path: "/admin/collection-types",
              name: "collection-types",
              component: () => import("@/views/admin/CollectionTypesView.vue"),
              meta: { admin: true },
            },
            {
              path: "/admin/review-types",
              name: "review-types",
              component: () => import("@/views/admin/ReviewTypesView.vue"),
              meta: { admin: true },
            },
          ],
        },
        // Édition d'un méta-type (page dédiée, commune aux quatre sortes) : `new` ou un id.
        ...(["item", "relation", "collection", "review"] as const).map(
          (kind) => ({
            path: `admin/${kind}-types/:id`,
            name: `${kind}-type-editor`,
            component: () => import("@/views/admin/TypeEditorView.vue"),
            props: (route: RouteLocationNormalized) => ({
              kind,
              id: route.params.id === "new" ? undefined : route.params.id,
            }),
            meta: { admin: true },
          }),
        ),
        {
          path: "admin/import-export",
          name: "import-export",
          component: () => import("@/views/admin/ImportExportView.vue"),
          meta: { admin: true },
        },
        {
          path: "offline",
          name: "offline",
          component: () => import("@/views/OfflineView.vue"),
        },
        {
          path: "moderation",
          name: "moderation",
          component: () => import("@/views/ModerationView.vue"),
          meta: { moderation: true },
        },
        {
          path: "proposals",
          name: "proposals",
          component: () => import("@/views/ProposalsView.vue"),
        },
        {
          path: "proposals/:id",
          name: "proposal",
          component: () => import("@/views/ProposalDetailView.vue"),
          props: true,
        },
        {
          path: "members",
          name: "members",
          component: () => import("@/views/MembersView.vue"),
        },
        {
          // Le jeton d'un lien d'ami est dans la chaîne de requête, pas dans le chemin : les journaux
          // du serveur web gardent le chemin des pages demandées (audit S-010).
          path: "friend",
          name: "friend-link",
          component: () => import("@/views/FriendLinkView.vue"),
          props: (route) => ({
            token:
              typeof route.query.token === "string" ? route.query.token : "",
          }),
        },
        {
          path: "loans",
          name: "loans",
          component: () => import("@/views/LoansView.vue"),
        },
        {
          path: "recommendations",
          name: "recommendations",
          component: () => import("@/views/RecommendationsView.vue"),
        },
        // Exposé des motifs d'un masquage et sa contestation, par son auteur (Phase 8, lot 4b).
        {
          path: "decision/:kind(review|comment|article|profile)/:id",
          name: "moderation-decision",
          component: () => import("@/views/ModerationDecisionView.vue"),
          props: true,
        },
        {
          path: "stats",
          name: "stats",
          component: () => import("@/views/StatsView.vue"),
        },
        {
          path: "profile",
          name: "profile",
          component: () => import("@/views/ProfileView.vue"),
        },
        {
          path: "admin/users",
          name: "admin-users",
          component: () => import("@/views/admin/UsersView.vue"),
          meta: { admin: true },
        },
        {
          path: "admin/domains",
          name: "domains",
          component: () => import("@/views/admin/DomainsView.vue"),
          meta: { admin: true },
        },
        {
          path: "admin/legal",
          name: "admin-legal",
          component: () => import("@/views/admin/LegalAdminView.vue"),
          meta: { admin: true },
        },
        {
          path: "admin/images",
          name: "images",
          component: () => import("@/views/admin/ImagesView.vue"),
          meta: { admin: true },
        },
        {
          path: "admin/external-import",
          name: "external-import",
          // Membres aussi (P4-3b) : ils proposent la sélection au lieu de l'importer.
          component: () => import("@/views/admin/ExternalImportView.vue"),
        },
      ],
    },
  ],
});

overlayBack.attach(router);

router.beforeEach(async (to) => {
  const auth = useAuthStore();

  if (to.meta.public) return true;

  if (!auth.isAuthenticated) {
    // Lien ouvert sans session (lien d'ami…) : on y revient après la connexion. L'adresse de l'instance, elle, mène
    // à l'accueil des visiteurs (Phase 8, lot 6).
    return to.fullPath === "/"
      ? { name: "welcome" }
      : { name: "login", query: { redirect: to.fullPath } };
  }

  // Load user if not yet fetched
  if (!auth.user) {
    await auth.fetchMe();
    if (!auth.isAuthenticated) return { name: "login" };
  }

  // Serveur injoignable : seule la copie hors ligne des collections est consultable (lot E5c).
  if (!useOfflineStore().reachable && to.name !== "offline") {
    return { name: "offline" };
  }

  // Phase 8 : une version des conditions d'utilisation qui demande une acceptation passe avant toute autre page.
  const pending = auth.user?.pending_terms_version;
  if (pending && to.name !== "accept-terms") {
    return { name: "accept-terms", query: { redirect: to.fullPath } };
  }
  if (!pending && to.name === "accept-terms") return { name: "dashboard" };

  if (to.meta.catalog && !auth.canEditCatalog) {
    return { name: "dashboard" };
  }

  if (to.meta.moderation && !auth.canModerate) {
    return { name: "dashboard" };
  }

  if (to.meta.admin && !auth.isAdmin) {
    return { name: "dashboard" };
  }

  return true;
});

// Audit U-026 : chaque page a son titre (`layout.titles.<nom de route>`, précisé par `usePageTitle`), et le focus
// passe au contenu (`#contenu`), qu'un lecteur d'écran annonce. Rien au premier chargement, ni quand seule la
// requête change (page d'une liste, onglet).
router.afterEach((to, from, failure) => {
  if (failure) return;
  setRouteTitle(to.name);
  if (!from.matched.length || to.path === from.path) return;
  void nextTick(() =>
    document.getElementById("contenu")?.focus({ preventScroll: true }),
  );
});

// Audit S-026 : une écriture refusée parce qu'une nouvelle version des conditions attend (403 `terms_pending`, un
// onglet resté ouvert pendant la publication) relit le compte et mène à l'écran d'acceptation, avec le retour.
termsGate.onPending = async () => {
  const auth = useAuthStore();
  await auth.fetchMe();
  const current = router.currentRoute.value;
  if (auth.user?.pending_terms_version && current.name !== "accept-terms") {
    await router.push({
      name: "accept-terms",
      query: { redirect: current.fullPath },
    });
  }
};

export default router;
