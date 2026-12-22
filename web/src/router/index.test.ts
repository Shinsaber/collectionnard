import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => ({
  authApi: { login: vi.fn(), logout: vi.fn(), me: vi.fn() },
  meApi: {},
  offlineApi: { snapshot: vi.fn() },
  extractApiError: () => ({ message: "" }),
  termsGate: { onPending: () => {} },
}));

import { authApi, termsGate } from "@/api/client";
import { closeSession, openSession } from "@/api/session";
import router from "./index";

// Audit S-010 : le jeton d'un lien d'ami est dans la chaîne de requête de la page (`/friend?token=…`), plus
// dans son chemin, que le journal du serveur web garde.
describe("routeur — lien d'ami", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
  });
  afterEach(() => {
    window.history.replaceState({}, "", "/");
  });

  it("donne à la page le jeton lu dans la chaîne de requête", () => {
    const route = router.resolve("/friend?token=tok-123");
    expect(route.name).toBe("friend-link");
    const record = route.matched[route.matched.length - 1]!;
    const props = record.props.default as (r: typeof route) => unknown;
    expect(props(route)).toEqual({ token: "tok-123" });
    expect(props(router.resolve("/friend"))).toEqual({ token: "" });
  });

  // Retirée le 2026-11-14 (décision du mainteneur) : la redirection des liens émis sous l'ancienne forme.
  it("ne mène plus à la page d'un lien d'ami depuis l'ancienne forme `/friend/:token`", async () => {
    await router.push("/friend/tok-123");
    const current = router.currentRoute.value;
    expect(current.name).toBe("login");
    const back = router.resolve(current.query.redirect as string);
    expect(back.name).not.toBe("friend-link");
    expect(back.matched).toEqual([]);
  });
});

// Audit U-026 : aucun titre par page, et le focus restait sur le lien activé (ou tombait sur `body`) : un
// changement de page n'était pas annoncé.
describe("routeur — titre et focus à chaque page", () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    localStorage.clear();
    const { useAuthStore } = await import("@/stores/auth");
    const auth = useAuthStore();
    auth.token = "jeton";
    auth.user = {
      id: "u1",
      username: "camille",
      email: "",
      role: "admin",
      created_at: "",
      updated_at: "",
    };
    // `localStorage.clear()` efface aussi la langue mémorisée des tests (`tests/setup.ts`).
    const { useLang } = await import("@/composables/useLang");
    await useLang().setLang("fr");
    document.body.innerHTML =
      '<button id="lien">lien</button><main id="contenu" tabindex="-1"></main>';
    await router.push("/");
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("chaque route nommée a son titre", async () => {
    const { i18n } = await import("@/i18n");
    const names = router
      .getRoutes()
      .map((r) => r.name)
      .filter((n): n is string => typeof n === "string");
    expect(names.length).toBeGreaterThan(30);
    const missing = names.filter(
      (n) => !i18n.global.te(`layout.titles.${n}`, "fr"),
    );
    expect(missing).toEqual([]);
  });

  it("pose le titre de la page et place le focus sur le contenu", async () => {
    document.getElementById("lien")!.focus();
    await router.push("/collections");
    await new Promise((r) => setTimeout(r));
    expect(document.title).toBe("Mes collections · Collectionnard");
    expect(document.activeElement?.id).toBe("contenu");
  });

  it("ne déplace pas le focus quand seule la requête change", async () => {
    await router.push("/collections");
    await new Promise((r) => setTimeout(r));
    document.getElementById("lien")!.focus();
    await router.push("/collections?page=2");
    await new Promise((r) => setTimeout(r));
    expect(document.activeElement?.id).toBe("lien");
    expect(document.title).toBe("Mes collections · Collectionnard");
  });
});

// Phase 8 : une version des conditions d'utilisation qui demande une acceptation passe avant toute autre page ; les
// textes légaux restent lisibles, avec ou sans session.
describe("routeur — conditions d'utilisation à accepter", () => {
  async function signIn(pending?: number) {
    setActivePinia(createPinia());
    localStorage.clear();
    const { useAuthStore } = await import("@/stores/auth");
    const auth = useAuthStore();
    auth.token = "jeton";
    auth.user = {
      id: "u1",
      username: "camille",
      email: "",
      role: "user",
      pending_terms_version: pending,
      created_at: "",
      updated_at: "",
    };
    // Le routeur est partagé entre les tests : on part d'une page publique, pour que chaque navigation ait lieu.
    await router.push("/legal/notice");
    return auth;
  }
  afterEach(() => {
    closeSession();
    window.history.replaceState({}, "", "/");
  });

  it("mène à l'acceptation, avec le retour vers la page demandée", async () => {
    await signIn(3);
    await router.push("/collections?page=2");
    const current = router.currentRoute.value;
    expect(current.name).toBe("accept-terms");
    expect(current.query.redirect).toBe("/collections?page=2");
  });

  it("laisse lire les textes légaux pendant ce temps", async () => {
    await signIn(3);
    await router.push("/legal/terms");
    expect(router.currentRoute.value.name).toBe("legal");
  });

  // Audit S-026 : un onglet ouvert pendant la publication d'une nouvelle version ne repasse pas par le garde ; le
  // serveur refuse son écriture (403 `terms_pending`), le compte relu mène à l'écran d'acceptation, avec le retour.
  it("mène à l'acceptation quand le serveur refuse une écriture", async () => {
    const auth = await signIn();
    openSession("jeton", "u1"); // fetchMe reprend le jeton de la session
    await router.push("/collections?page=2");
    expect(router.currentRoute.value.name).toBe("collections");
    vi.mocked(authApi.me).mockResolvedValueOnce({
      ...auth.user!,
      pending_terms_version: 4,
    });
    await termsGate.onPending();
    expect(authApi.me).toHaveBeenCalled();
    expect(router.currentRoute.value.name).toBe("accept-terms");
    expect(router.currentRoute.value.query.redirect).toBe(
      "/collections?page=2",
    );
  });

  it("reste sur la page quand le compte relu n'a plus rien à accepter", async () => {
    const auth = await signIn();
    openSession("jeton", "u1");
    await router.push("/collections");
    vi.mocked(authApi.me).mockResolvedValueOnce({ ...auth.user! });
    await termsGate.onPending();
    expect(router.currentRoute.value.name).toBe("collections");
  });

  it("sans rien à accepter, l'écran d'acceptation renvoie à l'accueil", async () => {
    await signIn();
    await router.push("/accept-terms");
    expect(router.currentRoute.value.name).toBe("dashboard");
  });

  it("ouvre les textes légaux sans session, et seulement les pages connues", async () => {
    setActivePinia(createPinia());
    localStorage.clear();
    await router.push("/legal/privacy");
    expect(router.currentRoute.value.name).toBe("legal");
    expect(router.resolve("/legal/cookies").name).not.toBe("legal");
  });
});

// Phase 8, lot 6 : l'adresse de l'instance mène un visiteur à l'accueil ; un lien profond, à la connexion avec son
// retour.
describe("routeur — visiteur sans session", () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    localStorage.clear();
    await router.push("/legal/terms");
  });

  it("mène « / » à l'accueil des visiteurs", async () => {
    await router.push("/");
    expect(router.currentRoute.value.name).toBe("welcome");
  });

  it("mène une page de l'application à la connexion, avec le retour", async () => {
    await router.push("/collections");
    expect(router.currentRoute.value.name).toBe("login");
    expect(router.currentRoute.value.query.redirect).toBe("/collections");
  });
});
