import { afterEach, describe, expect, it, vi } from "vitest";

// Phase 8, lot 5b : le jeton d'accès vit en mémoire, le compte de la session sur l'appareil, sans secret ; le refresh
// token dans un cookie HttpOnly que le script ne lit pas.
describe("session de l'appareil", () => {
  afterEach(() => {
    localStorage.clear();
    vi.resetModules();
  });

  it("efface au lancement les jetons qu'écrivaient les versions précédentes", async () => {
    localStorage.setItem("token", "ancien-jeton");
    localStorage.setItem("refresh_token", "ancien-refresh");
    localStorage.setItem("colec-lang", "fr");
    await import("./session");
    expect(localStorage.getItem("token")).toBeNull();
    expect(localStorage.getItem("refresh_token")).toBeNull();
    expect(localStorage.getItem("colec-lang")).toBe("fr");
  });

  it("ouvre et ferme la session : jeton en mémoire, compte sur l'appareil", async () => {
    const s = await import("./session");
    expect(s.getAccessToken()).toBeNull();
    expect(s.sessionAccount()).toBeNull();
    s.openSession("jeton", "u1");
    expect(s.getAccessToken()).toBe("jeton");
    expect(s.sessionAccount()).toBe("u1");
    // Seul le compte reste sur l'appareil : le jeton d'accès n'est écrit nulle part.
    expect(Object.values({ ...localStorage })).toEqual(["u1"]);
    s.closeSession();
    expect(s.getAccessToken()).toBeNull();
    expect(s.sessionAccount()).toBeNull();
  });

  it("marque une session perdue", async () => {
    const s = await import("./session");
    const error = new Error("401");
    expect(s.isSessionExpired(error)).toBe(false);
    s.markSessionExpired(error);
    expect(s.isSessionExpired(error)).toBe(true);
    s.markSessionExpired(null);
    expect(s.isSessionExpired(null)).toBe(false);
  });
});
