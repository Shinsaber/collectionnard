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
});
