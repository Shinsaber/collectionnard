import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { useAuthStore } from "@/stores/auth";
import type { Proposal, ProposalQuota, Role } from "@/api/types";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  reviewCount: vi.fn(),
  quota: vi.fn(),
  create: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  proposalApi: api,
  extractApiError: (e: { message?: string }) => ({ message: e?.message ?? "" }),
}));

import ProposalsView from "./ProposalsView.vue";

const proposal = (over: Partial<Proposal> = {}): Proposal => ({
  id: "p1",
  kind: "catalog",
  status: "pending",
  title: "Ajout : Akira",
  author: { username: "camille", display_name: "Camille" },
  comment_count: 0,
  created_at: "2026-11-10T12:00:00Z",
  updated_at: "2026-11-10T12:00:00Z",
  submitted_at: "2026-11-11T12:00:00Z",
  ...over,
});
const quota: ProposalQuota = {
  unlimited: false,
  waiting: 2,
  limit: 5,
  accepted: 1,
  base: 4,
  max: 20,
  today: 1,
  daily_limit: 10,
};
const page = (data: Proposal[], total = data.length, p = 1) => ({
  data,
  total,
  page: p,
  per_page: 20,
  total_pages: Math.ceil(total / 20),
});

async function mountAs(role: Role, path = "/proposals") {
  useAuthStore().user = {
    id: "u1",
    username: "camille",
    email: "",
    role,
    created_at: "",
    updated_at: "",
  };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  await router.push(path);
  await router.isReady();
  const w = mount(ProposalsView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}

const tabs = (w: VueWrapper) =>
  w.findAll(".el-tabs__item").map((el) => el.text());
async function openTab(w: VueWrapper, label: string) {
  await w
    .findAll(".el-tabs__item")
    .find((el) => el.text().startsWith(label))!
    .trigger("click");
  await flushPromises();
}

describe("ProposalsView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.list.mockResolvedValue(
      page([
        proposal(),
        proposal({
          id: "p2",
          kind: "schema_suggestion",
          status: "changes_requested",
          title: "Champ « traducteur »",
          author: { username: "dom" },
          comment_count: 3,
        }),
      ]),
    );
    api.reviewCount.mockResolvedValue(4);
    api.quota.mockResolvedValue(quota);
    api.create.mockResolvedValue(proposal({ id: "p3" }));
  });
  afterEach(() => {
    ElMessage.closeAll();
    document.body.innerHTML = "";
  });

  it("montre à un membre ses propositions et son quota, sans file à relire", async () => {
    const w = await mountAs("user");
    expect(tabs(w)).toEqual(["Mes propositions"]);
    expect(api.list).toHaveBeenCalledWith({
      page: 1,
      per_page: 20,
      scope: "mine",
    });
    expect(api.reviewCount).not.toHaveBeenCalled();
    expect(w.find('[data-test="review-count"]').exists()).toBe(false);
    expect(w.find('[data-test="proposal-quota"]').text()).toContain(
      "2 sur 5 propositions en attente de relecture",
    );

    const rows = w.findAll('[data-test="proposals"] a');
    expect(rows.map((r) => r.attributes("href"))).toEqual([
      "/proposals/p1",
      "/proposals/p2",
    ]);
    expect(rows[0]!.text()).toContain("En attente");
    expect(rows[0]!.text()).toContain("Ajout : Akira");
    expect(rows[0]!.text()).toContain("Catalogue");
    expect(rows[0]!.text()).toContain("par Camille");
    expect(rows[0]!.text()).toContain(
      new Date("2026-11-11T12:00:00Z").toLocaleDateString("fr", {
        dateStyle: "medium",
      }),
    );
    expect(rows[1]!.text()).toContain("À corriger");
    expect(rows[1]!.text()).toContain("Suggestion de champ");
    expect(rows[1]!.text()).toContain("par dom");
    expect(rows[1]!.text()).toContain("3");
    w.unmount();
  });

  // Lot E, tranché le 2026-11-14 : le quota était lu deux fois au chargement, et à chaque retour sur l'onglet.
  it("ne lit le quota qu'une fois au chargement et au retour sur « Mes propositions »", async () => {
    const w = await mountAs("contributor");
    expect(api.quota).toHaveBeenCalledTimes(1);
    await openTab(w, "À relire");
    await openTab(w, "Mes propositions");
    expect(api.quota).toHaveBeenCalledTimes(2);
    w.unmount();
  });

  it("ignore `?scope=review` pour un membre qui ne relit pas", async () => {
    const w = await mountAs("user", "/proposals?scope=review");
    expect(api.list).toHaveBeenCalledWith({
      page: 1,
      per_page: 20,
      scope: "mine",
    });
    expect(tabs(w)).toEqual(["Mes propositions"]);
    w.unmount();
  });

  it("donne à un contributeur la file « À relire » et son nombre, sans quota", async () => {
    api.list.mockImplementation(({ scope }: { scope: string }) =>
      Promise.resolve(
        page(
          scope === "review"
            ? [proposal({ id: "p9", title: "Correction : Dune" })]
            : [],
        ),
      ),
    );
    const w = await mountAs("contributor");
    expect(tabs(w)).toEqual(["Mes propositions", "À relire 4"]);
    expect(w.find('[data-test="review-count"]').text()).toBe("4");
    expect(w.text()).toContain("Aucune proposition.");

    await openTab(w, "À relire");
    expect(api.list).toHaveBeenLastCalledWith({
      page: 1,
      per_page: 20,
      scope: "review",
    });
    expect(w.find('[data-test="proposals"]').text()).toContain(
      "Correction : Dune",
    );
    expect(w.find('[data-test="proposal-quota"]').exists()).toBe(false);
    w.unmount();
  });

  it("ouvre directement la file à relire depuis `?scope=review`", async () => {
    api.list.mockResolvedValue(page([]));
    const w = await mountAs("admin", "/proposals?scope=review");
    expect(api.list).toHaveBeenCalledWith({
      page: 1,
      per_page: 20,
      scope: "review",
    });
    expect(w.find(".el-tabs__item.is-active").text()).toContain("À relire");
    expect(w.text()).toContain("Rien à relire pour l'instant.");
    w.unmount();
  });

  it("envoie une suggestion de champ, puis relit la liste et le quota", async () => {
    const w = await mountAs("user");
    const quotaReads = api.quota.mock.calls.length;
    await w.find('[data-test="suggest-field"]').trigger("click");
    await flushPromises();
    const body = document.querySelector(
      'textarea[data-test="text-proposal-body"]',
    ) as HTMLTextAreaElement;
    body.value = "  Ajouter le traducteur aux romans ";
    body.dispatchEvent(new Event("input"));
    await flushPromises();
    (
      document.querySelector(
        '[data-test="text-proposal-send"]',
      ) as HTMLButtonElement
    ).click();
    await flushPromises();
    expect(api.create).toHaveBeenCalledWith({
      kind: "schema_suggestion",
      title: "Suggestion de champ",
      description: "Ajouter le traducteur aux romans",
      item_id: undefined,
      submit: true,
    });
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(api.quota).toHaveBeenCalledTimes(quotaReads + 1);
    expect(w.findComponent({ name: "ElDialog" }).props("modelValue")).toBe(
      false,
    );
    w.unmount();
  });

  // Audit C-035 : `?scope=review` se lisait sans jamais s'écrire ; après chaque fiche, « Mes propositions », page 1.
  it("garde la file et la page dans l'adresse, et les confie à la fiche ouverte", async () => {
    api.list.mockResolvedValue(page([proposal({ id: "p9" })], 45, 2));
    const w = await mountAs("contributor", "/proposals?scope=review&page=2");
    expect(api.list).toHaveBeenCalledExactlyOnceWith({
      page: 2,
      per_page: 20,
      scope: "review",
    });
    expect(w.get('[data-test="proposals"] a').attributes("href")).toBe(
      "/proposals/p9?scope=review&page=2",
    );
    await openTab(w, "Mes propositions");
    expect(w.vm.$route.query).toEqual({});
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(api.list).toHaveBeenLastCalledWith({
      page: 1,
      per_page: 20,
      scope: "mine",
    });
    await openTab(w, "À relire");
    expect(w.vm.$route.query).toEqual({ scope: "review" });
    w.unmount();
  });

  it("pagine : la page suivante se charge dans la même file", async () => {
    api.list.mockImplementation(({ page: p }: { page: number }) =>
      Promise.resolve(
        page(
          Array.from({ length: p === 2 ? 2 : 20 }, (_, i) =>
            proposal({ id: `p${p}-${i}` }),
          ),
          22,
          p,
        ),
      ),
    );
    const w = await mountAs("user");
    expect(w.findAll('[data-test="proposals"] li')).toHaveLength(20);
    await w
      .findAll(".el-pager li.number")
      .find((li) => li.text() === "2")!
      .trigger("click");
    await flushPromises();
    expect(api.list).toHaveBeenLastCalledWith({
      page: 2,
      per_page: 20,
      scope: "mine",
    });
    expect(w.findAll('[data-test="proposals"] li')).toHaveLength(2);
    w.unmount();
  });

  // Audit U-027 : un échec s'affichait « Aucune proposition ».
  it("une liste qui ne se charge pas ne passe pas pour vide ; « Réessayer » recharge", async () => {
    api.list.mockRejectedValueOnce(new Error("réseau"));
    const w = await mountAs("user");
    expect(w.get('[data-test="load-error"]').text()).toContain("réseau");
    expect(w.text()).not.toContain("Aucune proposition.");
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(w.find('[data-test="load-error"]').exists()).toBe(false);
    expect(w.find('[data-test="proposals"]').exists()).toBe(true);
    w.unmount();
  });
});
