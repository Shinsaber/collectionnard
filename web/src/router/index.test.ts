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
