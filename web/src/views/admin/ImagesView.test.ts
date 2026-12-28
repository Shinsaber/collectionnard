import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus, { ElMessage, ElMessageBox } from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatBytes } from "@/lib/format";
import type { UploadPurgeReport } from "@/api/types";

const api = vi.hoisted(() => ({ purge: vi.fn() }));
vi.mock("@/api/client", () => ({
  uploadApi: api,
  extractApiError: (e: unknown) => ({
    message: e instanceof Error ? e.message : "",
  }),
}));

import ImagesView from "./ImagesView.vue";

const files = [
  {
    filename: "3f2a.jpg",
    size: 2_097_152,
    modified_at: "2026-11-01T12:00:00Z",
  },
  {
    filename: "9c1b.png",
    size: 1_048_576,
    modified_at: "2026-10-20T12:00:00Z",
  },
];
const report = (over: Partial<UploadPurgeReport> = {}): UploadPurgeReport => ({
  dry_run: true,
  applied: false,
  files,
  total_size: 3_145_728,
  referenced: 5,
  recent: 1,
  grace_hours: 48,
  ...over,
});
const empty = report({ files: [], total_size: 0 });

async function mountView() {
  const w = mount(ImagesView, { global: { plugins: [ElementPlus] } });
  await flushPromises();
  return w;
}
const button = (w: ReturnType<typeof mount>, text: string) =>
  w.findAll("button").find((b) => b.text() === text);

/** Répond à la boîte de confirmation (ElMessageBox, montée dans `body`). */
async function answer(confirmed: boolean) {
  await flushPromises();
  const btns = document.querySelector(".el-message-box__btns")!;
  (
    btns.querySelector(
      confirmed ? ".el-button--danger" : "button:first-child",
    ) as HTMLButtonElement
  ).click();
  await flushPromises();
}
const message = (type: "error" | "success") =>
  document.querySelector(`.el-message--${type}`)?.textContent?.trim();

describe("ImagesView", () => {
  beforeEach(() => {
    api.purge.mockReset();
    ElMessage.closeAll();
    ElMessageBox.close();
    document.body.innerHTML = "";
  });

  it("n'appelle rien avant la recherche et ne propose pas de suppression", async () => {
    const w = await mountView();
    expect(api.purge).not.toHaveBeenCalled();
    expect(w.find("h1").text()).toBe("Images");
    expect(w.text()).toContain("Celles de moins de 24 h sont conservées");
    expect(w.find('[role="status"]').exists()).toBe(false);
    expect(button(w, "Rechercher")).toBeDefined();
    expect(w.findAll("button")).toHaveLength(1);
  });

  it("simule la purge et montre les images inutilisées", async () => {
    api.purge.mockResolvedValue(report());
    const w = await mountView();
    await button(w, "Rechercher")!.trigger("click");
    await flushPromises();
    expect(api.purge).toHaveBeenCalledWith(true);
    expect(w.find('[role="status"]').text()).toBe(
      `2 images inutilisées (${formatBytes(3_145_728, "fr")})`,
    );
    expect(w.text()).toContain("Conservées : 5 en usage, 1 d'envoi récent.");
    // Délai de grâce lu dans le rapport du serveur.
    expect(w.text()).toContain("Celles de moins de 48 h sont conservées");
    const imgs = w.findAll("li img");
    expect(imgs.map((i) => i.attributes("src"))).toEqual([
      "/api/v1/uploads/3f2a.jpg?w=240",
      "/api/v1/uploads/9c1b.png?w=240",
    ]);
    expect(imgs.map((i) => i.attributes("alt"))).toEqual([
      "3f2a.jpg",
      "9c1b.png",
    ]);
    expect(w.findAll("li")[0]!.text()).toContain(
      `${formatBytes(2_097_152, "fr")} · Modifiée le 01/11/2026`,
    );
    expect(button(w, "Supprimer 2 images")).toBeDefined();
  });

  it("supprime après confirmation, puis relance la simulation", async () => {
    api.purge
      .mockResolvedValueOnce(report())
      .mockResolvedValueOnce(report({ dry_run: false, applied: true }))
      .mockResolvedValueOnce(empty);
    const w = await mountView();
    await button(w, "Rechercher")!.trigger("click");
    await flushPromises();
    await button(w, "Supprimer 2 images")!.trigger("click");
    expect(document.querySelector(".el-message-box")?.textContent).toContain(
      `Supprimer définitivement 2 images inutilisées (${formatBytes(3_145_728, "fr")}) ?`,
    );
    await answer(true);
    expect(api.purge.mock.calls).toEqual([[true], [false], [true]]);
    expect(message("success")).toBe("2 images supprimées");
    expect(w.find('[role="status"]').text()).toBe("Aucune image inutilisée.");
    expect(w.findAll("li")).toHaveLength(0);
    expect(button(w, "Supprimer 2 images")).toBeUndefined();
  });

  // Audit U-038 : pendant la suppression, « Rechercher » restait actif et rendait « Supprimer » cliquable.
  it("pendant la suppression, ni recherche ni seconde suppression", async () => {
    let purged!: (r: UploadPurgeReport) => void;
    api.purge
      .mockResolvedValueOnce(report())
      .mockReturnValueOnce(new Promise((r) => (purged = r)))
      .mockResolvedValue(empty);
    const w = await mountView();
    await button(w, "Rechercher")!.trigger("click");
    await flushPromises();
    await button(w, "Supprimer 2 images")!.trigger("click");
    await answer(true);
    expect(api.purge.mock.calls).toEqual([[true], [false]]);

    expect(button(w, "Rechercher")!.attributes("disabled")).toBeDefined();
    expect(
      button(w, "Supprimer 2 images")!.attributes("disabled"),
    ).toBeDefined();
    await button(w, "Rechercher")!.trigger("click");
    await flushPromises();
    expect(api.purge.mock.calls).toEqual([[true], [false]]);

    purged(report({ dry_run: false, applied: true }));
    await flushPromises();
    expect(api.purge.mock.calls).toEqual([[true], [false], [true]]);
  });

  it("ne supprime rien quand la confirmation est annulée", async () => {
    api.purge.mockResolvedValue(report());
    const w = await mountView();
    await button(w, "Rechercher")!.trigger("click");
    await flushPromises();
    await button(w, "Supprimer 2 images")!.trigger("click");
    await answer(false);
    expect(api.purge.mock.calls).toEqual([[true]]);
    expect(w.findAll("li img")).toHaveLength(2);
  });

  it("signale l'échec de la recherche", async () => {
    api.purge.mockRejectedValue(new Error("réseau coupé"));
    const w = await mountView();
    await button(w, "Rechercher")!.trigger("click");
    await flushPromises();
    expect(message("error")).toBe(
      "Recherche des images impossible : réseau coupé",
    );
    expect(w.find('[role="status"]').exists()).toBe(false);
  });

  it("signale l'échec de la suppression et garde le rapport", async () => {
    api.purge
      .mockResolvedValueOnce(report())
      .mockRejectedValueOnce(new Error("disque en lecture seule"));
    const w = await mountView();
    await button(w, "Rechercher")!.trigger("click");
    await flushPromises();
    await button(w, "Supprimer 2 images")!.trigger("click");
    await answer(true);
    expect(message("error")).toBe("Erreur : disque en lecture seule");
    expect(message("success")).toBeUndefined();
    expect(w.findAll("li img")).toHaveLength(2);
    expect(button(w, "Supprimer 2 images")).toBeDefined();
  });
});
