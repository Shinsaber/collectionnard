import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { useAnnounce } from "@/composables/useAnnounce";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { useLang } from "@/composables/useLang";
import type { DomainInfo, DomainInstallReport } from "@/api/types";
import DomainReport from "@/components/admin/DomainReport.vue";
import DomainsView from "./DomainsView.vue";

const api = vi.hoisted(() => ({ list: vi.fn(), install: vi.fn() }));
vi.mock("@/api/client", () => ({
  domainApi: api,
  extractApiError: () => ({ message: "" }),
}));

const info = (id: string, title: string, requires: string[] = []) =>
  ({
    id,
    title: { fr: title, en: title },
    description: { fr: "", en: "" },
    package_version: 1,
    requires,
    status: "not_installed",
    modified_locally: false,
    item_types: 2,
    relation_types: 0,
    collection_types: 0,
    review_types: 0,
  }) satisfies DomainInfo;

const report = (
  domain: string,
  names: string[],
  required?: DomainInstallReport[],
): DomainInstallReport => ({
  dry_run: true,
  applied: false,
  domain,
  to_version: 1,
  entries: names.map((name, i) => ({
    entity: "item_types",
    id: `b0000000-0000-0000-0000-00000000001${i}`,
    name,
    outcome: "created",
  })),
  errors: [],
  required,
});

describe("DomainsView", () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    api.list.mockReset();
    api.install.mockReset();
    await useLang().setLang("fr");
    await nextTick();
  });

  it("annonce les champs retirés d'un type et le nombre de valeurs effacées", () => {
    const rep = report("books", ["Volume"]);
    rep.entries[0]!.removed = [
      { property: "ean", instances: 0 },
      { property: "shelf", instances: 1 },
      { property: "order", instances: 12 },
    ];
    const w = mount(DomainReport, { props: { report: rep } });
    expect(w.text()).toContain("Champ retiré : ean (aucune valeur)");
    expect(w.text()).toContain("Champ retiré : shelf (1 valeur effacée)");
    expect(w.text()).toContain("Champ retiré : order (12 valeurs effacées)");
  });

  it("affiche les paquets requis et leur rapport dans la simulation", async () => {
    api.list.mockResolvedValue([
      info("books", "Livres", ["people"]),
      info("people", "Personnes et éditeurs"),
    ]);
    api.install.mockResolvedValue(
      report("books", ["Manga"], [report("people", ["Person", "Publisher"])]),
    );
    const w = mount(DomainsView, { global: { plugins: [ElementPlus] } });
    await flushPromises();
    expect(w.find('[data-test="requires"]').text()).toBe(
      "Requiert : Personnes et éditeurs (installé avec)",
    );
    // Audit U-048 : « Simuler » et « Installer », répétés pour chaque domaine, nomment le leur.
    expect(
      w
        .findAll("button")
        .filter((b) => b.text() === "Simuler")
        .map((b) => b.attributes("aria-label")),
    ).toEqual(["Simuler : Livres", "Simuler : Personnes et éditeurs"]);
    expect(
      w
        .findAll("button")
        .find((b) => b.text() === "Installer")!
        .attributes("aria-label"),
    ).toBe("Installer : Livres");
    await w
      .findAll("button")
      .find((b) => b.text() === "Simuler")!
      .trigger("click");
    await flushPromises();
    expect(api.install).toHaveBeenCalledWith("books", true);
    // Audit U-056 : le rapport est annoncé.
    expect(useAnnounce().message.value).toBe(
      "Simulation du domaine « Livres » terminée",
    );
    const req = w.find('[data-test="required-report"]');
    expect(req.text()).toContain(
      "Paquet requis, installé d'abord : Personnes et éditeurs",
    );
    expect(req.text()).toContain("Publisher");
    expect(w.text()).toContain("Manga");
  });

  // Audit U-038 : pendant l'installation d'un paquet, simuler un autre rendait la première relançable.
  it("pendant une installation, aucune autre action de la page", async () => {
    api.list.mockResolvedValue([
      info("books", "Livres"),
      info("people", "Personnes et éditeurs"),
    ]);
    let installed!: (r: DomainInstallReport) => void;
    api.install.mockReturnValueOnce(new Promise((r) => (installed = r)));
    const w = mount(DomainsView, {
      global: { plugins: [ElementPlus] },
      attachTo: document.body,
    });
    await flushPromises();
    const buttons = (text: string) =>
      w.findAll("button").filter((b) => b.text() === text);
    await buttons("Installer")[0]!.trigger("click");
    await flushPromises();
    document
      .querySelector<HTMLButtonElement>(
        ".el-message-box__btns .el-button--primary",
      )!
      .click();
    await flushPromises();
    expect(api.install).toHaveBeenCalledOnce();

    for (const b of [...buttons("Simuler"), ...buttons("Installer")])
      expect(b.attributes("disabled")).toBeDefined();
    await buttons("Simuler")[1]!.trigger("click");
    await flushPromises();
    expect(api.install).toHaveBeenCalledOnce();

    installed({ ...report("books", []), dry_run: false, applied: false });
    await flushPromises();
    expect(buttons("Simuler")[1]!.attributes("disabled")).toBeUndefined();
    w.unmount();
  });

  // Audit C-015 : le champ était dans le modèle Go et la spec, pas dans types.ts ni sur la page.
  it("affiche le nombre de types d'avis d'un paquet", async () => {
    api.list.mockResolvedValue([
      { ...info("books", "Livres"), review_types: 3 },
    ]);
    const w = mount(DomainsView, { global: { plugins: [ElementPlus] } });
    await flushPromises();
    expect(w.text()).toContain(
      "2 types d'item, 0 types de relation, 0 types de collection, 3 types d'avis",
    );
  });
});
