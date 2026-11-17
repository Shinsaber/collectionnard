import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { expectAccessible } from "../../../tests/a11y";
import { useAnnounce } from "@/composables/useAnnounce";
import AnnounceRegion from "./AnnounceRegion.vue";

describe("AnnounceRegion", () => {
  it("dit la dernière annonce, et la redit quand elle revient à l'identique", async () => {
    const w = mount(AnnounceRegion, { attachTo: document.body });
    const region = w.get('[data-test="announce"]');
    expect(region.attributes("role")).toBe("status");
    expect(region.text()).toBe("");

    const { announce } = useAnnounce();
    announce("12 items");
    await nextTick();
    await nextTick();
    expect(region.text()).toBe("12 items");
    // Vidée d'abord : la même phrase est annoncée de nouveau.
    announce("12 items");
    await nextTick();
    expect(region.text()).toBe("");
    await nextTick();
    expect(region.text()).toBe("12 items");
    await expectAccessible(w, "AnnounceRegion");
    w.unmount();
  });
});
