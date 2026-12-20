import { flushPromises } from "@vue/test-utils";
import { ElMessageBox } from "element-plus";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useReasonPrompt } from "./useReasonPrompt";

type PromptOptions = {
  confirmButtonText: string;
  cancelButtonText: string;
  confirmButtonClass: string;
  inputValidator: (v: string) => boolean | string;
};

describe("useReasonPrompt", () => {
  afterEach(() => vi.restoreAllMocks());

  it("renvoie le motif saisi, sans les espaces qui l'entourent", async () => {
    const prompt = vi.spyOn(ElMessageBox, "prompt").mockResolvedValue({
      value: "  Publicité déguisée ",
      action: "confirm",
    } as never);
    const { askReason } = useReasonPrompt();
    const reason = await askReason({
      message: "Motif du masquage, montré à l'auteur :",
      action: "Masquer",
    });
    expect(reason).toBe("Publicité déguisée");
    const [message, title, options] = prompt.mock.calls[0]! as unknown as [
      string,
      string,
      PromptOptions,
    ];
    expect(message).toBe("Motif du masquage, montré à l'auteur :");
    expect(title).toBe("Masquer");
    expect(options.confirmButtonText).toBe("Masquer");
    expect(options.cancelButtonText).toBe("Annuler");
    expect(options.confirmButtonClass).toBe("el-button--danger");
  });

  it("exige un motif : une saisie vide ou faite d'espaces est refusée", async () => {
    const prompt = vi.spyOn(ElMessageBox, "prompt").mockResolvedValue({
      value: "spam",
      action: "confirm",
    } as never);
    await useReasonPrompt().askReason({ message: "?", action: "Refuser" });
    const options = prompt.mock.calls[0]![2] as unknown as PromptOptions;
    expect(options.inputValidator("")).toBe("Ce champ est requis");
    expect(options.inputValidator("   ")).toBe("Ce champ est requis");
    expect(options.inputValidator("hors sujet")).toBe(true);
  });

  it("renvoie null quand la boîte est annulée ou fermée", async () => {
    vi.spyOn(ElMessageBox, "prompt")
      .mockRejectedValueOnce("cancel")
      .mockRejectedValueOnce("close");
    const { askReason } = useReasonPrompt();
    expect(await askReason({ message: "?", action: "Masquer" })).toBe(null);
    expect(await askReason({ message: "?", action: "Masquer" })).toBe(null);
  });

  // Phase 8, lot 4b : le fondement d'un masquage (DSA art. 17) se choisit au-dessus du motif.
  it("masquer : propose un fondement, que le modérateur peut changer, et renvoie motif et fondement", async () => {
    const pending = useReasonPrompt().askHide({
      message: "Motif du masquage, montré à l'auteur :",
      action: "Masquer",
      ground: "illegal",
    });
    await flushPromises();
    const radios = [
      ...document.querySelectorAll<HTMLInputElement>(
        '[data-test="hide-ground"] input[type="radio"]',
      ),
    ];
    expect(radios.map((r) => r.checked)).toEqual([false, true]);
    expect(
      document
        .querySelector('[data-test="hide-ground"]')
        ?.getAttribute("aria-label"),
    ).toBe("Fondement de la décision");
    expect(document.body.textContent).toContain(
      "Règles des conditions d'utilisation",
    );
    radios[0]!.click();
    const input = document.querySelector(
      ".el-message-box__input input",
    ) as HTMLInputElement;
    input.value = "  Propos injurieux ";
    input.dispatchEvent(new Event("input"));
    await flushPromises();
    (
      document.querySelector(
        ".el-message-box__btns .el-button--primary",
      ) as HTMLButtonElement
    ).click();
    await expect(pending).resolves.toEqual({
      reason: "Propos injurieux",
      ground: "terms",
    });
  });

  it("masquer : rien quand la boîte est annulée", async () => {
    vi.spyOn(ElMessageBox, "prompt").mockRejectedValue("cancel");
    await expect(
      useReasonPrompt().askHide({
        message: "?",
        action: "Masquer",
        ground: "terms",
      }),
    ).resolves.toBe(null);
  });
});
