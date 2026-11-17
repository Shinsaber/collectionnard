import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCloseGuard } from "./useCloseGuard";

const confirm = vi.hoisted(() => vi.fn());
vi.mock("@/composables/useConfirmDialog", () => ({
  useConfirmDialog: () => ({ confirm }),
}));

describe("useCloseGuard", () => {
  beforeEach(() => confirm.mockReset());

  it("sans rien à perdre, ferme sans demander", async () => {
    const onClose = vi.fn();
    const done = vi.fn();
    const guard = useCloseGuard(() => false, onClose);
    await guard.close();
    await guard.beforeClose(done);
    expect(confirm).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
    expect(done).toHaveBeenCalledOnce();
  });

  it("avec un choix en cours, ne ferme qu'après confirmation", async () => {
    const onClose = vi.fn();
    const done = vi.fn();
    const guard = useCloseGuard(() => true, onClose);
    confirm.mockResolvedValue(false);
    await guard.close();
    await guard.beforeClose(done);
    expect(onClose).not.toHaveBeenCalled();
    expect(done).not.toHaveBeenCalled();

    confirm.mockResolvedValue(true);
    await guard.close();
    await guard.beforeClose(done);
    expect(onClose).toHaveBeenCalledOnce();
    expect(done).toHaveBeenCalledOnce();
    expect(confirm).toHaveBeenLastCalledWith({
      message:
        "Fermer sans terminer ? Ce qui a été choisi ou saisi sera perdu.",
      confirmText: "Fermer",
      danger: true,
    });
  });
});

describe("useCloseGuard — question propre", () => {
  beforeEach(() => confirm.mockReset().mockResolvedValue(true));

  it("pose la question du dialogue quand il en donne une", async () => {
    const onClose = vi.fn();
    await useCloseGuard(
      () => true,
      onClose,
      () => "Lien perdu ?",
    ).close();
    expect(confirm).toHaveBeenCalledWith({
      message: "Lien perdu ?",
      confirmText: "Fermer",
      danger: true,
    });
    expect(onClose).toHaveBeenCalledOnce();
  });
});
