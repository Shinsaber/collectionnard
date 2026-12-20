import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectAccessible } from "../../../tests/a11y";
import ThirdPartyLicenses from "./ThirdPartyLicenses.vue";

const api = vi.hoisted(() => ({ thirdParty: vi.fn() }));
vi.mock("@/api/client", () => ({
  legalApi: api,
  extractApiError: (e: { message?: string }) => ({ message: e.message ?? "" }),
}));

enableAutoUnmount(afterEach);

const mountList = async () => {
  const wrapper = mount(ThirdPartyLicenses, { attachTo: document.body });
  await flushPromises();
  return wrapper;
};

describe("ThirdPartyLicenses", () => {
  beforeEach(() => api.thirdParty.mockReset());

  it("liste les logiciels et les polices avec leur licence, et mène aux textes complets", async () => {
    api.thirdParty.mockResolvedValue([
      {
        name: "vue",
        version: "3.5.0",
        license: "MIT",
        homepage: "https://vuejs.org",
      },
      {
        name: "@fontsource/ibm-plex-mono",
        version: "5.3.0",
        license: "OFL-1.1",
      },
    ]);
    const wrapper = await mountList();
    const items = wrapper.findAll('[data-test="third-party-list"] li');
    expect(items.map((li) => li.text())).toEqual([
      "vue3.5.0 · MIT",
      "@fontsource/ibm-plex-mono5.3.0 · OFL-1.1",
    ]);
    expect(items[0]!.get("a").attributes("href")).toBe("https://vuejs.org");
    expect(items[1]!.find("a").exists()).toBe(false);
    expect(
      wrapper.get('[data-test="third-party-texts"]').attributes("href"),
    ).toBe("/third-party-licenses.txt");
    await expectAccessible(wrapper, "ThirdPartyLicenses");
  });

  it("dit que la liste manque hors construction, et réessaie une autre erreur", async () => {
    api.thirdParty.mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 404 },
    });
    const missing = await mountList();
    expect(missing.find('[data-test="third-party-missing"]').exists()).toBe(
      true,
    );

    api.thirdParty
      .mockRejectedValueOnce(new Error("réseau coupé"))
      .mockResolvedValue([]);
    const failing = await mountList();
    expect(failing.get('[data-test="load-error"]').text()).toContain(
      "réseau coupé",
    );
    await failing.get('[data-test="load-retry"]').trigger("click");
    await flushPromises();
    expect(failing.find('[data-test="third-party-list"]').exists()).toBe(true);
  });
});
