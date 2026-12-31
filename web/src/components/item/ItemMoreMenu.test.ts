import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { useAuthStore } from "@/stores/auth";
import type { Role, User } from "@/api/types";

const deleteItem = vi.hoisted(() => vi.fn());
vi.mock("@/api/client", () => ({
  itemApi: { get: () => new Promise(() => undefined), delete: deleteItem },
  proposalApi: { create: vi.fn() },
  memberApi: { list: vi.fn() },
  recommendationApi: { create: vi.fn() },
  extractApiError: () => ({ message: "" }),
}));

import { answerConfirm } from "../../../tests/messageBox";
import ItemMoreMenu from "./ItemMoreMenu.vue";

async function mountMenu(role: Role) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  await router.push("/items/i1");
  useAuthStore().user = { id: "u1", username: "moi", role } as User;
  const w = mount(ItemMoreMenu, {
    props: { itemId: "i1", itemLabel: "Tome 3" },
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return { w, router };
}

/** Ouvre le menu et renvoie l'entrée demandée (le menu est rendu dans `body`). */
async function openMenu(w: Awaited<ReturnType<typeof mountMenu>>["w"]) {
  await w.find('[data-test="item-more"]').trigger("click");
  await flushPromises();
}
const entry = (test: string) =>
  document.body.querySelector<HTMLElement>(`[data-test="${test}"]`);
const entries = () =>
  [...document.body.querySelectorAll(".el-dropdown-menu__item")].map((e) =>
    e.textContent?.trim(),
  );

describe("ItemMoreMenu", () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("propose à un membre de suggérer une correction et de signaler", async () => {
    const { w } = await mountMenu("user");
    await openMenu(w);
    expect(entries()).toEqual([
      "Suggérer une correction",
      "Items liés",
      "Graphe",
      "Recommander à un membre…",
      "Signaler une erreur",
    ]);
    w.unmount();
  });

  it("propose à un contributeur de modifier la fiche, et de signaler", async () => {
    const { w } = await mountMenu("contributor");
    await openMenu(w);
    expect(entry("more-edit")?.textContent).toContain("Modifier la fiche");
    expect(entry("more-report")).not.toBeNull();
    w.unmount();
  });

  it("ne propose pas à l'admin de signaler : il corrige lui-même", async () => {
    const { w } = await mountMenu("admin");
    await openMenu(w);
    expect(entry("more-edit")?.textContent).toContain("Modifier la fiche");
    expect(entry("more-report")).toBeNull();
    w.unmount();
  });

  it("propose à l'admin seul de fusionner un doublon, puis montre la fiche gardée", async () => {
    const contributor = await mountMenu("contributor");
    await openMenu(contributor.w);
    expect(entry("more-merge")).toBeNull();
    expect(
      contributor.w.findComponent({ name: "ItemMergeDialog" }).exists(),
    ).toBe(false);
    contributor.w.unmount();
    document.body.innerHTML = "";

    const { w, router } = await mountMenu("admin");
    const dialog = w.findComponent({ name: "ItemMergeDialog" });
    await openMenu(w);
    entry("more-merge")!.click();
    await flushPromises();
    expect(dialog.props()).toMatchObject({ visible: true, itemId: "i1" });

    dialog.vm.$emit("merged", "i1");
    await flushPromises();
    expect(w.emitted("merged")).toHaveLength(1);
    expect(router.currentRoute.value.path).toBe("/items/i1");
    dialog.vm.$emit("merged", "i2");
    await flushPromises();
    expect(w.emitted("merged")).toHaveLength(1);
    expect(router.currentRoute.value.path).toBe("/items/i2");
    w.unmount();
  });

  // Retour du 2026-12-30 : une fiche ne pouvait se supprimer que depuis le tableau du catalogue, absent sur mobile.
  it("propose à l'admin seul de supprimer la fiche, puis ramène au catalogue", async () => {
    const contributor = await mountMenu("contributor");
    await openMenu(contributor.w);
    expect(entry("more-delete")).toBeNull();
    contributor.w.unmount();
    document.body.innerHTML = "";

    const { w, router } = await mountMenu("admin");
    await openMenu(w);
    entry("more-delete")!.click();
    expect(await answerConfirm(false)).toContain("Tome 3");
    await flushPromises();
    expect(deleteItem).not.toHaveBeenCalled();

    // Un refus du serveur laisse sur la fiche.
    deleteItem.mockRejectedValueOnce(new Error("refus"));
    entry("more-delete")!.click();
    await answerConfirm(true);
    await vi.waitFor(() => expect(deleteItem).toHaveBeenCalledTimes(1));
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/items/i1");

    deleteItem.mockResolvedValueOnce(undefined);
    entry("more-delete")!.click();
    await answerConfirm(true);
    await vi.waitFor(() =>
      expect(router.currentRoute.value.path).toBe("/items"),
    );
    expect(deleteItem).toHaveBeenLastCalledWith("i1");
    w.unmount();
  });

  it("émet la modification demandée", async () => {
    const { w } = await mountMenu("user");
    await openMenu(w);
    entry("more-edit")!.click();
    await flushPromises();
    expect(w.emitted("edit")).toHaveLength(1);
    w.unmount();
  });

  it("mène aux items liés et au graphe de la fiche", async () => {
    const { w, router } = await mountMenu("user");
    await openMenu(w);
    [...document.body.querySelectorAll<HTMLElement>(".el-dropdown-menu__item")]
      .find((e) => e.textContent?.includes("Items liés"))!
      .click();
    await flushPromises();
    expect(router.currentRoute.value.fullPath).toBe("/items?related_to=i1");

    await openMenu(w);
    [...document.body.querySelectorAll<HTMLElement>(".el-dropdown-menu__item")]
      .find((e) => e.textContent?.includes("Graphe"))!
      .click();
    await flushPromises();
    expect(router.currentRoute.value.fullPath).toBe("/items/i1/graph");
    w.unmount();
  });

  it("ouvre le signalement et la recommandation de l'item", async () => {
    const { w } = await mountMenu("user");
    const report = w.findComponent({ name: "TextProposalDialog" });
    const recommend = w.findComponent({ name: "RecommendDialog" });
    expect(report.props("visible")).toBe(false);
    expect(recommend.props("visible")).toBe(false);

    await openMenu(w);
    entry("more-report")!.click();
    await flushPromises();
    expect(report.props()).toMatchObject({
      visible: true,
      kind: "report",
      itemId: "i1",
      itemLabel: "Tome 3",
    });

    await openMenu(w);
    entry("more-recommend")!.click();
    await flushPromises();
    expect(recommend.props()).toMatchObject({ visible: true, itemId: "i1" });
    expect(document.body.textContent).toContain("Recommander cet item");
    w.unmount();
  });
});
