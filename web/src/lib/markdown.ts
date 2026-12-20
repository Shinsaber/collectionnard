import DOMPurify from "dompurify";
import MarkdownIt from "markdown-it";

// Markdown restreint des avis et commentaires (docs/phases/interactions.md, I-0) : ni HTML brut, ni
// image, ni titre, ni tableau. Le serveur stocke le source ; le rendu, assaini, se fait ici.
// Mode « document » (textes légaux écrits par un admin, Phase 8) : les titres en plus, rangés sous le
// titre de la page (le moins profond devient un h2), et les liens vers une page de l'application, qui restent dans
// l'onglet.
const RULES = [
  "blockquote",
  "code",
  "fence",
  "list",
  "autolink",
  "backticks",
  "emphasis",
  "entity",
  "escape",
  "link",
  "linkify",
  "newline",
  "strikethrough",
];

const md = new MarkdownIt("zero", {
  html: false,
  breaks: true,
  linkify: true,
}).enable(RULES);

const doc = new MarkdownIt("zero", {
  html: false,
  breaks: false,
  linkify: true,
}).enable([...RULES, "heading"]);
// Le titre le moins profond du texte devient un h2 (sous le h1 de la page), que l'auteur écrive `#` ou `##`.
doc.core.ruler.push("shift_headings", (state) => {
  const headings = state.tokens.filter(
    (t) => t.type === "heading_open" || t.type === "heading_close",
  );
  if (!headings.length) return;
  const top = Math.min(...headings.map((t) => Number(t.tag.slice(1))));
  for (const token of headings)
    token.tag = `h${Math.min(Number(token.tag.slice(1)) - top + 2, 6)}`;
});

const ALLOWED_TAGS = [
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
/** Trois niveaux de titres dans un document : h2 à h4 ; plus bas, le texte reste sans son titre. */
const DOCUMENT_TAGS = [...ALLOWED_TAGS, "h2", "h3", "h4"];

/** Une page de l'application (`/legal/privacy`), jamais un chemin d'un autre site (`//…`). */
const isAppPath = (href: string) => /^\/(?!\/)/.test(href);

/**
 * Rend le source Markdown en HTML sûr. Texte d'un membre (défaut) : liens externes marqués comme contenu
 * d'utilisateur, ouverts dans un autre onglet. Document (`document: true`, texte légal d'un admin) : titres permis, et
 * liens vers une page de l'application gardés dans l'onglet.
 */
export function renderMarkdown(
  source: string,
  options: { document?: boolean } = {},
): string {
  const html = (options.document ? doc : md).render(source);
  const root = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: options.document ? DOCUMENT_TAGS : ALLOWED_TAGS,
    ALLOWED_ATTR: ["href"],
    ALLOWED_URI_REGEXP: options.document
      ? /^(?:https?:|mailto:|\/(?!\/))/i
      : /^(?:https?|mailto):/i,
    RETURN_DOM_FRAGMENT: true,
  });
  // Sans document à assainir, DOMPurify ne rend pas de fragment (`null` depuis ses types 3.5) : rien n'est rendu.
  if (!root) return "";
  root.querySelectorAll("a").forEach((a) => {
    if (options.document && isAppPath(a.getAttribute("href") ?? "")) return;
    a.setAttribute(
      "rel",
      options.document ? "noopener noreferrer" : "nofollow ugc noopener",
    );
    a.setAttribute("target", "_blank");
  });
  const out = document.createElement("div");
  out.append(root);
  return out.innerHTML;
}
