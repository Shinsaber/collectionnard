import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter, type Router } from "vue-router";
import type { Friendship, PublicProfile } from "@/api/types";

const members = vi.hoisted(() => ({ list: vi.fn() }));
const friends = vi.hoisted(() => ({
  list: vi.fn(),
  requests: vi.fn(),
  request: vi.fn(),
  accept: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  memberApi: members,
  friendApi: friends,
  friendLinkApi: { list: vi.fn().mockResolvedValue([]) },
  blockApi: { create: vi.fn() },
  extractApiError: (e: { message?: string }) => ({ message: e?.message ?? "" }),
}));

import MembersView from "./MembersView.vue";

const profile = (over: Partial<PublicProfile>): PublicProfile => ({
  username: "camille",
  profile_visibility: "members",
  created_at: "2026-10-01T00:00:00Z",
  ...over,
});
const friendship = (over: Partial<Friendship>): Friendship => ({
  id: "f1",
  status: "accepted",
  incoming: false,
  user: { username: "camille", display_name: "Camille" },
  profile_visible: true,
  created_at: "2026-11-01T00:00:00Z",
  accepted_at: "2026-11-02T00:00:00Z",
  ...over,
});
const page = <T>(data: T[], total = data.length, p = 1) => ({
  data,
  total,
  page: p,
  per_page: 20,
  total_pages: Math.ceil(total / 20),
});

