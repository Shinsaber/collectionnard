import { expectLoadErrorThenRetry } from "../../tests/loadError";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { useAuthStore } from "@/stores/auth";
import type { Proposal, Role } from "@/api/types";
import { expectAccessible } from "../../tests/a11y";
import { answerConfirm, confirmMessage } from "../../tests/messageBox";
import ProposalDetailView from "./ProposalDetailView.vue";

const api = vi.hoisted(() => ({
  get: vi.fn(),
  conflicts: vi.fn(),
  accept: vi.fn(),
  reject: vi.fn(),
  comments: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  proposalApi: api,
  itemTypeApi: { list: () => Promise.resolve({ data: [], total: 0 }) },
  relationTypeApi: { list: () => Promise.resolve({ data: [], total: 0 }) },
  collectionTypeApi: { list: vi.fn() },
  extractApiError: (e: { code?: string; message?: string }) => ({
    code: e.code,
    message: e.message ?? "",
  }),
}));

const proposal: Proposal = {
  id: "p1",
  kind: "catalog",
  status: "pending",
  title: "Corriger le tome",
  author: { username: "camille" },
  comment_count: 0,
  created_at: "",
  updated_at: "",
  payload: {
    items: [
      {
        id: "i1",
        item_type_id: "t1",
        attributes: { title: "Proposé", year: 2000 },
      },
    ],
  },
  base: { items: { i1: { title: "Départ", year: 2000 } } },
};

async function mountAs(username: string, role: Role) {
  useAuthStore().user = {
    id: "u",
    username,
    email: "",
    role,
    created_at: "",
    updated_at: "",
  };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  const w = mount(ProposalDetailView, {
    props: { id: "p1" },
    global: { plugins: [ElementPlus, router] },
  });
  await flushPromises();
  return w;
}

describe("ProposalDetailView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.get.mockResolvedValue(proposal);
    api.comments.mockResolvedValue({ data: [], total: 0 });
    api.conflicts.mockResolvedValue([
      {
        kind: "item",
        id: "i1",
        base: { title: "Départ", year: 2000 },
        current: { title: "Actuel", year: 2001 },
        proposed: { title: "Proposé", year: 2000 },
      },
    ]);
    api.accept.mockResolvedValue({ ...proposal, status: "accepted" });
  });

  it("le modérateur tranche le conflit puis accepte la charge fusionnée", async () => {
    const w = await mountAs("dominique", "contributor");
    expect(w.find('[data-test="proposal-conflicts"]').exists()).toBe(true);
    await w.find('[data-test="pick-current-title"] input').setValue(true);
    await w.find('[data-test="proposal-accept"]').trigger("click");
    await flushPromises();
    expect(api.accept).toHaveBeenCalledWith("p1", {
      payload: {
        items: [
          {
            id: "i1",
            item_type_id: "t1",
            attributes: { title: "Actuel", year: 2001 },
          },
        ],
        relations: [],
      },
      conflicts_resolved: true,
      comment: "",
    });
  });

  // Audit Q-049 : la fiche change pendant l'acceptation. Le conflit s'affiche, ce qui est déjà tranché ou écrit reste.
  it("un conflit apparu pendant l'acceptation s'affiche sans rien perdre", async () => {
    const w = await mountAs("dominique", "contributor");
    await w.find('[data-test="pick-current-title"] input').setValue(true);
    api.accept.mockRejectedValueOnce({ code: "proposal_conflict" });
    api.conflicts.mockResolvedValue([
      {
        kind: "item",
        id: "i1",
        base: { title: "Départ", year: 2000 },
        current: { title: "Entre-temps", year: 2002 },
        proposed: { title: "Proposé", year: 2000 },
      },
    ]);
    await w.find('[data-test="proposal-accept"]').trigger("click");
    await flushPromises();
    expect(w.find('[data-test="proposal-conflicts"]').text()).toContain(
      "Entre-temps",
    );
    expect(api.get).toHaveBeenCalledOnce();
    await w.find('[data-test="proposal-accept"]').trigger("click");
    await flushPromises();
    expect(api.accept.mock.lastCall![1].payload.items[0].attributes).toEqual({
      title: "Entre-temps",
      year: 2002,
    });
  });

  it("l'auteur ne modère pas sa proposition ; un membre ne modère pas", async () => {
    let w = await mountAs("camille", "contributor");
    expect(w.find('[data-test="moderation"]').exists()).toBe(false);
    expect(w.find('[data-test="proposal-withdraw"]').exists()).toBe(true);
    expect(api.conflicts).not.toHaveBeenCalled();
    w.unmount();
    w = await mountAs("autre", "user");
    expect(w.find('[data-test="moderation"]').exists()).toBe(false);
  });

  // Audit C-035 : le retour menait toujours à « Mes propositions », page 1.
  it("revient à la file et à la page d'où l'on vient", async () => {
    const w = await mountAs("dominique", "contributor");
    const back = () => w.get('[data-test="proposals-back"]').attributes("href");
    expect(back()).toBe("/proposals");
    await w.vm.$router.push("/proposals/p1?scope=review&page=2");
    await flushPromises();
    expect(back()).toBe("/proposals?scope=review&page=2");
  });

  // Audit U-027 : une panne s'affichait « n'existe pas ou n'est pas visible ».
  it("une panne n'est pas « introuvable » : elle se dit, et « Réessayer » recharge", async () => {
    api.get.mockRejectedValueOnce(new Error("réseau"));
    const w = await mountAs("camille", "user");
    await expectLoadErrorThenRetry(
      w.element.parentElement ?? w.element,
      "Cette proposition n'existe pas",
    );
    expect(w.text()).toContain("Corriger le tome");
  });

  it("une proposition inconnue ou invisible reste « introuvable »", async () => {
    api.get.mockRejectedValue({ code: "not_found", message: "not found" });
    const w = await mountAs("camille", "user");
    expect(w.text()).toContain("Cette proposition n'existe pas");
    expect(w.find('[data-test="load-retry"]').exists()).toBe(false);
  });
});

