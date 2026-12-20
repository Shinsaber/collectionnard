import DOMPurify from "dompurify";
import { describe, expect, it, vi } from "vitest";
import { renderMarkdown } from "./markdown";

describe("renderMarkdown", () => {
  it("rend la mise en forme permise", () => {
    expect(renderMarkdown("**gras** et *italique*")).toContain(
      "<strong>gras</strong> et <em>italique</em>",
    );
    expect(renderMarkdown("- un\n- deux")).toContain("<li>un</li>");
    expect(renderMarkdown("> cité")).toContain("<blockquote>");
    expect(renderMarkdown("a\nb")).toContain("<br>");
  });

  it("marque les liens comme contenu d'utilisateur", () => {
    const html = renderMarkdown(
      "[site](https://example.org) https://a.example",
    );
    expect(html).toContain('href="https://example.org"');
    expect(html).toContain('rel="nofollow ugc noopener"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('href="https://a.example"');
  });

  it("n'exécute ni HTML brut ni lien dangereux", () => {
    for (const source of [
      "<script>alert(1)</script>",
      "<img src=x onerror=alert(1)>",
      '<a href="javascript:alert(1)">x</a>',
    ]) {
      const div = document.createElement("div");
      div.innerHTML = renderMarkdown(source);
      expect(div.querySelector("script, img, a")).toBeNull();
    }
    expect(renderMarkdown("[x](javascript:alert(1))")).not.toContain("href=");
    expect(renderMarkdown("[x](data:text/html,bad)")).not.toContain("href=");
  });

  // Audit S-014 : le seul `v-html` du projet (review/MarkdownBody.vue) repose sur ce rendu. Quelle que soit
  // l'entrée, il ne sort que les balises de la mise en forme, sans autre attribut que ceux d'un lien sûr.
  describe("entrées hostiles", () => {
    const TAGS = [
      "a",
      "blockquote",
      "br",
      "code",
      "em",
      "li",
      "ol",
      "p",
      "pre",
      "s",
      "strong",
      "ul",
    ];
    const hostile = [
      "<script>alert(1)</script>",
      "<SCRIPT SRC=//evil.example/x.js></SCRIPT>",
      "<img src=x onerror=alert(1)>",
      '<svg onload="alert(1)"><circle /></svg>',
      '<iframe src="https://evil.example"></iframe>',
      '<a href="javascript:alert(1)">x</a>',
      '<a href="https://ok.example" onclick="alert(1)">x</a>',
      '<p style="background:url(javascript:alert(1))">x</p>',
      "<style>*{display:none}</style>",
      '<form action="https://evil.example"><input name=q></form>',
      "<div><p>HTML brut</p></div>",
      "[x](javascript:alert(1))",
      "[x](JaVaScRiPt:alert(1))",
      "[x](&#106;avascript:alert(1))",
      "[x](java\tscript:alert(1))",
      "[x](vbscript:msgbox(1))",
      "[x](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)",
      "<javascript:alert(1)>",
      // Liens que markdown-it accepte et que seule la liste blanche de DOMPurify retire.
      "[x](ftp://evil.example/fichier)",
      "[x](tel:+33123456789)",
      "[x](//evil.example/sans-protocole)",
      "[x](/api/v1/auth/logout)",
      '[x](https://ok.example "onmouseover=alert(1)")',
      '[x](https://ok.example"onmouseover="alert(1))',
      "[<img src=x onerror=alert(1)>](https://ok.example)",
      "![x](https://evil.example/pixel.png)",
      "```\n<script>alert(1)</script>\n```",
      "`<img src=x onerror=alert(1)>`",
      "&lt;script&gt;alert(1)&lt;/script&gt;",
      "> <script>alert(1)</script>",
      "- <img src=x onerror=alert(1)>",
    ];

    it.each(hostile)("neutralise %s", (source) => {
      const div = document.createElement("div");
      div.innerHTML = renderMarkdown(source);
      const elements = [...div.querySelectorAll("*")];
      expect(
        elements
          .map((el) => el.tagName.toLowerCase())
          .filter((t) => !TAGS.includes(t)),
      ).toEqual([]);
      expect(
        elements.flatMap((el) =>
          [...el.attributes]
            .map((a) => a.name)
            .filter((n) => !["href", "rel", "target"].includes(n)),
        ),
      ).toEqual([]);
      const links = [...div.querySelectorAll("a[href]")];
      expect(
        links
          .map((a) => a.getAttribute("href")!)
          .filter((href) => !/^(https?|mailto):/i.test(href)),
      ).toEqual([]);
      expect(
        [...div.querySelectorAll("a")]
          .map((a) => a.getAttribute("rel"))
          .filter((rel) => rel !== "nofollow ugc noopener"),
      ).toEqual([]);
    });

    it("montre le HTML brut comme du texte", () => {
      expect(renderMarkdown('<b onclick="x">gras</b>')).toContain(
        '&lt;b onclick="x"&gt;gras&lt;/b&gt;',
      );
      const div = document.createElement("div");
      div.innerHTML = renderMarkdown("<script>alert(1)</script>");
      expect(div.textContent).toContain("<script>alert(1)</script>");
    });
  });

  it("refuse les images et les titres", () => {
    expect(renderMarkdown("![a](https://example.org/a.png)")).not.toContain(
      "<img",
    );
    expect(renderMarkdown("# titre")).not.toContain("<h1");
  });

  // DOMPurify 3.5 : sans document à assainir, `RETURN_DOM_FRAGMENT` donne `null` ; rien n'est rendu.
  it("ne rend rien quand DOMPurify ne rend pas de fragment", () => {
    const spy = vi
      .spyOn(DOMPurify, "sanitize")
      .mockReturnValueOnce(null as never);
    try {
      expect(renderMarkdown("**gras**")).toBe("");
      expect(renderMarkdown("**gras**", { document: true })).toContain(
        "<strong>gras</strong>",
      );
    } finally {
      spy.mockRestore();
    }
  });
});

// Phase 8 : textes légaux écrits par un admin.
describe("renderMarkdown en mode document", () => {
  const render = (source: string) => renderMarkdown(source, { document: true });

  it("range les titres sous celui de la page", () => {
    const html = render("# Éditeur\n\n## Hébergeur\n\n### Contact");
    expect(html).toContain("<h2>Éditeur</h2>");
    expect(html).toContain("<h3>Hébergeur</h3>");
    expect(html).toContain("<h4>Contact</h4>");
    expect(html).not.toContain("<h1");
  });

  it("fait du titre le moins profond un h2, que l'auteur écrive # ou ##", () => {
    const html = render("## Éditeur\n\n### Contact");
    expect(html).toContain("<h2>Éditeur</h2>");
    expect(html).toContain("<h3>Contact</h3>");
  });

  it("garde le texte d'un titre trop profond, sans la balise", () => {
    const html = render("# Objet\n\n#### Détail");
    expect(html).not.toContain("<h5");
    expect(html).toContain("Détail");
  });

  it("garde dans l'onglet un lien vers une page de l'application", () => {
    const div = document.createElement("div");
    div.innerHTML = render(
      "[Confidentialité](/legal/privacy) et [CNIL](https://www.cnil.fr)",
    );
    const [inside, outside] = [...div.querySelectorAll("a")];
    expect(inside!.getAttribute("href")).toBe("/legal/privacy");
    expect(inside!.hasAttribute("target")).toBe(false);
    expect(outside!.getAttribute("target")).toBe("_blank");
    expect(outside!.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("refuse un lien vers un autre site déguisé en chemin, et le HTML brut", () => {
    const div = document.createElement("div");
    div.innerHTML = render(
      "[piège](//evil.example) [js](javascript:alert(1))\n\n<script>alert(1)</script>",
    );
    for (const a of div.querySelectorAll("a"))
      expect(a.hasAttribute("href")).toBe(false);
    expect(div.querySelector("script")).toBeNull();
  });

  it("ne change rien au texte d'un membre", () => {
    expect(renderMarkdown("# titre")).not.toContain("<h2");
    const div = document.createElement("div");
    div.innerHTML = renderMarkdown("[page](/legal/privacy)");
    expect(div.querySelector("a")!.hasAttribute("href")).toBe(false);
  });
});
