import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessageBox } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import fixtures from "../../tests/fixtures/seed-schemas.json";
import { answerConfirm, confirmMessage } from "../../tests/messageBox";
import { useAuthStore } from "@/stores/auth";
import type { Item, Review, User } from "@/api/types";

const reviews = vi.hoisted(() => ({ listMine: vi.fn() }));
const invitations = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("@/api/client", () => ({
  meApi: {},
  reviewApi: reviews,
  uploadApi: {},
  invitationApi: invitations,
  blockApi: {
    list: vi.fn().mockResolvedValue({ data: [], total: 0, page: 1 }),
  },
  extractApiError: (e: { message?: string }) => ({ message: e?.message ?? "" }),
}));

import ProfileView from "./ProfileView.vue";

const comic = fixtures.find((f) => f.name === "Comic")!;
const review: Review = {
  id: "r1",
  item_id: "i1",
  item: {
    id: "i1",
    item_type_id: comic.id,
    item_type: { attributes_schema: comic.schema },
    attributes: { title: "Blacksad" },
    created_at: "",
    updated_at: "",
  } as unknown as Item,
  rating: 8,
  body: "Superbe dessin.",
  spoiler: false,
  lang: "fr",
  visibility: "friends",
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
};
const user = (over: Partial<User> = {}): User => ({
  id: "u1",
  username: "camille",
  email: "camille@exemple.org",
  role: "user",
  display_name: "Camille",
  bio: "Lectrice",
  avatar: "",
  profile_visibility: "members",
  accepts_recommendations: true,
  created_at: "",
  updated_at: "",
  ...over,
});

async function mountAt(path: string, u: User) {
  useAuthStore().user = u;
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/profile", component: ProfileView },
      { path: "/:any(.*)*", component: { template: "<div />" } },
    ],
  });
  await router.push(path);
  const w = mount(RouterView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return { w, router };
}
const tabNames = (w: VueWrapper) =>
  w.findAll('[role="tab"]').map((t) => t.text());
const active = (w: VueWrapper) =>
  w.get('[role="tab"][aria-selected="true"]').text();
async function open(w: VueWrapper, name: string) {
  await w
    .findAll('[role="tab"]')
    .find((t) => t.text() === name)!
    .trigger("click");
  await flushPromises();
}

describe("ProfileView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    reviews.listMine.mockReset().mockResolvedValue({
      data: [review],
      total: 1,
      page: 1,
      per_page: 10,
      total_pages: 1,
    });
    invitations.list.mockReset().mockResolvedValue([]);
  });
  afterEach(() => {
    ElMessageBox.close();
    document.body.innerHTML = "";
  });

  // Retours d'essai du 2026-12-28 : six cartes à la suite, la page était longue à parcourir.
  it("ouvre sur le profil, le reste rangé en onglets", async () => {
    const { w } = await mountAt("/profile", user());
    expect(w.text()).toContain("Compte camille · camille@exemple.org");
    expect(tabNames(w)).toEqual([
      "Profil",
      "Mes avis",
      "Sécurité",
      "Mes données",
    ]);
    expect(active(w)).toBe("Profil");
    expect(w.find('[data-test="profile-form"]').exists()).toBe(true);
    // Un onglet ne se charge qu'ouvert.
    expect(reviews.listMine).not.toHaveBeenCalled();
    w.unmount();
  });

  it("chaque onglet montre ses cartes et se retrouve par l'adresse", async () => {
    const { w, router } = await mountAt("/profile", user());
    await open(w, "Mes avis");
    expect(router.currentRoute.value.query.tab).toBe("reviews");
    expect(reviews.listMine).toHaveBeenCalledWith({ page: 1, per_page: 10 });
    const mine = w.find('[data-test="my-reviews"]');
    expect(mine.find('[data-test="review-item"]').text()).toBe("Blacksad");
    expect(mine.text()).toContain("Amis");
    w.unmount();

    const security = await mountAt("/profile?tab=security", user());
    expect(active(security.w)).toBe("Sécurité");
    expect(security.w.find('[autocomplete="current-password"]').exists()).toBe(
      true,
    );
    expect(security.w.find('[data-test="blocks"]').exists()).toBe(true);
    security.w.unmount();

    const data = await mountAt("/profile?tab=data", user());
    expect(data.w.find('[data-test="export-account"]').exists()).toBe(true);
    expect(data.w.find('[data-test="offline-copy"]').exists()).toBe(true);
    data.w.unmount();
  });

  it("montre les invitations à qui peut inviter ; sinon leur adresse mène au profil", async () => {
    const guest = await mountAt("/profile?tab=invitations", user());
    expect(active(guest.w)).toBe("Profil");
    expect(invitations.list).not.toHaveBeenCalled();
    guest.w.unmount();

    const host = await mountAt(
      "/profile?tab=invitations",
      user({ can_invite: true }),
    );
    expect(active(host.w)).toBe("Invitations");
    expect(host.w.find('[data-test="invitation-form"]').exists()).toBe(true);
    expect(invitations.list).toHaveBeenCalled();
    host.w.unmount();
  });

  it("changer d'onglet garde la saisie du profil, sans rien demander ; quitter la page demande", async () => {
    const { w, router } = await mountAt("/profile", user());
    const name = () => w.get('[data-test="profile-form"] input[id$="-name"]');
    await name().setValue("En cours");
    await open(w, "Sécurité");
    expect(router.currentRoute.value.query.tab).toBe("security");
    expect(confirmMessage()).toBeNull();
    await open(w, "Profil");
    expect((name().element as HTMLInputElement).value).toBe("En cours");

    // Depuis un autre onglet aussi : la saisie, cachée, serait perdue.
    await open(w, "Sécurité");
    void router.push("/items");
    await answerConfirm(false);
    expect(router.currentRoute.value.path).toBe("/profile");
    w.unmount();
  });
});
