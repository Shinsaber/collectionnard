import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import type { Item } from "@/api/types";
import ItemCover from "./ItemCover.vue";

const initials = (label: string) =>
  mount(ItemCover, {
    props: { item: { id: "i", attributes: {} } as unknown as Item, label },
  }).text();

describe("ItemCover", () => {
  it("sans image, montre les initiales du titre, sans numéro, langue ni variante", () => {
    expect(initials("3. Lost fragment")).toBe("LF");
    expect(initials("Dune")).toBe("D");
    // Version 1.0, lot 8c : « L'étranger · Français » donnait « LF ».
    expect(initials("L'étranger · Français")).toBe("L");
    expect(initials("1. Romance Dawn · Collector (Boichi)")).toBe("RD");
  });
});
