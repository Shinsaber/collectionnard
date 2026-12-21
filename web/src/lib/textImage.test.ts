import { describe, expect, it } from "vitest";
import {
  background,
  cellSize,
  channelOf,
  correctLighting,
  median,
  stretch,
  type Pixels,
} from "./textImage";

type Rgb = [number, number, number];

/** Image de synthèse : la couleur de chaque pixel. */
function image(
  width: number,
  height: number,
  color: (x: number, y: number) => Rgb,
): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [r, g, b] = color(x, y);
      data.set([r, g, b, 255], (y * width + x) * 4);
    }
  return { width, height, data };
}

/** Bandes de « texte » : une ligne sur quatre, au milieu de l'image. */
const isText = (x: number, y: number) =>
  x >= 20 && x < 140 && y >= 20 && y < 100 && Math.floor(y / 4) % 4 === 0;

const gray = (img: Pixels, x: number, y: number) =>
  img.data[(y * img.width + x) * 4]!;

/**
 * Écart entre le pixel de fond le plus sombre et le pixel de texte le plus clair, en luminance : positif, un seul
 * seuil sépare le texte du fond dans toute l'image ; négatif, l'ombre ou la couleur les mêlent.
 */
function separation(img: Pixels): number {
  const luma = channelOf(img, "luma");
  let backgroundMin = 255;
  let textMax = 0;
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++) {
      const v = luma[y * img.width + x]!;
      if (isText(x, y)) textMax = Math.max(textMax, v);
      else backgroundMin = Math.min(backgroundMin, v);
    }
  return backgroundMin - textMax;
}

describe("correctLighting", () => {
  // Essai du 2026-12-21 : le texte à l'ombre passait de 38 % d'erreurs à 1,8 % une fois le fond égalisé.
  it("égalise un fond éclairé d'un côté et laissé dans l'ombre de l'autre", () => {
    // Ombre (d'une main, du téléphone) sur le premier quart, de 40 au bord à 240 au-delà.
    const shade = (x: number) => 240 - Math.max(0, 40 - x) * 5;
    const img = image(160, 120, (x, y) => {
      const v = isText(x, y) ? shade(x) * 0.25 : shade(x);
      return [v, v, v];
    });
    // Le texte du côté éclairé (60) est plus clair que le fond de l'ombre (40) : aucun seuil ne les sépare.
    expect(separation(img)).toBeLessThan(0);
    expect(separation(correctLighting(img))).toBeGreaterThan(50);
  });

  it("inverse un texte clair sur fond sombre", () => {
    const img = image(160, 120, (x, y) =>
      isText(x, y) ? [235, 235, 235] : [30, 50, 35],
    );
    expect(separation(img)).toBeLessThan(0); // texte plus clair que le fond
    const out = correctLighting(img);
    expect(separation(out)).toBeGreaterThan(100);
    expect(gray(out, 5, 5)).toBeGreaterThan(120);
  });

  // Couverture verte de biais de l'essai : la moyenne, tirée par un reflet, la laissait non inversée (57 % d'erreurs).
  it("décide l'inversion sur la médiane, qu'un reflet ne tire pas", () => {
    // Reflet blanc sur 37 % de l'image, à droite : moyenne au-dessus de 128, médiane dans le fond sombre.
    const img = image(160, 120, (x, y) => {
      if (x >= 100) return [255, 255, 255];
      return isText(x, y) ? [235, 235, 235] : [30, 30, 30];
    });
    const out = correctLighting(img);
    // Loin du bord du reflet : texte sombre, fond clair.
    expect(gray(out, 30, 33)).toBeLessThan(60);
    expect(gray(out, 30, 40)).toBeGreaterThan(150);
  });

  // Manga de l'essai : le titre orange, à peine plus sombre que le papier en luminance, s'effaçait (7,7 % d'erreurs).
  it("garde noir un texte de couleur sur un fond clair", () => {
    const img = image(160, 120, (x, y) =>
      isText(x, y) ? [250, 140, 20] : [245, 240, 225],
    );
    // En luminance, le titre (155) n'est qu'un gris à côté du papier (240).
    expect(separation(img)).toBeLessThan(90);
    expect(separation(correctLighting(img))).toBeGreaterThan(120);
  });

  it("rend une image en niveaux de gris, opaque, de même taille", () => {
    const img = image(30, 20, (x) => [x * 8, 100, 50]);
    const out = correctLighting(img);
    expect([out.width, out.height, out.data.length]).toEqual([30, 20, 2400]);
    for (let i = 0; i < out.data.length; i += 4) {
      expect(out.data[i]).toBe(out.data[i + 1]);
      expect(out.data[i]).toBe(out.data[i + 2]);
      expect(out.data[i + 3]).toBe(255);
    }
  });

  it("rend blanche une image uniforme (rien à étirer)", () => {
    const out = correctLighting(image(12, 12, () => [128, 128, 128]));
    expect(new Set(out.data)).toEqual(new Set([255]));
  });
});

describe("outils de la correction", () => {
  it("channelOf : luminance et composante la plus sombre", () => {
    const img = image(2, 1, (x) => (x === 0 ? [255, 140, 0] : [10, 20, 30]));
    expect(Array.from(channelOf(img, "darkest"))).toEqual([0, 10]);
    const luma = channelOf(img, "luma");
    expect(luma[0]).toBeCloseTo(0.2126 * 255 + 0.7152 * 140, 3);
  });

  it("median : valeur du milieu, arrondie", () => {
    expect(median(Float32Array.from([0, 10, 200, 210, 220]))).toBe(200);
    expect(median(Float32Array.from([3.4]))).toBe(3);
    expect(median(new Float32Array(0))).toBe(0);
  });

  it("background : moyenne des blocs, sans saut entre eux", () => {
    const width = 64;
    const values = Float32Array.from({ length: width * 8 }, (_, i) =>
      i % width < 32 ? 0 : 100,
    );
    const bg = background(values, width, 8, 16);
    expect(bg[0]).toBe(0);
    expect(bg[width - 1]).toBe(100);
    // Passage progressif d'un bloc à l'autre (interpolation), pas une marche.
    const row = Array.from(bg.slice(0, width));
    expect(row.every((v, i) => i === 0 || v >= row[i - 1]!)).toBe(true);
    expect(row[31]).toBeGreaterThan(0);
    expect(row[31]).toBeLessThan(100);
  });

  it("stretch : 2 % noirs, 1 % blancs, le reste réparti", () => {
    const values = Float32Array.from({ length: 1000 }, (_, i) => i);
    const out = stretch(values);
    expect(out[0]).toBe(0);
    expect(out[20]).toBe(0);
    expect(out[999]).toBe(255);
    expect(out[500]).toBeGreaterThan(110);
    expect(out[500]).toBeLessThan(145);
  });

  it("cellSize : un seizième du grand côté, 8 pixels au moins", () => {
    expect(cellSize(1600, 900)).toBe(100);
    expect(cellSize(40, 30)).toBe(8);
  });
});
