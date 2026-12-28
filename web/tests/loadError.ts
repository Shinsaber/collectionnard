// Chargement en échec dans un test de montage (audit U-027, web/CLAUDE.md § 4) : l'échec est dit à la place du contenu,
// sans l'état vide qui ferait croire qu'il n'y a rien, et « Réessayer » recharge.
import { flushPromises } from "@vue/test-utils";
import { expect } from "vitest";

/** Vérifie l'échec montré sous `root`, sans le texte `falseEmpty`, puis réessaie : l'échec disparaît. */
export async function expectLoadErrorThenRetry(
  root: ParentNode,
  falseEmpty: string,
): Promise<void> {
  const find = (name: string) =>
    root.querySelector<HTMLElement>(`[data-test="${name}"]`);
  expect(find("load-error"), "échec du chargement montré").not.toBeNull();
  expect(root.textContent).not.toContain(falseEmpty);
  find("load-retry")!.click();
  await flushPromises();
  expect(find("load-error"), "échec encore montré").toBeNull();
}
