import { expectLoadErrorThenRetry } from "../../../tests/loadError";
import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Block } from "@/api/types";
import { answerConfirm } from "../../../tests/messageBox";
import BlocksCard from "./BlocksCard.vue";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  blockApi: api,
  extractApiError: () => ({ message: "" }),
}));

const block = (id: string, user?: Block["user"]): Block => ({
  id,
  user,
  created_at: "2026-11-02T12:00:00Z",
});
const page = (data: Block[], total = data.length, p = 1) => ({
  data,
  total,
  page: p,
  per_page: 20,
  total_pages: Math.ceil(total / 20),
});

async function mountCard() {
  const w = mount(BlocksCard, {
    global: { plugins: [ElementPlus] },
    attachTo: document.body,
  });
  await flushPromises();
  return w;
}
const body = () => document.body;

enableAutoUnmount(afterEach);

describe("BlocksCard", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    Object.values(api).forEach((m) => m.mockReset());
    api.list.mockResolvedValue(
      page([
        block("b1", { username: "cam", display_name: "Camille" }),
        block("b2", { username: "dom" }),
        block("b3"),
      ]),
    );
  });

  it("liste les membres bloqués ; un membre jamais nommé reste « Un membre »", async () => {
    const w = await mountCard();
    expect(api.list).toHaveBeenCalledWith({ page: 1, per_page: 20 });
    const rows = w.findAll('[data-test="block"]');
    expect(rows).toHaveLength(3);
    expect(rows[0]!.text()).toContain("Camille");
    expect(rows[0]!.text()).toContain("depuis le 02/11/2026");
    expect(rows[1]!.text()).toContain("dom");
    expect(rows[2]!.text()).toContain("Un membre");
    expect(rows[2]!.text()).not.toContain("undefined");
    expect(w.find(".el-pagination").exists()).toBe(false);
  });

  it("dit que personne n'est bloqué", async () => {
    api.list.mockResolvedValue(page([]));
    const w = await mountCard();
    expect(w.findAll('[data-test="block"]')).toHaveLength(0);
    expect(w.text()).toContain("Vous n'avez bloqué personne.");
  });

  it("bloque un membre par son nom, puis recharge la liste", async () => {
    api.create.mockResolvedValue({ id: "b4" });
    const w = await mountCard();
    const add = w.find('[data-test="block-add"]');
    expect(add.attributes("disabled")).toBeDefined();
    const input = w.find("form input");
    // Audit U-059 : le texte indicatif, sous 4,5:1, tenait lieu de libellé ; le libellé se voit.
    const label = w.get(`label[for="${input.attributes("id")}"]`);
    expect(label.classes()).not.toContain("sr-only");
    expect(label.text()).toBe("Bloquer un membre par son nom d'utilisateur");
    await input.setValue("  lou ");
    expect(add.attributes("disabled")).toBeUndefined();
    await w.find("form").trigger("submit");
    expect(await answerConfirm(true)).toMatch(/^Bloquer « lou » \?/);
    await vi.waitFor(() =>
      expect(api.create).toHaveBeenCalledWith({ username: "lou" }),
    );
    await flushPromises();
    expect((input.element as HTMLInputElement).value).toBe("");
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(body().querySelector(".el-message--success")?.textContent).toContain(
      "Membre bloqué",
    );
  });

  it("garde la saisie et signale l'échec quand le blocage est refusé", async () => {
    api.create.mockRejectedValue(new Error("inconnu"));
    const w = await mountCard();
    const input = w.find("form input");
    await input.setValue("personne");
    await w.find("form").trigger("submit");
    await answerConfirm(true);
    await vi.waitFor(() =>
      expect(body().querySelector(".el-message--error")).not.toBeNull(),
    );
    expect((input.element as HTMLInputElement).value).toBe("personne");
    expect(api.list).toHaveBeenCalledTimes(1);
  });

  // Audit U-023 : le blocage par nom partait à la touche Entrée, sans la confirmation de `BlockButton`.
  it("ne bloque rien quand la confirmation est refusée", async () => {
    const w = await mountCard();
    const input = w.find("form input");
    await input.setValue("lou");
    await w.find("form").trigger("submit");
    await answerConfirm(false);
    expect(api.create).not.toHaveBeenCalled();
    expect((input.element as HTMLInputElement).value).toBe("lou");
  });

  it("débloque un membre, puis recharge la liste", async () => {
    api.remove.mockResolvedValue(undefined);
    const w = await mountCard();
    await w.findAll('[data-test="block"]')[2]!.find("button").trigger("click");
    await flushPromises();
    expect(api.remove).toHaveBeenCalledWith("b3");
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it("pagine la liste au-delà de vingt membres", async () => {
    api.list.mockImplementation(({ page: p }: { page: number }) =>
      Promise.resolve(
        p === 2
          ? page([block("b21", { username: "zoe" })], 21, 2)
          : page(
              Array.from({ length: 20 }, (_, i) =>
                block(`b${i}`, { username: `u${i}` }),
              ),
              21,
            ),
      ),
    );
    const w = await mountCard();
    expect(w.findAll('[data-test="block"]')).toHaveLength(20);
    const second = w
      .findAll(".el-pagination li.number")
      .find((li) => li.text() === "2")!;
    await second.trigger("click");
    await flushPromises();
    expect(api.list).toHaveBeenLastCalledWith({ page: 2, per_page: 20 });
    expect(w.findAll('[data-test="block"]')).toHaveLength(1);
    expect(w.text()).toContain("zoe");
  });

  // Audit U-027 : un échec passait pour un état vide, sous un message éphémère.
  it("une liste qui ne se charge pas le dit ; « Réessayer » recharge", async () => {
    api.list.mockRejectedValueOnce(new Error("réseau"));
    const w = await mountCard();
    await expectLoadErrorThenRetry(w.element, "Vous n'avez bloqué personne.");
    expect(w.findAll('[data-test="block"]')).toHaveLength(3);
  });
});
