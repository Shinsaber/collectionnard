import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus, { ElMessage } from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectAccessible } from "../../../tests/a11y";
import { answerConfirm } from "../../../tests/messageBox";
import ReservedNameCard from "./ReservedNameCard.vue";

const api = vi.hoisted(() => ({ release: vi.fn() }));
vi.mock("@/api/client", () => ({
  userApi: { releaseUsername: api.release },
  extractApiError: (e: unknown) => ({
    code: (e as { code?: string }).code,
    message: e instanceof Error ? e.message : "",
  }),
}));

/** Texte des notifications d'Element Plus de cette sorte, montées dans `body`. */
const messages = (type: "success" | "error") =>
  [...document.querySelectorAll(`.el-message--${type}`)].map((m) =>
    (m.textContent ?? "").trim(),
  );

// Audit S-023 : le nom d'un compte supprimé reste réservé un an ; l'admin le libère pour son ancien titulaire.
describe("ReservedNameCard", () => {
  enableAutoUnmount(afterEach);
  beforeEach(() => {
    api.release.mockReset();
  });
  afterEach(() => ElMessage.closeAll());

  async function mountCard() {
    const w = mount(ReservedNameCard, {
      global: { plugins: [ElementPlus] },
      attachTo: document.body,
    });
    await flushPromises();
    return w;
  }
  type W = Awaited<ReturnType<typeof mountCard>>;
  async function submit(w: W, name: string) {
    await w.get("input").setValue(name);
    await w.get('[data-test="reserved-form"]').trigger("submit");
  }

  it("dit à quoi sert la réservation, bouton inactif tant qu'aucun nom n'est tapé", async () => {
    const w = await mountCard();
    expect(w.get("h2").text()).toBe("Noms réservés");
    expect(w.text()).toContain("réservé un an");
    expect(w.get('[data-test="release"]').attributes("disabled")).toBeDefined();
    await expectAccessible(w, "ReservedNameCard");
  });

  it("libère le nom tapé après confirmation, le dit, puis vide le champ", async () => {
    api.release.mockResolvedValue(undefined);
    const w = await mountCard();
    await submit(w, "  Alice ");
    expect(await answerConfirm(true)).toContain("« Alice »");
    await vi.waitFor(() => expect(api.release).toHaveBeenCalledWith("Alice"));
    await flushPromises();
    expect(messages("success")).toContain("Le nom « Alice » est libéré.");
    expect((w.get("input").element as HTMLInputElement).value).toBe("");
  });

  it("ne fait rien si l'admin annule", async () => {
    const w = await mountCard();
    await submit(w, "alice");
    await answerConfirm(false);
    await flushPromises();
    expect(api.release).not.toHaveBeenCalled();
  });

  it("dit sous le champ qu'un nom n'est pas réservé, message relié au champ", async () => {
    api.release.mockRejectedValue(
      Object.assign(new Error("not found"), { code: "not_found" }),
    );
    const w = await mountCard();
    await submit(w, "bob");
    await answerConfirm(true);
    await vi.waitFor(() =>
      expect(w.find('[role="alert"]').exists()).toBe(true),
    );
    const alert = w.get('[role="alert"]');
    expect(alert.text()).toBe("Aucun nom « bob » n'est réservé.");
    const input = w.get("input");
    expect(input.attributes("aria-invalid")).toBe("true");
    expect(input.attributes("aria-describedby")).toBe(alert.attributes("id"));
    expect(messages("error")).toEqual([]);
    await expectAccessible(w, "ReservedNameCard");
    // Corriger le nom efface le message.
    await input.setValue("bobby");
    expect(w.find('[role="alert"]').exists()).toBe(false);
  });

  it("signale toute autre erreur par une notification, le nom gardé", async () => {
    api.release.mockRejectedValue(new Error("database down"));
    const w = await mountCard();
    await submit(w, "alice");
    await answerConfirm(true);
    await vi.waitFor(() =>
      expect(messages("error").join()).toContain("database down"),
    );
    expect(w.find('[role="alert"]').exists()).toBe(false);
    expect((w.get("input").element as HTMLInputElement).value).toBe("alice");
  });
});
