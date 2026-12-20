import { enableAutoUnmount, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { i18n } from "@/i18n";
import { LANGS } from "@/i18n/langs";
import { STORAGE } from "@/lib/storage";
import { expectAccessible } from "../../../tests/a11y";
import StorageList from "./StorageList.vue";

enableAutoUnmount(afterEach);

describe("StorageList", () => {
  it("liste chaque entrée du registre, avec sa finalité, son stockage, sa durée et son exemption", async () => {
    const wrapper = mount(StorageList, { attachTo: document.body });
    const items = wrapper.findAll("li");
    expect(items).toHaveLength(Object.keys(STORAGE).length);
    const theme = items.find((li) => li.text().includes("colec-theme"))!;
    expect(theme.text()).toContain("Thème clair ou sombre");
    expect(theme.text()).toContain("Stockage local");
    expect(theme.text()).toContain(
      "jusqu'à ce que vous effaciez les données du site",
    );
    expect(theme.text()).toContain("garde un choix que vous avez fait");
    await expectAccessible(wrapper, "StorageList");
  });

  it("a une finalité dans chaque langue pour chaque entrée du registre", () => {
    for (const lang of LANGS)
      for (const id of Object.keys(STORAGE))
        expect(
          i18n.global.te(`legal.storage.purposes.${id}`, lang),
          `${lang} : ${id}`,
        ).toBe(true);
  });
});
