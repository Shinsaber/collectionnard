import { expectLoadErrorThenRetry } from "../../../tests/loadError";
import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProposalComment } from "@/api/types";

const api = vi.hoisted(() => ({ comments: vi.fn(), comment: vi.fn() }));
vi.mock("@/api/client", () => ({
  proposalApi: api,
  extractApiError: () => ({ message: "" }),
}));

import { testRouter } from "../../../tests/router";
import ProposalDiscussion from "./ProposalDiscussion.vue";

function comment(over: Partial<ProposalComment> = {}): ProposalComment {
  return {
    id: "pc1",
    author: { username: "camille", display_name: "Camille" },
    body: "Le tome 3 a deux couvertures.\nLaquelle garder ?",
    // Midi UTC : même jour quel que soit le fuseau de la machine de test.
    created_at: "2026-11-12T12:00:00Z",
    ...over,
  };
}

async function mountDiscussion(canWrite = true) {
  const w = mount(ProposalDiscussion, {
    props: { proposalId: "p1", canWrite },
    global: { plugins: [ElementPlus, testRouter()] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}

async function write(
  w: Awaited<ReturnType<typeof mountDiscussion>>,
  text: string,
) {
  await w.find("textarea").setValue(text);
}

describe("ProposalDiscussion", () => {
  beforeEach(() => {
    Object.values(api).forEach((m) => m.mockReset());
    api.comments.mockResolvedValue([
      comment(),
      comment({ id: "pc2", author: { username: "lou" }, body: "La première." }),
    ]);
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("charge le fil de la proposition, chaque message avec son auteur et sa date", async () => {
    const w = await mountDiscussion();
    expect(api.comments).toHaveBeenCalledWith("p1");
    const items = w.findAll("li");
    expect(items).toHaveLength(2);
    expect(items[0]!.find("strong").text()).toBe("Camille");
    expect(items[0]!.text()).toContain("12/11/2026");
    expect(items[0]!.find("p").text()).toBe(
      "Le tome 3 a deux couvertures.\nLaquelle garder ?",
    );
    // Sans nom affiché, le nom d'utilisateur.
    expect(items[1]!.find("strong").text()).toBe("lou");
    expect(w.text()).not.toContain("Aucun message.");
  });

  it("dit que le fil est vide, et ne propose pas d'écrire à qui ne le peut pas", async () => {
    api.comments.mockResolvedValue([]);
    const w = await mountDiscussion(false);
    expect(w.text()).toContain("Aucun message.");
    expect(w.find("form").exists()).toBe(false);
    expect(w.find('[data-test="comment-send"]').exists()).toBe(false);
  });

  it("publie un message rogné, l'ajoute au fil et prévient le parent", async () => {
    api.comment.mockResolvedValue(
      comment({
        id: "pc3",
        author: { username: "moi" },
        body: "Celle de 2024.",
      }),
    );
    const w = await mountDiscussion();
    const send = w.find('[data-test="comment-send"]');
    expect(send.attributes("disabled")).toBeDefined();
    await write(w, "   ");
    expect(send.attributes("disabled")).toBeDefined();
    await write(w, "  Celle de 2024.  ");
    expect(send.attributes("disabled")).toBeUndefined();
    await w.find("form").trigger("submit");
    await flushPromises();
    expect(api.comment).toHaveBeenCalledWith("p1", "Celle de 2024.");
    expect(w.findAll("li")).toHaveLength(3);
    expect(w.findAll("li")[2]!.text()).toContain("Celle de 2024.");
    expect((w.find("textarea").element as HTMLTextAreaElement).value).toBe("");
    expect(w.emitted("posted")).toHaveLength(1);
  });

  it("garde le message en cas de refus du serveur", async () => {
    api.comment.mockRejectedValue(new Error("409"));
    const w = await mountDiscussion();
    await write(w, "Celle de 2024.");
    await w.find("form").trigger("submit");
    await flushPromises();
    expect(document.body.querySelector(".el-message--error")).not.toBeNull();
    expect(w.findAll("li")).toHaveLength(2);
    expect((w.find("textarea").element as HTMLTextAreaElement).value).toBe(
      "Celle de 2024.",
    );
    expect(w.emitted("posted")).toBeUndefined();
  });

  // Audit U-027 : un échec passait pour un état vide, sous un message éphémère.
  it("un fil qui ne se charge pas : l'échec est dit, « Réessayer » recharge", async () => {
    api.comments.mockRejectedValueOnce(new Error("réseau"));
    const w = await mountDiscussion();
    await expectLoadErrorThenRetry(w.element, "Aucun message.");
    expect(w.findAll("li")).toHaveLength(2);
  });
});
