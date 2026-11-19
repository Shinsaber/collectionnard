// Réponse à une confirmation (`useConfirmDialog`, ElMessageBox) dans un test de montage. Une boîte qui se ferme reste
// un moment dans le DOM : on répond à la dernière ouverte, et la promesse de la confirmation ne se résout qu'après sa
// transition de sortie (attendre l'effet avec `vi.waitFor`).
import { flushPromises } from "@vue/test-utils";

/** Message de la dernière confirmation ouverte, ou `null` sans confirmation. */
export function confirmMessage(): string | null {
  const boxes = document.querySelectorAll(".el-message-box");
  const box = boxes[boxes.length - 1];
  return box
    ? (box.querySelector(".el-message-box__message")?.textContent?.trim() ?? "")
    : null;
}

/** Confirme (`true`) ou annule (`false`) la dernière confirmation ouverte ; rend son message. */
export async function answerConfirm(ok: boolean): Promise<string> {
  await flushPromises();
  const boxes = document.querySelectorAll(".el-message-box");
  const box = boxes[boxes.length - 1];
  if (!box) throw new Error("aucune confirmation ouverte");
  const message = confirmMessage() ?? "";
  const buttons = box.querySelectorAll<HTMLButtonElement>(
    ".el-message-box__btns button",
  );
  buttons[ok ? buttons.length - 1 : 0]!.click();
  await flushPromises();
  return message;
}
