// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PowChallenge } from "@/api/types";
import { solveChallenge } from "./pow";

// Même calcul que server/internal/pow.Hash : SHA-256 hexadécimal du sel suivi du nombre en décimal. Dans
// l'environnement node, la WebCrypto est celle des navigateurs.
async function hash(salt: string, n: number): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${salt}${n}`),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

const challenge = async (secret: number, max = 500): Promise<PowChallenge> => ({
  salt: "a1b2c3",
  hash: await hash("a1b2c3", secret),
  max,
  expires: 1_900_000_000,
  signature: "sig",
});

describe("preuve de travail", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("trouve le nombre du défi et renvoie le défi sans max", async () => {
    await expect(solveChallenge(await challenge(317))).resolves.toEqual({
      salt: "a1b2c3",
      hash: await hash("a1b2c3", 317),
      expires: 1_900_000_000,
      signature: "sig",
      number: 317,
    });
  });

  it("échoue sur un défi sans solution", async () => {
    await expect(solveChallenge(await challenge(600, 100))).rejects.toThrow();
  });

  it("dit pourquoi il échoue sans WebCrypto (site hors HTTPS)", async () => {
    const c = await challenge(1);
    vi.stubGlobal("crypto", undefined);
    await expect(solveChallenge(c)).rejects.toThrow("HTTPS");
  });
});
