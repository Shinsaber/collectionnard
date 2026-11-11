import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => ({
  authApi: { login: vi.fn(), logout: vi.fn(), me: vi.fn() },
  meApi: {},
  offlineApi: { snapshot: vi.fn() },
  extractApiError: () => ({ message: "" }),
}));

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

  it("redirige un lien émis avant le changement, et y revient après la connexion avec son jeton", async () => {
    await router.push("/friend/tok-123");
    const current = router.currentRoute.value;
    // Sans session : la connexion, avec la page demandée, déjà sous sa nouvelle forme.
    expect(current.name).toBe("login");
    const back = router.resolve(current.query.redirect as string);
    expect(back.name).toBe("friend-link");
    expect(back.path).toBe("/friend");
    expect(back.query).toEqual({ token: "tok-123" });
    expect(back.fullPath).not.toContain("/friend/");
  });
});
