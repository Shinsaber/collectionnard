import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage, ElMessageBox } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import fixtures from "../../tests/fixtures/seed-schemas.json";
import type { Item, Recommendation } from "@/api/types";

const api = vi.hoisted(() => ({
  mine: vi.fn(),
  markRead: vi.fn(),
  remove: vi.fn(),
}));
const blocks = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/api/client", () => ({
  recommendationApi: api,
  blockApi: blocks,
  extractApiError: (e: { message?: string }) => ({ message: e?.message ?? "" }),
}));

import { answerConfirm } from "../../tests/messageBox";
import RecommendationsView from "./RecommendationsView.vue";

// Une BD du paquet books : libellé `{title}`, type affiché « BD ».
const comic = fixtures.find((f) => f.name === "Comic")!;
const item = (title: string, id: string) =>
  ({
    id,
    item_type_id: comic.id,
    item_type: { name: comic.name, attributes_schema: comic.schema },
    attributes: { title },
    created_at: "",
    updated_at: "",
  }) as unknown as Item;

const reco = (over: Partial<Recommendation> = {}): Recommendation => ({
  id: "rc1",
  item_id: "i1",
  item: item("Blacksad", "i1"),
  sender: { username: "camille", display_name: "Camille" },
  message: "",
  created_at: "2026-11-10T10:00:00Z",
  ...over,
});
const page = (data: Recommendation[], total = data.length, p = 1) => ({
  data,
  total,
  unread: data.filter((r) => !r.read_at).length,
  page: p,
  per_page: 20,
  total_pages: Math.ceil(total / 20),
});

