import { beforeEach, describe, expect, it } from "vitest";
import {
  accessTokenSubject,
  clearTokens,
  getAccessToken,
  getRefreshToken,
  setTokens,
} from "./tokens";

describe("tokens", () => {
  beforeEach(() => clearTokens());

  it("est vide au départ", () => {
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
  });

  it("stocke puis purge le couple access / refresh", () => {
    setTokens("access-1", "refresh-1");
    expect(getAccessToken()).toBe("access-1");
    expect(getRefreshToken()).toBe("refresh-1");

    clearTokens();
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
  });

  // Audit S-012 : le compte de la session se lit dans le jeton d'accès, sans réseau.
  it("lit le sujet du jeton d'accès, même expiré, et rien d'un jeton illisible", () => {
    const part = (value: object) =>
      btoa(JSON.stringify(value))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
    const jwt = (payload: object) =>
      [part({ alg: "HS256" }), part(payload), "signature"].join(".");

    expect(accessTokenSubject()).toBeNull();
    setTokens(
      jwt({ sub: "a0000000-0000-0000-0000-000000000002", exp: 1 }),
      "r",
    );
    expect(accessTokenSubject()).toBe("a0000000-0000-0000-0000-000000000002");
    for (const unreadable of [
      "pas-un-jwt",
      "a.b.c",
      jwt({ role: "user" }),
      jwt({ sub: 42 }),
      jwt({ sub: "" }),
    ]) {
      setTokens(unreadable, "r");
      expect(accessTokenSubject()).toBeNull();
    }
  });

  it("remplace les tokens existants (rotation)", () => {
    setTokens("access-1", "refresh-1");
    setTokens("access-2", "refresh-2");
    expect(getAccessToken()).toBe("access-2");
    expect(getRefreshToken()).toBe("refresh-2");
  });
});
