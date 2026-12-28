import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { useLang } from "@/composables/useLang";
import RegisterView from "./RegisterView.vue";

const api = vi.hoisted(() => ({
  checkInvitation: vi.fn(),
  register: vi.fn(),
  me: vi.fn(),
}));
const legal = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/api/client", () => ({
  authApi: api,
  legalApi: legal,
  meApi: {},
  extractApiError: (e: { message?: string }) => ({ message: e.message ?? "" }),
}));

async function mountAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: { template: "<div>accueil</div>" } },
      { path: "/register", component: RegisterView },
    ],
  });
  await router.push(path);
  const wrapper = mount(RegisterView, {
    global: { plugins: [ElementPlus, router] },
  });
  await flushPromises();
  return { wrapper, router };
}

describe("RegisterView", () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    // Instance sans conditions publiées, sauf mention contraire.
    legal.get.mockReset().mockRejectedValue({
      isAxiosError: true,
      response: { status: 404 },
    });
    localStorage.clear();
    await useLang().setLang("fr");
    await nextTick();
  });

  it("refuse une invitation qui n'est plus valable", async () => {
    api.checkInvitation.mockResolvedValue({ valid: false });
    const { wrapper } = await mountAt("/register?token=vieux");
    expect(api.checkInvitation).toHaveBeenCalledWith("vieux");
    expect(wrapper.find('[data-test="invalid-invitation"]').exists()).toBe(
      true,
    );
    expect(wrapper.find("form").exists()).toBe(false);
  });

  // Audit U-027 : une coupure réseau s'affichait « invitation invalide ».
  it("une vérification impossible n'est pas une invitation invalide ; « Réessayer » la relance", async () => {
    api.checkInvitation
      .mockRejectedValueOnce(new Error("réseau coupé"))
      .mockResolvedValue({ valid: true });
    const { wrapper: w } = await mountAt("/register?token=tok");
    expect(w.find('[data-test="invalid-invitation"]').exists()).toBe(false);
    expect(w.get('[data-test="load-error"]').text()).toContain("réseau coupé");
    await w.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(api.checkInvitation).toHaveBeenCalledTimes(2);
    expect(w.find('[data-test="register-form"]').exists()).toBe(true);
  });

  it("sans jeton, n'interroge pas le serveur", async () => {
    const { wrapper } = await mountAt("/register");
    expect(api.checkInvitation).not.toHaveBeenCalled();
    expect(wrapper.find('[data-test="invalid-invitation"]').exists()).toBe(
      true,
    );
  });

  it("crée le compte une fois le mot de passe confirmé, puis connecte", async () => {
    api.checkInvitation.mockResolvedValue({ valid: true });
    api.register.mockResolvedValue({
      token: "access",
      expires_in: 900,
      user: {
        id: "u1",
        username: "camille",
        email: "c@example.org",
        role: "user",
      },
    });
    api.me.mockResolvedValue({
      id: "u1",
      username: "camille",
      email: "c@example.org",
      role: "user",
    });
    const { wrapper, router } = await mountAt("/register?token=tok");
    const submit = () => wrapper.find('button[type="submit"]');

    await wrapper.find("#reg-username").setValue(" camille ");
    await wrapper.find("#reg-email").setValue("c@example.org");
    const [first, second] = wrapper.findAll('input[type="password"]');
    await first!.setValue("longenough");
    await second!.setValue("different!");
    expect(wrapper.text()).toContain("Les deux saisies diffèrent.");
    expect(submit().attributes("disabled")).toBeDefined();

    await second!.setValue("longenough");
    expect(submit().attributes("disabled")).toBeUndefined();
    await wrapper.find("form").trigger("submit");
    await flushPromises();
    expect(api.register).toHaveBeenCalledWith({
      token: "tok",
      username: "camille",
      email: "c@example.org",
      password: "longenough",
      offline_copy: false,
    });
    // Phase 8, lot 5b : la session ouverte, son refresh token dans le cookie que la réponse a posé.
    expect(localStorage.getItem("colec-session")).toBe("u1");
    expect(router.currentRoute.value.path).toBe("/");
  });
});

// Phase 8 : les conditions d'utilisation publiées s'acceptent pour créer son compte.
describe("RegisterView, conditions d'utilisation", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(api).forEach((m) => m.mockReset());
    localStorage.clear();
  });

  it("demande d'accepter la version publiée et l'envoie avec le compte", async () => {
    api.checkInvitation.mockResolvedValue({ valid: true });
    legal.get.mockReset().mockResolvedValue({
      kind: "terms",
      version: 3,
      body: { fr: "## Règles" },
      requires_acceptance: true,
      published_at: "2026-11-20T10:00:00Z",
    });
    api.register.mockResolvedValue({
      token: "access",
      expires_in: 900,
      user: { id: "u1", username: "camille", email: "c@x.org", role: "user" },
    });
    api.me.mockResolvedValue({
      id: "u1",
      username: "camille",
      email: "c@x.org",
      role: "user",
    });
    const { wrapper } = await mountAt("/register?token=tok");
    const box = wrapper.get('[data-test="accept-terms"]');
    expect(box.text()).toContain("J'ai l'âge requis et j'accepte les");
    expect(box.get("a").attributes("href")).toBe("/legal/terms");
    expect(box.get("a").attributes("target")).toBe("_blank");

    await wrapper.find("#reg-username").setValue("camille");
    await wrapper.find("#reg-email").setValue("c@x.org");
    for (const input of wrapper.findAll('input[type="password"]'))
      await input.setValue("longenough");
    const submit = () => wrapper.get('button[type="submit"]');
    expect(submit().attributes("disabled")).toBeDefined();

    await box.get('input[type="checkbox"]').setValue(true);
    expect(submit().attributes("disabled")).toBeUndefined();
    // Audit C-029 : la copie hors ligne se demande à l'inscription ; la case n'est pas cochée d'avance.
    const offline = wrapper.get<HTMLInputElement>(
      '[data-test="offline-copy"] input[type="checkbox"]',
    );
    expect(offline.element.checked).toBe(false);
    await offline.setValue(true);
    await wrapper.find("form").trigger("submit");
    await flushPromises();
    expect(api.register).toHaveBeenCalledWith(
      expect.objectContaining({ terms_version: 3, offline_copy: true }),
    );
  });

  it("une lecture des conditions impossible s'affiche comme une erreur de chargement", async () => {
    api.checkInvitation.mockResolvedValue({ valid: true });
    legal.get.mockReset().mockRejectedValue(new Error("réseau coupé"));
    const { wrapper } = await mountAt("/register?token=tok");
    expect(wrapper.get('[data-test="load-error"]').text()).toContain(
      "réseau coupé",
    );
  });
});
