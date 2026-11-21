import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";
import { afterEach, describe, expect, it } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { expectAccessible } from "../../../tests/a11y";
import WelcomeView from "./WelcomeView.vue";

enableAutoUnmount(afterEach);

async function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:any(.*)*", component: { template: "<div />" } }],
  });
  await router.push("/welcome");
  const w = mount(WelcomeView, {
    global: { plugins: [ElementPlus, router] },
    attachTo: document.body,
  });
  await flushPromises();
  return { w, router };
}

// Phase 8, lot 6 : accueil des visiteurs — ce qu'est l'instance, qu'on la rejoint sur invitation (décision 3).
describe("WelcomeView", () => {
  it("présente l'instance, dit qu'on la rejoint sur invitation et mène à la connexion", async () => {
    const { w, router } = await mountView();
    expect(w.get("h1").text()).toBe("Le catalogue de vos collections");
    expect(w.findAll('[data-test="welcome-features"] h3')).toHaveLength(4);
    expect(w.get('[data-test="welcome-join"]').text()).toContain(
      "L'inscription se fait sur invitation",
    );
    expect(w.get('[data-test="welcome-privacy"] a').attributes("href")).toBe(
      "/legal/privacy",
    );
    await expectAccessible(w, "WelcomeView");
    await w.get('[data-test="welcome-login"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/login");
  });
});
