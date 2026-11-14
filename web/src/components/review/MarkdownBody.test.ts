import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import MarkdownBody from "./MarkdownBody.vue";

describe("MarkdownBody", () => {
  it("rend le Markdown restreint d'un membre, liens marqués comme contenu d'utilisateur", () => {
    const w = mount(MarkdownBody, {
      props: { source: "**gras** et [un lien](https://example.org)" },
      attrs: { class: "text-sm", "data-test": "comment-body" },
    });
    // Les attributs du parent arrivent sur le bloc rendu.
    expect(w.classes()).toEqual(
      expect.arrayContaining(["review-body", "text-sm"]),
    );
    expect(w.attributes("data-test")).toBe("comment-body");
    expect(w.find("strong").text()).toBe("gras");
    const link = w.find("a");
    expect(link.attributes("href")).toBe("https://example.org");
    expect(link.attributes("rel")).toBe("nofollow ugc noopener");
    expect(link.attributes("target")).toBe("_blank");
  });

  it("suit le texte quand il change", async () => {
    const w = mount(MarkdownBody, { props: { source: "avant" } });
    expect(w.text()).toBe("avant");
    await w.setProps({ source: "*après*" });
    expect(w.find("em").text()).toBe("après");
  });

  // Audit S-014 : seul `v-html` du projet, alimenté par du texte de membre.
  it("ne laisse passer ni balise ni attribut exécutable", () => {
    const w = mount(MarkdownBody, {
      props: {
        source: [
          "<script>alert(1)</script>",
          "<img src=x onerror=alert(1)>",
          '<b onclick="alert(1)">gras</b>',
          "[piège](javascript:alert(1))",
        ].join("\n\n"),
      },
    });
    expect(w.find("script, img, b, iframe, style").exists()).toBe(false);
    for (const el of w.element.querySelectorAll("*")) {
      expect(
        [...el.attributes].map((a) => a.name).filter((n) => n.startsWith("on")),
      ).toEqual([]);
    }
    expect(w.find("a").exists()).toBe(false);
    // Le HTML brut est montré tel quel, comme du texte.
    expect(w.text()).toContain("<script>alert(1)</script>");
  });
});
