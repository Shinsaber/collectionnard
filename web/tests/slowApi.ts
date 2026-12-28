// Réponses qui arrivent dans l'ordre voulu (audit Q-040) : chaque appel attend que le test lui réponde.
import { flushPromises } from "@vue/test-utils";
import type { Mock } from "vitest";

/** Fait attendre chaque appel de `mock` ; `answer(i, value)` répond au i-ème appel, `fail(i)` le fait échouer. */
export function slowly(mock: Mock) {
  const calls: { resolve: (v: unknown) => void; reject: (e: Error) => void }[] =
    [];
  mock.mockImplementation(
    () =>
      new Promise((resolve, reject) => {
        calls.push({ resolve, reject });
      }),
  );
  return {
    async answer(i: number, value: unknown) {
      calls[i]!.resolve(value);
      await flushPromises();
    },
    async fail(i: number) {
      calls[i]!.reject(new Error("réseau"));
      await flushPromises();
    },
  };
}