// Audit U-051 : « Refuser », définitif, partait sans confirmation à 8 px de « Demander des modifications » ; le
// commentaire obligatoire n'était réclamé que par un toast.
describe("ProposalDetailView — refus", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    api.get.mockResolvedValue(proposal);
    api.comments.mockResolvedValue({ data: [], total: 0 });
    api.conflicts.mockResolvedValue([]);
    api.reject.mockResolvedValue({ ...proposal, status: "rejected" });
    document.body.innerHTML = "";
  });

  async function mountModerator() {
    useAuthStore().user = {
      id: "u",
      username: "relecteur",
      email: "",
      role: "contributor",
      created_at: "",
      updated_at: "",
    };
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
    });
    const w = mount(ProposalDetailView, {
      props: { id: "p1" },
      global: { plugins: [ElementPlus, router] },
      attachTo: document.body,
    });
    await flushPromises();
    return w;
  }

  it("réclame le commentaire sous le champ, avec le focus, sans toast", async () => {
    const w = await mountModerator();
    const area = w.get<HTMLTextAreaElement>(
      '[data-test="moderation"] textarea',
    );
    expect(
      document.getElementById(area.attributes("aria-describedby") ?? "")
        ?.textContent,
    ).toContain("nécessaire pour demander des modifications ou refuser");
    await w.get('[data-test="proposal-reject"]').trigger("click");
    await flushPromises();
    expect(api.reject).not.toHaveBeenCalled();
    expect(confirmMessage()).toBeNull();
    expect(area.attributes("aria-invalid")).toBe("true");
    expect(w.get('[role="alert"]').text()).toBe(
      "Un commentaire est nécessaire.",
    );
    expect(document.activeElement).toBe(area.element);
    expect(document.querySelector(".el-message--error")).toBeNull();
    await area.setValue("Doublon du tome 3");
    expect(area.attributes("aria-invalid")).toBeUndefined();
    await expectAccessible(w, "ProposalDetailView");
    w.unmount();
  });

  it("ne refuse qu'après confirmation", async () => {
    const w = await mountModerator();
    await w.get('[data-test="moderation"] textarea').setValue("Doublon");
    await w.get('[data-test="proposal-reject"]').trigger("click");
    expect(await answerConfirm(false)).toMatch(/^Refuser cette proposition \?/);
    expect(api.reject).not.toHaveBeenCalled();

    await w.get('[data-test="proposal-reject"]').trigger("click");
    await answerConfirm(true);
    await vi.waitFor(() =>
      expect(api.reject).toHaveBeenCalledWith("p1", "Doublon"),
    );
    expect(w.get('[data-test="proposal-reject"]').classes()).toContain(
      "sm:ml-auto!",
    );
    w.unmount();
  });
});
