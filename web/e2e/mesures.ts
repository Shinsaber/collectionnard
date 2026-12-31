// Mesures faites dans la page (passées à `page.evaluate` : la fonction est sérialisée, elle ne doit rien
// importer ni rien lire hors d'elle). Règles de la décision 4 de l'audit d'ergonomie du 2026-11-14 :
//   - défilement : la page ne défile pas en largeur ;
//   - cible : toute cible active mesure au moins 44 × 44 px sur écran tactile (`pointer: coarse`, WCAG 2.5.5 et
//     guides d'Apple et de Google), 24 × 24 px à la souris (WCAG 2.5.8) ; un lien dans une phrase est exempté ;
//   - masqué : une cible amenée au centre de l'écran (ou au plus près, en fin de page) n'est pas sous un élément
//     fixe qui ne la contient pas : bouton flottant, barre d'onglets, barre du haut (U-002) ;
//   - coupé : aucune cible ne dépasse d'un ancêtre qui rogne son contenu (`overflow: hidden` ou `clip`) : un bouton
//     sorti d'une carte (U-006) ;
//   - focus : une cible focalisée, que le navigateur amène dans la vue (`scroll-padding` compris), n'est pas sous
//     une barre fixe (WCAG 2.4.11, U-043) ;
//   - défilement d'un dialogue : quand la mesure se limite à un dialogue (`racine`), son corps ne défile pas en
//     largeur : un choix radio qui ne passe pas à la ligne (U-011) ;
//   - tronqué : les textes que la page désigne (`entiers`, sélecteurs) se lisent en entier, sans points de
//     suspension ni débordement : le nom de l'expéditeur d'une demande d'ami (U-006) ;
//   - décalé : dans une rangée flex, deux boutons voisins ne sont séparés que par `gap` : la marge de 12 px d'Element
//     Plus s'y ajoutait, et décalait les lignes repliées (retour du mainteneur, 2026-12-30).

export interface Ecart {
  regle:
    | "défilement"
    | "cible"
    | "masqué"
    | "focus"
    | "coupé"
    | "tronqué"
    | "décalé";
  /** Clé stable, celle de `connus.json` : règle et cible (rôle et nom accessible). */
  cle: string;
  detail: string;
}

