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

  // Audit Q-042 : une liste de 20 lignes téléchargeait 20 images d'origine.
  it("montre la vignette d'une image envoyée, l'original en grand, une image externe telle quelle", () => {
    const src = (url: string, width?: number) =>
      mount(ItemCover, {
        props: {
          item: {
            id: "i",
            attributes: { images: { cover: [url] } },
            item_type: {
              attributes_schema: {
                properties: {
                  images: {
                    type: "object",
                    "x-widget": "image-gallery",
                    "x-image-categories": { cover: { ratio: "2/3" } },
                  },
                },
              },
            },
          } as unknown as Item,
          label: "Dune",
          width,
        },
      })
        .get("img")
        .attributes("src");
    expect(src("/api/v1/uploads/a.jpg")).toBe("/api/v1/uploads/a.jpg?w=240");
    expect(src("/api/v1/uploads/a.jpg", 200)).toBe("/api/v1/uploads/a.jpg");
    expect(src("https://exemple.org/a.jpg")).toBe("https://exemple.org/a.jpg");
  });
});
