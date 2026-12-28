import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { useAnnounce } from "@/composables/useAnnounce";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { answerConfirm } from "../../../tests/messageBox";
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
      info("books", "Livres", ["common"]),
      info("common", "Socle commun"),
    ]);
    api.install.mockResolvedValue(
      report("books", ["Manga"], [report("common", ["Person", "Publisher"])]),
    );
    const w = mount(DomainsView, { global: { plugins: [ElementPlus] } });
    await flushPromises();
    expect(w.find('[data-test="requires"]').text()).toBe(
      "Requiert : Socle commun (installé avec)",
    );
    // Audit U-048 : « Simuler » et « Installer », répétés pour chaque domaine, nomment le leur.
    expect(
      w
        .findAll("button")
        .filter((b) => b.text() === "Simuler")
        .map((b) => b.attributes("aria-label")),
    ).toEqual(["Simuler : Livres", "Simuler : Socle commun"]);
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
      "Paquet requis, installé d'abord : Socle commun",
    );
    expect(req.text()).toContain("Publisher");
    expect(w.text()).toContain("Manga");
  });

  // Audit Q-047 : l'installation réussissait en silence quand un autre paquet ne se fusionnait plus.
  it("dit quel autre paquet ne se fusionne plus, et pourquoi", async () => {
    const failed = report("common", []);
    failed.errors = [
      { entity: "relation_types", index: 0, message: "name already used" },
    ];
    api.list.mockResolvedValue([
      info("music", "Musique"),
      info("common", "Socle commun"),
    ]);
    api.install.mockResolvedValue({
      ...report("music", ["Album"]),
      dry_run: false,
      applied: true,
      not_refreshed: [failed],
    });
    const w = mount(DomainsView, {
      global: { plugins: [ElementPlus] },
      attachTo: document.body,
    });
    await flushPromises();
    await w
      .findAll("button")
      .find((b) => b.text() === "Installer")!
      .trigger("click");
    await answerConfirm(true);
    await vi.waitFor(() =>
      expect(w.find('[data-test="not-refreshed"]').exists()).toBe(true),
    );
    const text = w.get('[data-test="not-refreshed"]').text();
    expect(text).toContain(
      "« Socle commun » ne se met plus à jour : des relations lui manquent",
    );
    expect(text).toContain("name already used");
    expect(useAnnounce().message.value).toBe(
      "Domaine « Musique » appliqué. « Socle commun » ne se met plus à jour : des relations lui manquent",
    );
    w.unmount();
  });

  // Audit U-038 : pendant l'installation d'un paquet, simuler un autre rendait la première relançable.
  it("pendant une installation, aucune autre action de la page", async () => {
    api.list.mockResolvedValue([
      info("books", "Livres"),
      info("common", "Socle commun"),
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
    await answerConfirm(true);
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

  // Audit U-027 : un échec laissait la page vide, sous un message éphémère.
  it("des domaines qui ne se chargent pas : l'échec est dit, et « Réessayer » recharge", async () => {
    api.list.mockRejectedValueOnce(new Error("réseau"));
    api.list.mockResolvedValue([info("books", "Livres")]);
    const w = mount(DomainsView, { global: { plugins: [ElementPlus] } });
    await flushPromises();
    expect(w.get('[data-test="load-error"]').text()).toContain(
      "Chargement impossible",
    );
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(w.find('[data-test="load-error"]').exists()).toBe(false);
    expect(w.text()).toContain("Livres");
  });

  // Audit C-015 : le champ était dans le modèle Go et la spec, pas dans types.ts ni sur la page.
  it("affiche le nombre de types d'avis d'un paquet", async () => {
    api.list.mockResolvedValue([
      { ...info("books", "Livres"), review_types: 3 },
    ]);
    const w = mount(DomainsView, { global: { plugins: [ElementPlus] } });
    await flushPromises();
    expect(w.text()).toContain(
      "Types d'item : 2, de relation : 0, de collection : 0, d'avis : 3",
    );
  });
});
