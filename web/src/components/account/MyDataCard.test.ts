import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import ElementPlus from "element-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { useAuthStore } from "@/stores/auth";
import { answerConfirm } from "../../../tests/messageBox";
import { expectAccessible } from "../../../tests/a11y";
import MyDataCard from "./MyDataCard.vue";

const me = vi.hoisted(() => ({
  exportAccount: vi.fn(),
  changeEmail: vi.fn(),
  deleteAccount: vi.fn(),
}));
vi.mock("@/api/client", () => ({
  meApi: me,
  authApi: {},
  extractApiError: (e: { message?: string }) => ({ message: e.message ?? "" }),
}));

enableAutoUnmount(afterEach);

async function mountCard(props: { leaving?: boolean } = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/profile", component: { template: "<div />" } },
      { path: "/login", name: "login", component: { template: "<div />" } },
    ],
  });
  await router.push("/profile");
  const wrapper = mount(MyDataCard, {
    props,
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return { wrapper, router };
}

describe("MyDataCard", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(me).forEach((m) => m.mockReset());
    useAuthStore().user = {
      id: "u1",
      username: "camille",
      email: "camille@example.org",
      role: "user",
      created_at: "",
      updated_at: "",
    };
  });

  it("télécharge les données du compte", async () => {
    me.exportAccount.mockResolvedValue(undefined);
    const { wrapper } = await mountCard();
    await expectAccessible(wrapper, "MyDataCard");
    await wrapper.get('[data-test="export-account"]').trigger("click");
    await flushPromises();
    expect(me.exportAccount).toHaveBeenCalledTimes(1);
  });

  // Audit S-026 : la carte de qui refuse une nouvelle version des conditions ; partir, oui, rien écrire d'autre.
  it("pour partir : télécharger et supprimer, sans changer d'adresse", async () => {
    const { wrapper } = await mountCard({ leaving: true });
    expect(wrapper.text()).toContain("Vous refusez les nouvelles conditions");
    expect(wrapper.find('[data-test="email-form"]').exists()).toBe(false);
    expect(wrapper.find('[data-test="export-account"]').exists()).toBe(true);
    expect(wrapper.find('[data-test="delete-account"]').exists()).toBe(true);
  });

  it("change l'adresse e-mail, le mot de passe demandé", async () => {
    me.changeEmail.mockResolvedValue({ email: "nouvelle@example.org" });
    const { wrapper } = await mountCard();
    expect(wrapper.text()).toContain("Adresse actuelle : camille@example.org");
    const form = wrapper.get('[data-test="email-form"]');
    const submit = () => form.get('button[type="submit"]');
    await form.get('input[type="email"]').setValue(" nouvelle@example.org ");
    expect(submit().attributes("disabled")).toBeDefined();
    await form.get('input[type="password"]').setValue("secret");
    await form.trigger("submit");
    await flushPromises();
    expect(me.changeEmail).toHaveBeenCalledWith({
      email: "nouvelle@example.org",
      current_password: "secret",
    });
    expect(useAuthStore().user!.email).toBe("nouvelle@example.org");
    expect(wrapper.text()).toContain("Adresse actuelle : nouvelle@example.org");
  });

  it("dit pourquoi l'adresse n'a pas changé", async () => {
    me.changeEmail.mockRejectedValue(new Error("Mot de passe incorrect."));
    const { wrapper } = await mountCard();
    const form = wrapper.get('[data-test="email-form"]');
    await form.get('input[type="email"]').setValue("nouvelle@example.org");
    await form.get('input[type="password"]').setValue("faux");
    await form.trigger("submit");
    await flushPromises();
    expect(document.body.textContent).toContain("Mot de passe incorrect.");
    expect(useAuthStore().user!.email).toBe("camille@example.org");
  });

  it("supprime le compte après confirmation, avec le choix pour les contributions", async () => {
    me.deleteAccount.mockResolvedValue(undefined);
    const { wrapper, router } = await mountCard();
    await wrapper.get('[data-test="delete-account"]').trigger("click");
    await flushPromises();
    const dialog = document.querySelector(".el-dialog")!;
    await expectAccessible(document.body, "MyDataCard, suppression");
    const confirmButton = () =>
      dialog.querySelector<HTMLButtonElement>('[data-test="confirm-delete"]')!;
    expect(confirmButton().disabled).toBe(true);

    const password = dialog.querySelector<HTMLInputElement>(
      'input[type="password"]',
    )!;
    password.value = "secret";
    password.dispatchEvent(new Event("input"));
    dialog
      .querySelector<HTMLInputElement>(
        '[data-test="erase-contributions"] input',
      )!
      .click();
    await flushPromises();

    confirmButton().click();
    expect(await answerConfirm(false)).toContain(
      "Supprimer définitivement votre compte ?",
    );
    expect(me.deleteAccount).not.toHaveBeenCalled();

    confirmButton().click();
    await answerConfirm(true);
    await vi.waitFor(() =>
      expect(me.deleteAccount).toHaveBeenCalledWith({
        password: "secret",
        erase_contributions: true,
      }),
    );
    await flushPromises();
    expect(useAuthStore().user).toBeNull();
    expect(router.currentRoute.value.name).toBe("login");
  });
});
