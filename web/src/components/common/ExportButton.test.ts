import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ExportButton, { type ExportFormat } from "./ExportButton.vue";

vi.mock("@/api/client", () => ({
  extractApiError: (e: unknown) => ({ message: (e as Error).message }),
}));

const run = vi.fn<(format: ExportFormat) => Promise<void>>();

function mountButton(formats: ExportFormat[], disabled = false) {
  return mount(ExportButton, {
    props: {
      label: "Exporter",
      formats,
      run,
      errorSummary: "Export impossible",
      disabled,
      title: "Télécharger la collection",
    },
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
}

describe("ExportButton", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    run.mockReset();
  });

  it("un seul format : un simple bouton qui lance l'export, chargement compris", async () => {
    let finish!: () => void;
    run.mockReturnValue(new Promise<void>((r) => (finish = r)));
    const w = mountButton(["json"]);
    const button = w.find("button");
    expect(button.text()).toBe("Exporter");
    expect(button.attributes("title")).toBe("Télécharger la collection");
    expect(w.find(".el-dropdown").exists()).toBe(false);
    await button.trigger("click");
    expect(run).toHaveBeenCalledWith("json");
    expect(w.find("button").classes()).toContain("is-loading");
    finish();
    await flushPromises();
    expect(w.find("button").classes()).not.toContain("is-loading");
    w.unmount();
  });

  it("plusieurs formats : un menu, le format choisi est exporté", async () => {
    run.mockResolvedValue();
    const w = mountButton(["json", "csv"]);
    await w.find("button").trigger("click");
    await flushPromises();
    const items = [
      ...document.body.querySelectorAll(".el-dropdown-menu__item"),
    ] as HTMLElement[];
    expect(items.map((i) => i.textContent?.trim())).toEqual(["JSON", "CSV"]);
    items[1]!.click();
    await flushPromises();
    expect(run).toHaveBeenCalledWith("csv");
    w.unmount();
  });

  it("signale l'échec avec le résumé fourni, et rend le bouton", async () => {
    run.mockRejectedValue(new Error("disque plein"));
    const w = mountButton(["json"]);
    await w.find("button").trigger("click");
    await flushPromises();
    expect(
      document.body.querySelector(".el-message--error")?.textContent,
    ).toContain("Export impossible : disque plein");
    expect(w.find("button").classes()).not.toContain("is-loading");
    w.unmount();
  });

  it("désactivé : rien n'est lancé", async () => {
    const w = mountButton(["json"], true);
    expect(w.find("button").attributes("disabled")).toBeDefined();
    await w.find("button").trigger("click");
    expect(run).not.toHaveBeenCalled();
    w.unmount();
  });
});
