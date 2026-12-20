// Preuve de travail anti-robot, sans tiers (Phase 8, lot 4 ; pendant de server/internal/pow) : essayer chaque nombre
// jusqu'à ce que le SHA-256 hexadécimal du sel suivi du nombre vaille l'empreinte du défi. Une seconde environ dans un
// navigateur ; le même prix pour chaque envoi d'un robot.
import type { PowChallenge, PowSolution } from "@/api/types";

const encoder = new TextEncoder();

/** WebCrypto n'existe qu'en contexte sécurisé (HTTPS, localhost) : la production l'impose. */
async function sha256Hex(text: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle)
    throw new Error("WebCrypto unavailable: open the site over HTTPS");
  const digest = await subtle.digest("SHA-256", encoder.encode(text));
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

/** Le défi résolu, prêt à envoyer ; une erreur si aucun nombre ne convient (défi altéré). */
export async function solveChallenge(c: PowChallenge): Promise<PowSolution> {
  for (let n = 0; n < c.max; n++) {
    if ((await sha256Hex(c.salt + n)) === c.hash) {
      const { max: _max, ...rest } = c;
      return { ...rest, number: n };
    }
  }
  throw new Error("challenge without solution");
}
