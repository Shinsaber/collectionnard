import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus, { ElMessage } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import { useAuthStore } from "@/stores/auth";
import type {
  Friendship,
  ItemType,
  PublicCollection,
  PublicProfile,
  Review,
} from "@/api/types";
import fixtures from "../../../tests/fixtures/seed-schemas.json";
import PublicProfileView from "./PublicProfileView.vue";

const api = vi.hoisted(() => ({
  profile: vi.fn(),
  collections: vi.fn(),
  reviews: vi.fn(),
  request: vi.fn(),
  block: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  publicApi: {
    profile: api.profile,
    collections: api.collections,
    reviews: api.reviews,
  },
  friendApi: { request: api.request },
  blockApi: { create: api.block },
  reportApi: { create: vi.fn() },
  extractApiError: () => ({ message: "" }),
}));

const schemaOf = (name: string) =>
  structuredClone(fixtures.find((f) => f.name === name)!.schema) as Record<
    string,
    unknown
  >;

const profile = (over: Partial<PublicProfile> = {}): PublicProfile => ({
  username: "camille",
  display_name: "Camille",
  bio: "Collectionne les Blu-ray de Jeunet.",
  profile_visibility: "public",
  created_at: "2025-03-15T12:00:00Z",
  ...over,
});

const ownership: PublicCollection = {
  id: "c1",
  name: "Mes Blu-ray",
  description: "L'étagère du salon",
  item_count: 3,
  visibility: "public",
  owner: { username: "camille", display_name: "Camille" },
  created_at: "",
  updated_at: "",
  collection_type: {
    id: "d-ownership",
    name: "Ownership",
    attributes_schema: schemaOf("Ownership"),
    item_type_ids: [],
    created_at: "",
    updated_at: "",
  },
};

const filmType = {
  id: "b-film",
  name: "Film",
  attributes_schema: schemaOf("Film"),
  display_order: 100,
  review_type_id: null,
  created_at: "",
  updated_at: "",
} satisfies ItemType;

const review: Review = {
  id: "r1",
  item_id: "i1",
  item: {
    id: "i1",
    item_type_id: filmType.id,
    item_type: filmType,
    attributes: { title: "Delicatessen" },
    created_at: "",
    updated_at: "",
  },
  rating: 8,
  body: "Toujours aussi drôle.",
  spoiler: false,
  lang: "fr",
  visibility: "public",
  author: { username: "camille", display_name: "Camille" },
  created_at: "2026-10-01T10:00:00Z",
  updated_at: "2026-10-01T10:00:00Z",
};

const reviewPage = (data: Review[]) => ({
  data,
  total: data.length,
  page: 1,
  per_page: 10,
  total_pages: 1,
});

const Page = defineComponent({
  render: () => h("p", { "data-test": "other-page" }),
});

