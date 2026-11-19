import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import ResetPasswordView from "./ResetPasswordView.vue";

const api = vi.hoisted(() => ({ resetPassword: vi.fn() }));
vi.mock("@/api/client", () => ({
  authApi: api,
  extractApiError: (e: { message?: string }) => ({ message: e.message ?? "" }),
}));

async function mountAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/login", component: { template: "<div>connexion</div>" } },
      { path: "/reset-password", component: ResetPasswordView },
    ],
  });
  await router.push(path);
  const w = mount(ResetPasswordView, {
    global: { plugins: [ElementPlus, router] },
  });
  await flushPromises();
  return { w, router };
}

type Wrapper = Awaited<ReturnType<typeof mountAt>>["w"];

async function typePassword(w: Wrapper, first: string, second = first) {
  const [a, b] = w.findAll('input[type="password"]');
  await a!.setValue(first);
  await b!.setValue(second);
}
const submit = (w: Wrapper) => w.find('button[type="submit"]');

describe("ResetPasswordView", () => {
  beforeEach(() => {
    api.resetPassword.mockReset();
  });

  it("enregistre le mot de passe confirmé avec le jeton du lien, puis propose la connexion", async () => {
    api.resetPassword.mockResolvedValue(undefined);
    const { w, router } = await mountAt("/reset-password?token=tok-123");
    expect(submit(w).attributes("disabled")).toBeDefined();

    await typePassword(w, "longenough");
    expect(submit(w).attributes("disabled")).toBeUndefined();
    await w.find("form").trigger("submit");
    await flushPromises();

    expect(api.resetPassword).toHaveBeenCalledWith("tok-123", "longenough");
    expect(w.find("form").exists()).toBe(false);
    const done = w.find('[data-test="reset-done"]');
    // Audit U-050 : un lien stylé en bouton, plus un bouton dans un lien (deux arrêts de tabulation).
    expect(done.find("a").classes()).toContain("el-button");
    expect(done.find("a button").exists()).toBe(false);
    expect(done.text()).toContain(
      "Mot de passe changé : vous pouvez vous connecter.",
    );
    await done.find("a").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/login");
  });

  it("n'envoie rien tant que les deux saisies diffèrent", async () => {
    const { w } = await mountAt("/reset-password?token=tok-123");
    await typePassword(w, "longenough", "different!");
    expect(w.text()).toContain("Les deux saisies diffèrent.");
    expect(submit(w).attributes("disabled")).toBeDefined();
    expect(api.resetPassword).not.toHaveBeenCalled();
  });

  // Audit U-050 : sans jeton, le bouton restait grisé sans un mot d'explication.
  it("sans jeton dans le lien, dit qu'il est incomplet, sans formulaire", async () => {
    const { w } = await mountAt("/reset-password");
    expect(w.find("form").exists()).toBe(false);
    expect(w.get('[data-test="reset-incomplete"]').text()).toContain(
      "Ce lien est incomplet : il lui manque son jeton.",
    );
    expect(api.resetPassword).not.toHaveBeenCalled();
  });

  it("affiche le refus du serveur et laisse le formulaire pour réessayer", async () => {
    api.resetPassword.mockRejectedValue(new Error("Lien expiré"));
    const { w } = await mountAt("/reset-password?token=vieux");
    await typePassword(w, "longenough");
    await w.find("form").trigger("submit");
    await flushPromises();

    expect(w.find(".el-alert--error").text()).toContain("Lien expiré");
    expect(w.find('[data-test="reset-done"]').exists()).toBe(false);
    expect(w.find("form").exists()).toBe(true);
    expect(submit(w).attributes("disabled")).toBeUndefined();
  });
});
