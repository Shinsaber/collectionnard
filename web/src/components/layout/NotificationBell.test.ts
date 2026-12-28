import { expectLoadErrorThenRetry } from "../../../tests/loadError";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { useAuthStore } from "@/stores/auth";
import { expectAccessible } from "../../../tests/a11y";
import NotificationBell from "./NotificationBell.vue";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  read: vi.fn(),
  reviewCount: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  notificationApi: { list: api.list, read: api.read },
  proposalApi: { reviewCount: api.reviewCount },
  extractApiError: () => ({ message: "" }),
}));

async function mountBell(role: "user" | "contributor") {
  useAuthStore().user = {
    id: "u",
    username: "u",
    email: "",
    role,
    created_at: "",
    updated_at: "",
  };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  await router.push("/");
  const w = mount(NotificationBell, {
    // Transitions réelles : le focus entre dans le panneau à la fin de la sienne (after-enter).
    global: { plugins: [ElementPlus, router], stubs: { transition: false } },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}

describe("NotificationBell", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    document.body.innerHTML = "";
    Object.values(api).forEach((m) => m.mockReset());
    api.read.mockResolvedValue(undefined);
    api.reviewCount.mockResolvedValue(3);
    api.list.mockResolvedValue({
      data: [
        {
          id: "n1",
          kind: "proposal_accepted",
          payload: { proposal_id: "p1", title: "Tome 3", by: "dominique" },
          created_at: "2026-10-18T10:00:00Z",
        },
      ],
      total: 1,
      page: 1,
      per_page: 10,
      unread: 1,
    });
  });

  it("compte les non-lues, et les propositions à relire pour un modérateur", async () => {
    const w = await mountBell("contributor");
    expect(w.find('[data-test="notification-bell"] .sr-only').text()).toBe(
      "Notifications (4 non lues)",
    );
    await w.find('[data-test="notification-bell"]').trigger("click");
    await flushPromises();
    const panel = document.querySelector('[data-test="notification-panel"]')!;
    expect(panel.textContent).toContain("dominique a accepté « Tome 3 »");
    expect(panel.textContent).toContain("3 propositions à relire");
    // Panneau téléporté dans body (décision 2 de l’audit UX).
    await expectAccessible(document.body, "NotificationBell");
  });

  // Audit U-005 : le panneau était une infobulle, et le focus restait sur la cloche.
  it("ouvre un dialogue nommé qui prend le focus, et le rend à la cloche après Échap", async () => {
    const w = await mountBell("user");
    const bell = w.find<HTMLButtonElement>('[data-test="notification-bell"]');
    expect(bell.attributes("aria-haspopup")).toBe("dialog");
    expect(bell.attributes("aria-expanded")).toBe("false");

    bell.element.focus();
    await bell.trigger("click");
    // Ouverture et fermeture passent par un minuteur d'Element Plus (`show-after`, `hide-after`) puis la
    // transition : leur effet est attendu, sans durée fixe (audit Q-034).
    await vi.waitFor(() =>
      expect(bell.attributes("aria-expanded")).toBe("true"),
    );
    const dialog = document
      .querySelector('[data-test="notification-panel"]')!
      .closest('[role="dialog"]')!;
    expect(dialog).not.toBeNull();
    expect(dialog.getAttribute("aria-label")).toBe("Notifications");
    await vi.waitFor(() =>
      expect(dialog.contains(document.activeElement)).toBe(true),
    );

    // Tab depuis la dernière cible revient à la première : le focus reste dans le panneau.
    const targets = [...dialog.querySelectorAll<HTMLElement>("a, button")];
    targets[targets.length - 1]!.focus();
    const tab = new KeyboardEvent("keydown", {
      key: "Tab",
      bubbles: true,
      cancelable: true,
    });
    document.activeElement!.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(targets[0]);

    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        code: "Escape",
        bubbles: true,
      }),
    );
    await vi.waitFor(() =>
      expect(bell.attributes("aria-expanded")).toBe("false"),
    );
    expect(document.activeElement).toBe(bell.element);
  });

  it("un membre ne demande pas la file à relire ; un clic marque comme lu", async () => {
    const w = await mountBell("user");
    expect(api.reviewCount).not.toHaveBeenCalled();
    await w.find('[data-test="notification-bell"]').trigger("click");
    await flushPromises();
    document
      .querySelector<HTMLElement>('[data-test="notification-panel"] a')!
      .click();
    await flushPromises();
    expect(api.read).toHaveBeenCalledWith(["n1"]);
  });

  // Phase 8, lot 4b : un masquage, ou la réponse à sa contestation, mène à la page de la décision et de son recours.
  it("mène un masquage et la réponse à sa contestation vers la page de la décision", async () => {
    const note = (
      id: string,
      kind: string,
      payload: Record<string, unknown>,
    ) => ({
      id,
      kind,
      payload,
      created_at: "2026-11-21T10:00:00Z",
    });
    api.list.mockResolvedValue({
      data: [
        note("n1", "comment_hidden", {
          item_id: "i1",
          reason: "Hors sujet",
          ground: "terms",
          target_kind: "comment",
          target_id: "c1",
        }),
        note("n2", "appeal_upheld", {
          target_kind: "review",
          target_id: "r1",
          decision: "Injure confirmée.",
        }),
        note("n3", "review_hidden", { item_id: "i2", reason: "Ancien" }),
        note("n4", "review_merged", { item_id: "i3" }),
      ],
      total: 4,
      page: 1,
      per_page: 10,
      unread: 3,
    });
    const w = await mountBell("user");
    await w.find('[data-test="notification-bell"]').trigger("click");
    await flushPromises();
    const links = [
      ...document.querySelectorAll<HTMLAnchorElement>(
        '[data-test="notification-panel"] li a',
      ),
    ];
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/decision/comment/c1",
      "/decision/review/r1",
      // Masquage antérieur au lot 4b : sans contenu visé, la fiche.
      "/items/i2",
      // Version 1.0, lot 7 : deux fiches fusionnées, la fiche gardée.
      "/items/i3",
    ]);
    expect(links[3]!.textContent).toContain("le plus récent est gardé");
    expect(links[1]!.textContent).toContain(
      "Votre contestation a été rejetée : Injure confirmée.",
    );
  });

  // Audit U-027 : un échec passait pour un état vide, sous un message éphémère.
  it("ouverte sans réponse du serveur, dit l'échec ; « Réessayer » recharge et garde le focus dans le panneau", async () => {
    const answer = await api.list();
    api.list.mockRejectedValue(new Error("réseau"));
    const w = await mountBell("user");
    await w.find('[data-test="notification-bell"]').trigger("click");
    const panel = () =>
      document.querySelector('[data-test="notification-panel"]')!;
    await vi.waitFor(() =>
      expect(panel().querySelector('[data-test="load-error"]')).not.toBeNull(),
    );
    api.list.mockResolvedValue(answer);
    await expectLoadErrorThenRetry(panel(), "Aucune notification.");
    expect(panel().textContent).toContain("dominique a accepté « Tome 3 »");
    expect(panel().contains(document.activeElement)).toBe(true);
    w.unmount();
  });
});