export function mesurer({
  entiers = [],
  racine: selecteur,
}: { entiers?: string[]; racine?: string } = {}): Ecart[] {
  const ecarts: Ecart[] = [];
  const page = document.documentElement;
  if (page.scrollWidth > page.clientWidth + 1)
    ecarts.push({
      regle: "défilement",
      cle: "défilement · page",
      detail: `${page.scrollWidth} px de large pour ${page.clientWidth}`,
    });
  // Un dialogue ouvert : on ne mesure que lui (la page dessous est sous son voile).
  const racine: ParentNode = selecteur
    ? (document.querySelector(selecteur) ?? document)
    : document;
  for (const corps of racine.querySelectorAll(
    ".el-dialog__body, .el-drawer__body",
  ))
    if (corps.scrollWidth > corps.clientWidth + 1)
      ecarts.push({
        regle: "défilement",
        cle: "défilement · dialogue",
        detail: `${corps.scrollWidth} px de large pour ${corps.clientWidth}`,
      });

  const tactile = matchMedia("(pointer: coarse)").matches;
  const min = tactile ? 44 : 24;
  const ACTIFS =
    'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], ' +
    '[role="tab"], [role="menuitem"], [role="checkbox"], [role="radio"], [role="switch"], [role="option"], ' +
    '[tabindex]:not([tabindex="-1"])';

  /** Ce qu'on touche vraiment : le cadre d'un champ d'Element Plus, l'étiquette d'une case, d'un radio ou d'un
   *  interrupteur (un clic sur l'étiquette qui l'enveloppe l'actionne : WCAG compte les deux). */
  function cible(el: Element): Element {
    if (el.matches("input, textarea"))
      return (
        el.closest(".el-input__wrapper, .el-select__wrapper, .el-textarea") ??
        el.closest(".el-checkbox, .el-radio, .el-radio-button") ??
        el.closest("label") ??
        el.closest(".el-switch") ??
        el
      );
    // Carte dont le lien couvre toute la surface (`after:absolute after:inset-0`) : c'est elle qu'on touche.
    const apres = getComputedStyle(el, "::after");
    if (apres.position === "absolute" && apres.inset === "0px")
      return (el as HTMLElement).offsetParent ?? el;
    return el;
  }
  function visible(el: Element): boolean {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    if (el.closest('[aria-hidden="true"], [inert]')) return false;
    // Contenu d'un `<details>` replié : il garde sa boîte, mais ne se voit ni ne se touche.
    if (!el.checkVisibility()) return false;
    for (let n: Element | null = el; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.visibility === "hidden" || Number(s.opacity) === 0) return false;
      // `sr-only` : présent pour les lecteurs d'écran, découpé à zéro à l'écran (lien d'évitement).
      if (s.clip === "rect(0px, 0px, 0px, 0px)" || s.clipPath === "inset(50%)")
        return false;
    }
    return true;
  }
  /** Lien dans une phrase : exempté de la taille (WCAG 2.5.8, « Inline »). */
  function dansUnePhrase(el: Element): boolean {
    if (el.tagName !== "A" || getComputedStyle(el).display !== "inline")
      return false;
    return [...(el.parentElement?.childNodes ?? [])].some(
      (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim(),
    );
  }
  function texte(s: string | null | undefined): string {
    return (s ?? "").replace(/\s+/g, " ").trim();
  }
  function nom(el: Element, t: Element): string {
    const aria = el.getAttribute("aria-label") ?? t.getAttribute("aria-label");
    if (aria) return texte(aria);
    const par = el.getAttribute("aria-labelledby");
    if (par)
      return texte(
        par
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent)
          .join(" "),
      );
    if (
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement
    ) {
      const etiquette = texte(el.labels?.[0]?.textContent);
      if (etiquette) return etiquette;
      if ("placeholder" in el && el.placeholder) return texte(el.placeholder);
    }
    return (
      texte(t.textContent) || texte(el.getAttribute("title")) || "(sans nom)"
    );
  }
  function role(el: Element): string {
    const r = el.getAttribute("role");
    if (r)
      return (
        {
          button: "bouton",
          link: "lien",
          tab: "onglet",
          combobox: "liste",
          checkbox: "case",
          radio: "radio",
          menuitem: "élément de menu",
          switch: "interrupteur",
        }[r] ?? r
      );
    if (el instanceof HTMLInputElement)
      return el.type === "checkbox"
        ? "case"
        : el.type === "radio"
          ? "radio"
          : "champ";
    return (
      {
        A: "lien",
        BUTTON: "bouton",
        SELECT: "champ",
        TEXTAREA: "champ",
        SUMMARY: "bouton",
      }[el.tagName] ?? el.tagName.toLowerCase()
    );
  }
  function decrire(el: Element, t = cible(el)): string {
    const n = nom(el, t);
    return `${role(el)} « ${n.length > 50 ? `${n.slice(0, 49)}…` : n} »`;
  }

  const vus = new Set<Element>();
  const cibles: { el: Element; t: Element; desc: string }[] = [];
  for (const el of racine.querySelectorAll(ACTIFS)) {
    const t = cible(el);
    if (vus.has(t) || !visible(t) || dansUnePhrase(el)) continue;
    if (el.matches(':disabled, [aria-disabled="true"]')) continue;
    vus.add(t);
    cibles.push({ el, t, desc: decrire(el, t) });
  }

  // Cibles trop petites. À la souris, WCAG 2.5.8 admet une petite cible assez isolée : un cercle de 24 px centré sur
  // elle ne touche aucune autre cible, ni le cercle d'une autre petite cible. Au toucher (2.5.5), pas d'exception.
  const boites = cibles.map(({ t }) => t.getBoundingClientRect());
  const centre = (r: DOMRect): [number, number] => [
    r.left + r.width / 2,
    r.top + r.height / 2,
  ];
  const petites = boites
    .map((r, i) => (r.width < min - 0.5 || r.height < min - 0.5 ? i : -1))
    .filter((i) => i >= 0);
  const petite = new Set(petites);
  const isolee = (i: number) => {
    const [cx, cy] = centre(boites[i]!);
    return boites.every((r, j) => {
      if (j === i) return true;
      if (petite.has(j)) {
        const [x, y] = centre(r);
        return Math.hypot(x - cx, y - cy) >= min;
      }
      const dx = Math.max(r.left - cx, 0, cx - r.right);
      const dy = Math.max(r.top - cy, 0, cy - r.bottom);
      return Math.hypot(dx, dy) >= min / 2;
    });
  };
  // Une cible répétée (ligne d'une liste) ne compte qu'une fois : sa première occurrence la nomme.
  const famille = (i: number) => {
    const { el, t } = cibles[i]!;
    return `${role(el)}|${el.tagName}|${el.className}|${t.className}`;
  };
  const effectifs = new Map<string, number>();
  for (const i of petites)
    effectifs.set(famille(i), (effectifs.get(famille(i)) ?? 0) + 1);
  const nommees = new Set<string>();
  for (const i of petites) {
    if (!tactile && isolee(i)) continue;
    const f = famille(i);
    if (nommees.has(f)) continue;
    nommees.add(f);
    const r = boites[i]!;
    const fois = effectifs.get(f) ?? 1;
    ecarts.push({
      regle: "cible",
      cle: `cible · ${cibles[i]!.desc}${fois >= 3 ? " et semblables" : ""}`,
      detail: `${Math.round(r.width)} × ${Math.round(r.height)} px pour ${min}${fois >= 3 ? `, ${fois} fois` : ""}`,
    });
  }

  // Cibles coupées, comptées par famille comme les petites : la première nomme la ligne d'une liste.
  const coupees = new Map<
    string,
    { desc: string; detail: string; fois: number }
  >();
  // Plus bas dans un conteneur qui défile en hauteur (corps d'un dialogue), une cible s'atteint en défilant : seul
  // un dépassement en largeur compte alors (colonne d'actions hors de vue : U-013).
  cibles.forEach(({ t, desc }, i) => {
    const r = t.getBoundingClientRect();
    let enHauteur = false;
    for (let n = t.parentElement; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (/auto|scroll/.test(s.overflowY)) enHauteur = true;
      if (!/hidden|clip/.test(s.overflowX + s.overflowY)) continue;
      const b = n.getBoundingClientRect();
      if (
        r.left < b.left - 1 ||
        r.right > b.right + 1 ||
        (!enHauteur && (r.top < b.top - 1 || r.bottom > b.bottom + 1))
      ) {
        const deja = coupees.get(famille(i));
        if (deja) deja.fois++;
        else
          coupees.set(famille(i), {
            desc,
            detail: `dépasse de ${n.tagName.toLowerCase()}.${[...n.classList].join(".")}`,
            fois: 1,
          });
        break;
      }
    }
  });
  for (const { desc, detail, fois } of coupees.values())
    ecarts.push({
      regle: "coupé",
      cle: `coupé · ${desc}${fois >= 3 ? " et semblables" : ""}`,
      detail: fois >= 3 ? `${detail}, ${fois} fois` : detail,
    });

  const decales = new Set<Element>();
  for (const el of racine.querySelectorAll(".el-button + .el-button")) {
    const rangee = el.parentElement!;
    if (decales.has(rangee) || !visible(el)) continue;
    if (!getComputedStyle(rangee).display.endsWith("flex")) continue;
    if (getComputedStyle(el).marginLeft !== "12px") continue;
    decales.add(rangee);
    ecarts.push({
      regle: "décalé",
      cle: `décalé · ${decrire(el, el)}`,
      detail: "marge de 12 px en plus de l'écart de la rangée",
    });
  }

  for (const sel of entiers)
    for (const el of document.querySelectorAll(sel)) {
      if (
        el.scrollWidth > el.clientWidth + 1 ||
        el.scrollHeight > el.clientHeight + 1
      )
        ecarts.push({
          regle: "tronqué",
          cle: `tronqué · ${sel}`,
          detail: `« ${texte(el.textContent)} » : ${el.scrollWidth} px pour ${el.clientWidth}`,
        });
    }

  /** L'élément fixe (barre, bouton flottant) qui recouvre le centre de la cible, s'il y en a un. */
  function sousUnFixe(t: Element): Element | null {
    const r = t.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return null;
    const dessus = document.elementFromPoint(x, y);
    if (!dessus || t.contains(dessus) || dessus.contains(t)) return null;
    let fixe: Element | null = dessus;
    while (fixe && !/^(fixed|sticky)$/.test(getComputedStyle(fixe).position))
      fixe = fixe.parentElement;
    return fixe && !fixe.contains(t) ? (dessus.closest(ACTIFS) ?? fixe) : null;
  }

  for (const { t, desc } of cibles) {
    t.scrollIntoView({
      block: "center",
      inline: "nearest",
      behavior: "instant",
    });
    const dessus = sousUnFixe(t);
    if (dessus)
      ecarts.push({
        regle: "masqué",
        cle: `masqué · ${desc}`,
        detail: `sous ${decrire(dessus)}`,
      });
  }

  // Au clavier, dans l'ordre de la page : le navigateur amène la cible focalisée dans la vue au plus court, marge de
  // défilement (`scroll-padding`) comprise ; elle ne doit pas finir sous une barre fixe (WCAG 2.4.11, U-043).
  window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  for (const { el, t, desc } of cibles) {
    if (!(el instanceof HTMLElement || el instanceof SVGElement)) continue;
    el.focus();
    if (document.activeElement !== el) continue;
    const dessus = sousUnFixe(t);
    if (dessus)
      ecarts.push({
        regle: "focus",
        cle: `focus · ${desc}`,
        detail: `sous ${decrire(dessus)} une fois focalisé`,
      });
  }
  (document.activeElement as HTMLElement | null)?.blur?.();
  window.scrollTo({ top: 0, left: 0, behavior: "instant" });

  const uniques = new Map(ecarts.map((e) => [e.cle, e]));
  return [...uniques.values()];
}