async function mountView(path = "/recommendations") {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  await router.push(path);
  const w = mount(RecommendationsView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}

const errorShown = () =>
  document.querySelector(".el-message--error")?.textContent ?? "";

describe("RecommendationsView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    blocks.create.mockReset();
    api.markRead.mockResolvedValue(undefined);
    api.remove.mockResolvedValue(undefined);
    api.mine.mockResolvedValue(
      page([
        reco({ message: "Pour **toi**, tu vas adorer\nVraiment." }),
        reco({
          id: "rc2",
          item_id: "i2",
          item: item("Les Vieux Fourneaux", "i2"),
          sender: { username: "dom" },
          read_at: "2026-11-09T10:00:00Z",
        }),
      ]),
    );
  });
  afterEach(() => {
    ElMessageBox.close();
    ElMessage.closeAll();
    document.body.innerHTML = "";
  });

  it("liste les recommandations reçues : l'item, son type, l'expéditeur, son mot en texte brut", async () => {
    const w = await mountView();
    expect(api.mine).toHaveBeenCalledWith({ page: 1, per_page: 20 });
    const cards = w.findAll('[data-test="recommendation"]');
    expect(cards).toHaveLength(2);
    const first = cards[0]!;
    const link = first.find('[data-test="recommendation-item"]');
    expect(link.text()).toBe("Blacksad");
    expect(link.attributes("href")).toBe("/items/i1");
    expect(first.text()).toContain("BD");
    expect(first.text()).toContain("Recommandé par Camille");
    expect(first.text()).toContain("Nouveau");
    // Message privé : pas de Markdown, le texte est rendu tel quel.
    const message = first.find('[data-test="recommendation-message"]');
    expect(message.text()).toContain("Pour **toi**, tu vas adorer");
    expect(message.find("strong").exists()).toBe(false);
    expect(first.find('[data-test="block-author"]').exists()).toBe(true);

    const second = cards[1]!;
    expect(second.text()).toContain("Recommandé par dom");
    expect(second.text()).not.toContain("Nouveau");
    expect(second.find('[data-test="recommendation-message"]').exists()).toBe(
      false,
    );
    w.unmount();
  });

  it("marque lues les nouvelles à la visite, et seulement elles", async () => {
    const w = await mountView();
    expect(api.markRead).toHaveBeenCalledTimes(1);
    expect(api.markRead).toHaveBeenCalledWith(["rc1"]);
    w.unmount();
  });

  it("ne marque rien quand tout est déjà lu", async () => {
    api.mine.mockResolvedValue(
      page([reco({ read_at: "2026-11-09T10:00:00Z" })]),
    );
    const w = await mountView();
    expect(api.markRead).not.toHaveBeenCalled();
    w.unmount();
  });

  it("dit qu'aucune recommandation n'a été reçue", async () => {
    api.mine.mockResolvedValue(page([]));
    const w = await mountView();
    expect(w.text()).toContain("Aucune recommandation reçue pour l'instant.");
    expect(w.find('[data-test="recommendation"]').exists()).toBe(false);
    expect(api.markRead).not.toHaveBeenCalled();
    w.unmount();
  });

  it("écarte une recommandation, puis recharge la liste", async () => {
    const w = await mountView();
    api.mine.mockResolvedValue(
      page([reco({ id: "rc2", read_at: "2026-11-09T10:00:00Z" })]),
    );
    await w.find('[data-test="recommendation-dismiss"]').trigger("click");
    expect(await answerConfirm(true)).toBe(
      "Écarter la recommandation de « Blacksad » ? Elle disparaîtra de la liste.",
    );
    await vi.waitFor(() => expect(api.mine).toHaveBeenCalledTimes(2));
    expect(api.remove).toHaveBeenCalledWith("rc1");
    await flushPromises();
    expect(w.findAll('[data-test="recommendation"]')).toHaveLength(1);
    w.unmount();
  });

  // Audit U-023 : « Écarter » supprimait le message d'un ami d'un toucher, sans confirmation ni attente visible.
  it("n'écarte rien quand la confirmation est refusée", async () => {
    const w = await mountView();
    await w.find('[data-test="recommendation-dismiss"]').trigger("click");
    await answerConfirm(false);
    expect(api.remove).not.toHaveBeenCalled();
    expect(w.findAll('[data-test="recommendation"]')).toHaveLength(2);
    w.unmount();
  });

  it("montre l'attente sur « Écarter » pendant la suppression", async () => {
    let removed!: () => void;
    api.remove.mockReturnValue(new Promise<void>((r) => (removed = r)));
    const w = await mountView();
    const dismiss = w.find('[data-test="recommendation-dismiss"]');
    await dismiss.trigger("click");
    await answerConfirm(true);
    await vi.waitFor(() => expect(api.remove).toHaveBeenCalled());
    await flushPromises();
    expect(dismiss.classes()).toContain("is-loading");
    removed();
    await flushPromises();
    w.unmount();
  });

  it("bloque l'expéditeur depuis sa recommandation, après confirmation, puis recharge", async () => {
    blocks.create.mockResolvedValue({ id: "b1" });
    const w = await mountView();
    await w.find('[data-test="block-author"]').trigger("click");
    await flushPromises();
    (
      document.querySelector(
        ".el-message-box__btns .el-button--primary",
      ) as HTMLButtonElement
    ).click();
    await flushPromises();
    expect(blocks.create).toHaveBeenCalledWith({
      content_kind: "recommendation",
      content_id: "rc1",
    });
    expect(api.mine).toHaveBeenCalledTimes(2);
    w.unmount();
  });

  it("garde la recommandation quand l'écarter échoue, et le signale", async () => {
    api.remove.mockRejectedValue(new Error("refusé"));
    const w = await mountView();
    await w.find('[data-test="recommendation-dismiss"]').trigger("click");
    await answerConfirm(true);
    await vi.waitFor(() => expect(errorShown()).toContain("refusé"));
    expect(api.mine).toHaveBeenCalledTimes(1);
    expect(w.findAll('[data-test="recommendation"]')).toHaveLength(2);
    w.unmount();
  });

  // Audit U-027 : un échec s'affichait « Aucune recommandation reçue ».
  it("une liste qui ne se charge pas ne passe pas pour vide ; « Réessayer » recharge", async () => {
    api.mine.mockRejectedValueOnce(new Error("réseau"));
    const w = await mountView();
    expect(w.get('[data-test="load-error"]').text()).toContain("réseau");
    expect(w.text()).not.toContain("Aucune recommandation reçue");
    expect(api.markRead).not.toHaveBeenCalled();
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(w.find('[data-test="load-error"]').exists()).toBe(false);
    expect(w.findAll('[data-test="recommendation"]')).toHaveLength(2);
    w.unmount();
  });

  it("garde la liste affichée quand la marquer lue échoue, et le signale", async () => {
    api.markRead.mockRejectedValue(new Error("refusé"));
    const w = await mountView();
    expect(errorShown()).toContain("refusé");
    expect(w.findAll('[data-test="recommendation"]')).toHaveLength(2);
    w.unmount();
  });

  // Audit C-035 : la page se perdait au retour d'une fiche ; vidée par un retrait, elle mène à la précédente.
  it("lit la page dans l'adresse, et revient à la dernière quand elle est dépassée", async () => {
    api.mine.mockImplementation(({ page: p }: { page: number }) =>
      Promise.resolve(page(p === 2 ? [reco({})] : [], 21, p)),
    );
    const w = await mountView("/recommendations?page=3");
    expect(api.mine.mock.calls.map(([p]) => p.page)).toEqual([3, 2]);
    expect(w.vm.$route.query).toEqual({ page: "2" });
    expect(w.findAll('[data-test="recommendation"]')).toHaveLength(1);
    w.unmount();
  });

  it("pagine : la page suivante se charge et ses nouvelles sont marquées lues", async () => {
    api.mine.mockImplementation(({ page: p }: { page: number }) =>
      Promise.resolve(
        page(
          Array.from({ length: p === 2 ? 1 : 20 }, (_, i) =>
            reco({
              id: `rc${p}-${i}`,
              read_at: p === 2 ? undefined : "2026-11-09T10:00:00Z",
            }),
          ),
          21,
          p,
        ),
      ),
    );
    const w = await mountView();
    expect(api.markRead).not.toHaveBeenCalled();
    await w
      .findAll(".el-pager li.number")
      .find((li) => li.text() === "2")!
      .trigger("click");
    await flushPromises();
    expect(api.mine).toHaveBeenLastCalledWith({ page: 2, per_page: 20 });
    expect(w.findAll('[data-test="recommendation"]')).toHaveLength(1);
    expect(api.markRead).toHaveBeenCalledWith(["rc2-0"]);
    w.unmount();
  });
});