let router: Router;
async function mountAt(path: string) {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  await router.push(path);
  await router.isReady();
  const w = mount(MembersView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}

async function openTab(w: VueWrapper, label: string) {
  await w
    .findAll(".el-tabs__item")
    .find((el) => el.text() === label)!
    .trigger("click");
  await flushPromises();
}

describe("MembersView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    members.list.mockReset();
    Object.values(friends).forEach((m) => m.mockReset());
    members.list.mockResolvedValue(
      page([
        profile({
          username: "camille",
          display_name: "Camille",
          bio: "Lectrice de mangas",
        }),
        profile({ username: "dom", profile_visibility: "public" }),
      ]),
    );
    friends.list.mockResolvedValue(page([friendship({})]));
    friends.requests.mockResolvedValue(
      page([
        friendship({
          id: "r1",
          status: "pending",
          incoming: true,
          user: { username: "eve" },
          accepted_at: undefined,
        }),
      ]),
    );
  });
  afterEach(() => {
    ElMessage.closeAll();
    document.body.innerHTML = "";
  });

  it("ouvre sur l'onglet « Amis » : mes amis et les demandes reçues", async () => {
    const w = await mountAt("/members");
    expect(w.findAll(".el-tabs__item").map((el) => el.text())).toEqual([
      "Amis",
      "Annuaire",
    ]);
    expect(w.find(".el-tabs__item.is-active").text()).toBe("Amis");
    expect(friends.list).toHaveBeenCalled();
    expect(w.findAll('[data-test="friend"]')).toHaveLength(1);
    expect(w.find('[data-test="friend"]').text()).toContain("Camille");
    expect(w.find('[data-test="friend-requests-received"]').text()).toContain(
      "eve",
    );
    // L'annuaire, onglet paresseux, n'est pas rendu tant qu'on ne l'ouvre pas.
    expect(w.find('[data-test="member"]').exists()).toBe(false);
    // Lot E, tranché le 2026-11-14 : il était pourtant chargé dès le montage.
    expect(members.list).not.toHaveBeenCalled();
    w.unmount();
  });

  it("accepte une demande d'ami depuis l'onglet « Amis »", async () => {
    friends.accept.mockResolvedValue(friendship({ id: "r1" }));
    const w = await mountAt("/members");
    await w.find('[data-test="friend-accept"]').trigger("click");
    await flushPromises();
    expect(friends.accept).toHaveBeenCalledWith("r1");
    expect(friends.list).toHaveBeenCalledTimes(2);
    w.unmount();
  });

  it("ouvre l'annuaire : chaque profil mène à sa page, nom affiché ou à défaut identifiant", async () => {
    const w = await mountAt("/members");
    await openTab(w, "Annuaire");
    expect(router.currentRoute.value.query).toEqual({ tab: "directory" });
    expect(members.list).toHaveBeenCalledWith({ page: 1, per_page: 20 });
    const cards = w.findAll('[data-test="member"]');
    expect(cards.map((c) => c.attributes("href"))).toEqual([
      "/u/camille",
      "/u/dom",
    ]);
    expect(cards[0]!.text()).toContain("Camille");
    expect(cards[0]!.text()).toContain("@camille");
    expect(cards[0]!.text()).toContain("Lectrice de mangas");
    expect(cards[1]!.text()).toContain("dom");
    expect(cards[1]!.text()).toContain("@dom");

    await openTab(w, "Amis");
    expect(router.currentRoute.value.query).toEqual({});
    // Rouvrir l'onglet garde la page déjà chargée.
    await openTab(w, "Annuaire");
    expect(members.list).toHaveBeenCalledTimes(1);
    w.unmount();
  });

  it("ouvre directement l'annuaire depuis un lien `?tab=directory`", async () => {
    const w = await mountAt("/members?tab=directory");
    expect(w.find(".el-tabs__item.is-active").text()).toBe("Annuaire");
    expect(w.findAll('[data-test="member"]')).toHaveLength(2);
    expect(members.list).toHaveBeenCalledTimes(1);
    w.unmount();
  });

  it("dit que l'annuaire est vide", async () => {
    members.list.mockResolvedValue(page([]));
    const w = await mountAt("/members?tab=directory");
    expect(w.text()).toContain("Aucun profil visible pour l'instant.");
    expect(w.find('[data-test="member"]').exists()).toBe(false);
    w.unmount();
  });

  // Audit C-035 : la page de l'annuaire, et celle des amis, se perdaient au retour d'un profil.
  it("lit et garde la page de chaque liste dans l'adresse", async () => {
    members.list.mockResolvedValue(page([profile({})], 45, 2));
    const w = await mountAt("/members?tab=directory&page=2");
    expect(members.list).toHaveBeenCalledExactlyOnceWith({
      page: 2,
      per_page: 20,
    });
    w.findAllComponents({ name: "ElPagination" })
      .find((p) => p.props("currentPage") === 2)!
      .vm.$emit("current-change", 3);
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({
      tab: "directory",
      page: "3",
    });
    expect(members.list).toHaveBeenCalledTimes(2);
    w.unmount();

    friends.list.mockResolvedValue(page([], 45, 3));
    const other = await mountAt("/members?fpage=3");
    expect(friends.list).toHaveBeenCalledWith({ page: 3, per_page: 20 });
    other.unmount();
  });

  it("pagine l'annuaire : la page suivante se charge", async () => {
    members.list.mockImplementation(({ page: p }: { page: number }) =>
      Promise.resolve(
        page(
          Array.from({ length: p === 2 ? 3 : 20 }, (_, i) =>
            profile({ username: `membre${p}-${i}` }),
          ),
          23,
          p,
        ),
      ),
    );
    const w = await mountAt("/members?tab=directory");
    expect(w.findAll('[data-test="member"]')).toHaveLength(20);
    await w
      .findAll(".el-pager li.number")
      .find((li) => li.text() === "2")!
      .trigger("click");
    await flushPromises();
    expect(members.list).toHaveBeenLastCalledWith({ page: 2, per_page: 20 });
    expect(w.findAll('[data-test="member"]')).toHaveLength(3);
    w.unmount();
  });

  // Audit U-027 : un échec s'affichait « Aucun profil visible ».
  it("un annuaire qui ne se charge pas ne passe pas pour vide ; « Réessayer » recharge", async () => {
    members.list.mockRejectedValueOnce(new Error("réseau"));
    const w = await mountAt("/members?tab=directory");
    expect(w.get('[data-test="load-error"]').text()).toContain("réseau");
    expect(w.text()).not.toContain("Aucun profil visible pour l'instant.");
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(w.find('[data-test="load-error"]').exists()).toBe(false);
    expect(w.findAll('[data-test="member"]')).toHaveLength(2);
    w.unmount();
  });

  it("rouvrir l'onglet d'un annuaire en échec le recharge aussi", async () => {
    members.list.mockRejectedValueOnce(new Error("réseau"));
    const w = await mountAt("/members?tab=directory");
    await openTab(w, "Amis");
    await openTab(w, "Annuaire");
    expect(members.list).toHaveBeenCalledTimes(2);
    expect(w.findAll('[data-test="member"]')).toHaveLength(2);
    w.unmount();
  });
});
