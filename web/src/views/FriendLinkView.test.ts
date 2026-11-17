import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { useAuthStore } from "@/stores/auth";
import FriendLinkView from "./FriendLinkView.vue";

const api = vi.hoisted(() => ({ open: vi.fn(), accept: vi.fn() }));
vi.mock("@/api/client", () => ({
  friendLinkApi: api,
  extractApiError: () => ({ message: "" }),
}));

const link = {
  id: "l1",
  user: { username: "camille", display_name: "Camille" },
  created_at: "2026-11-08T00:00:00Z",
  expires_at: "2026-11-15T00:00:00Z",
};

async function mountView(token = "tok") {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  const push = vi.spyOn(router, "push");
  const w = mount(FriendLinkView, {
    props: { token },
    global: {
      plugins: [ElementPlus, router],
      stubs: { PageHeader: true, UserAvatar: true },
    },
  });
  await flushPromises();
  return { w, push };
}

describe("FriendLinkView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    api.open.mockReset();
    api.accept.mockReset();
  });

  it("montre qui invite, puis accepte et mène aux amis", async () => {
    api.open.mockResolvedValue(link);
    api.accept.mockResolvedValue({});
    const { w, push } = await mountView();
    expect(api.open).toHaveBeenCalledWith("tok");
    expect(w.find('[data-test="friend-link-invites"]').text()).toContain(
      "Camille",
    );
    await w.find('[data-test="friend-link-accept"]').trigger("click");
    await flushPromises();
    expect(api.accept).toHaveBeenCalledWith("tok");
    expect(push).toHaveBeenCalledWith("/members");
  });

  // Audit U-027 : une panne du serveur ne se distinguait pas d'un lien invalide.
  it("une panne n'est pas un lien invalide : elle se dit, et « Réessayer » rouvre le lien", async () => {
    api.open
      .mockRejectedValueOnce({ response: { status: 500 } })
      .mockResolvedValue(link);
    const { w } = await mountView();
    expect(w.find('[data-test="friend-link-invalid"]').exists()).toBe(false);
    expect(w.get('[data-test="load-error"]').text()).toContain(
      "Chargement impossible",
    );
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(w.find('[data-test="friend-link-invites"]').text()).toContain(
      "Camille",
    );
  });

  it("lien invalide : un seul message", async () => {
    api.open.mockRejectedValue({ response: { status: 404 } });
    const { w } = await mountView();
    expect(w.find('[data-test="friend-link-invalid"]').exists()).toBe(true);
  });

  // Audit S-010 : la page est ouverte par `/friend?token=…` ; sans jeton, rien n'est demandé au serveur.
  it("sans jeton : lien invalide, aucun appel", async () => {
    const { w } = await mountView("");
    expect(w.find('[data-test="friend-link-invalid"]').exists()).toBe(true);
    expect(api.open).not.toHaveBeenCalled();
  });

  it("son propre lien ne s'accepte pas", async () => {
    api.open.mockResolvedValue(link);
    useAuthStore().user = {
      username: "camille",
    } as unknown as ReturnType<typeof useAuthStore>["user"];
    const { w } = await mountView();
    expect(w.find('[data-test="friend-link-accept"]').exists()).toBe(false);
  });
});