/** Ouvre `path` ; `me` : membre connecté (sinon lecteur anonyme). */
async function open(path: string, me?: string) {
  if (me) {
    const auth = useAuthStore();
    auth.token = "jeton";
    auth.user = {
      id: "u-me",
      username: me,
      email: "",
      role: "user",
      created_at: "",
      updated_at: "",
    };
  }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/u/:username", component: PublicProfileView, props: true },
      { path: "/:any(.*)*", component: Page },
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

const httpError = (status: number) =>
  Object.assign(new Error(String(status)), { response: { status } });
const toast = (type: "error" | "success") =>
  document.body.querySelector(`.el-message--${type}`);

enableAutoUnmount(afterEach);

describe("PublicProfileView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    // Aucune session ouverte sur l'appareil (Phase 8, lot 5b : la session elle-même est un cookie).
    localStorage.removeItem("colec-session");
    Object.values(api).forEach((m) => m.mockReset());
    document.body.innerHTML = "";
    api.profile.mockResolvedValue(profile());
    api.collections.mockResolvedValue([ownership]);
    api.reviews.mockResolvedValue(reviewPage([review]));
  });
  afterEach(() => ElMessage.closeAll());

  it("présente le membre, ses collections visibles et ses avis signés", async () => {
    const { w } = await open("/u/camille");
    expect(api.profile).toHaveBeenCalledWith("camille");
    expect(api.collections).toHaveBeenCalledWith("camille");
    expect(api.reviews).toHaveBeenCalledWith("camille", {
      page: 1,
      per_page: 10,
    });
    expect(w.find("h1").text()).toBe("Camille");
    expect(w.text()).toContain("@camille · Membre depuis mars 2025");
    expect(w.text()).toContain("Collectionne les Blu-ray de Jeunet.");

    const card = w.find('[data-test="public-collection"]');
    expect(card.attributes("href")).toBe("/c/c1");
    expect(card.text()).toContain("Mes Blu-ray");
    expect(card.text()).toContain("Possession · 3 items");
    expect(card.text()).toContain("L'étagère du salon");

    const reviews = w.find('[data-test="public-reviews"]');
    expect(reviews.text()).toContain("Delicatessen");
    expect(reviews.text()).toContain("Toujours aussi drôle.");
  });

  it("un lecteur anonyme n'a ni invitation, ni blocage, ni lien vers les fiches", async () => {
    const { w } = await open("/u/camille");
    expect(w.find('[data-test="profile-invite-friend"]').exists()).toBe(false);
    expect(w.find('[data-test="block-author"]').exists()).toBe(false);
    expect(w.find('a[href="/items/i1"]').exists()).toBe(false);
  });

  it("son propre profil n'offre ni invitation ni blocage", async () => {
    const { w } = await open("/u/camille", "camille");
    expect(w.find("h1").text()).toBe("Camille");
    expect(w.find('[data-test="profile-invite-friend"]').exists()).toBe(false);
    expect(w.find('[data-test="block-author"]').exists()).toBe(false);
  });

  // Phase 8, lot 4c : un membre signale un profil qui montre plus que son nom ; ni le sien, ni anonymement.
  it("un membre connecté signale le profil d'un autre, s'il montre plus que son nom", async () => {
    const { w } = await open("/u/camille", "dominique");
    await w.get('[data-test="profile-report"]').trigger("click");
    await flushPromises();
    expect(document.body.querySelector(".el-dialog__title")?.textContent).toBe(
      "Signaler ce profil",
    );
    w.unmount();

    const own = await open("/u/camille", "camille");
    expect(own.w.find('[data-test="profile-report"]').exists()).toBe(false);
    own.w.unmount();
    const anonymous = await open("/u/camille");
    expect(anonymous.w.find('[data-test="profile-report"]').exists()).toBe(
      false,
    );
    anonymous.w.unmount();

    api.profile.mockResolvedValue(
      profile({ display_name: undefined, bio: undefined, avatar: undefined }),
    );
    const empty = await open("/u/camille", "dominique");
    expect(empty.w.find('[data-test="profile-report"]').exists()).toBe(false);
  });

  it("un membre connecté invite en ami depuis le profil d'un autre", async () => {
    api.request.mockResolvedValue({
      id: "f1",
      status: "pending",
      incoming: false,
      user: { username: "camille", display_name: "Camille" },
      profile_visible: true,
      created_at: "",
    } satisfies Friendship);
    const { w } = await open("/u/camille", "dominique");
    expect(w.find('a[href="/items/i1"]').exists()).toBe(true);
    await w.find('[data-test="profile-invite-friend"]').trigger("click");
    await flushPromises();
    expect(api.request).toHaveBeenCalledWith("camille");
    expect(toast("success")?.textContent).toContain(
      "Demande envoyée à Camille.",
    );
  });

  it("une invitation qui vaut acceptation le dit", async () => {
    api.request.mockResolvedValue({
      id: "f1",
      status: "accepted",
      incoming: false,
      user: { username: "camille" },
      profile_visible: true,
      created_at: "",
    } satisfies Friendship);
    const { w } = await open("/u/camille", "dominique");
    await w.find('[data-test="profile-invite-friend"]').trigger("click");
    await flushPromises();
    expect(toast("success")?.textContent).toContain(
      "camille et vous êtes maintenant amis.",
    );
  });

  it("une invitation refusée par le serveur affiche l'erreur", async () => {
    api.request.mockRejectedValue(httpError(422));
    const { w } = await open("/u/camille", "dominique");
    await w.find('[data-test="profile-invite-friend"]').trigger("click");
    await flushPromises();
    expect(toast("error")).not.toBeNull();
    expect(toast("success")).toBeNull();
  });

  it("bloquer le membre recharge ses avis (ceux d'un membre bloqué me sont masqués)", async () => {
    api.block.mockResolvedValue({ id: "b1" });
    const { w } = await open("/u/camille", "dominique");
    api.reviews.mockResolvedValue(reviewPage([]));
    await w.find('[data-test="block-author"]').trigger("click");
    await flushPromises();
    (
      document.querySelector(
        ".el-message-box__btns .el-button--danger",
      ) as HTMLButtonElement
    ).click();
    await flushPromises();
    expect(api.block).toHaveBeenCalledWith({ username: "camille" });
    expect(api.reviews).toHaveBeenCalledTimes(2);
    expect(w.find('[data-test="public-reviews"]').text()).toContain(
      "Aucun avis signé.",
    );
  });

  it("sans collection visible ni avis, le dit", async () => {
    api.collections.mockResolvedValue([]);
    api.reviews.mockResolvedValue(reviewPage([]));
    const { w } = await open("/u/camille");
    expect(w.text()).toContain("Aucune collection visible.");
    expect(w.text()).toContain("Aucun avis signé.");
    expect(w.find('[data-test="public-collection"]').exists()).toBe(false);
  });

  it("recharge quand l'URL désigne un autre membre, et ouvre une collection", async () => {
    const { w, router } = await open("/u/camille");
    api.profile.mockResolvedValue(
      profile({ username: "dominique", display_name: "", bio: "" }),
    );
    await router.push("/u/dominique");
    await flushPromises();
    expect(api.profile).toHaveBeenLastCalledWith("dominique");
    expect(api.collections).toHaveBeenLastCalledWith("dominique");
    // Sans nom affiché, le nom d'utilisateur le remplace.
    expect(w.find("h1").text()).toBe("dominique");

    await w.find('[data-test="public-collection"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/c/c1");
  });

  it("un profil invisible ou inconnu : message, sans erreur affichée", async () => {
    api.profile.mockRejectedValue(httpError(404));
    const { w } = await open("/u/personne");
    expect(w.find('[data-test="public-not-found"]').text()).toBe(
      "Cette page n'existe pas, ou n'est pas visible.",
    );
    expect(w.find('[data-test="public-reviews"]').exists()).toBe(false);
    expect(api.reviews).not.toHaveBeenCalled();
    expect(toast("error")).toBeNull();
  });

  // Audit U-027 : une panne s'affichait « n'existe pas ou n'est pas visible ».
  it("une panne du serveur n'est pas « introuvable » : elle se dit, et « Réessayer » recharge", async () => {
    api.collections.mockRejectedValueOnce(httpError(500));
    const { w } = await open("/u/camille");
    expect(w.find('[data-test="public-not-found"]').exists()).toBe(false);
    expect(w.get('[data-test="load-error"]').text()).toContain(
      "Chargement impossible",
    );
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(w.find("h1").text()).toBe("Camille");
  });
});
