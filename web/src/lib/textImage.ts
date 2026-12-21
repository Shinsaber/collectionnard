// Préparation d'une zone de texte avant sa lecture (lot M6, docs/phases/mobile.md) : pur, sans canvas, testé sur des
// images de synthèse. Correction d'éclairage de l'essai du 2026-12-21 : un seul canal, inversé quand le fond est sombre
// (décidé sur la médiane de la luminance, dominée par le fond : la moyenne, tirée par les reflets, se trompait), divisé
// par une copie très floue de lui-même (le fond devient uniforme : ombre, reflet), puis contraste étiré. Sur un fond
// clair, le canal est le plus sombre des trois composantes : un titre orange, effacé par la luminance, y reste noir
// (manga de l'essai : 7,7 % d'erreurs → 0,5 %) ; sur un fond sombre, la luminance, que le canal le plus sombre
// dégrade (dorures sur fond vert : 3,5 % → 5,7 %). La zone brute est lue aussi : la correction dégrade certaines
// photos, et la lecture la plus confiante l'emporte (lib/ocr.ts).

/** Pixels RGBA d'une image, comme un `ImageData` (que jsdom n'a pas). */
export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** Canal lu : luminance, ou la plus sombre des trois composantes de chaque pixel. */
export type Channel = "luma" | "darkest";

/** Valeurs d'un canal, de 0 à 255, une par pixel. */
export function channelOf(img: Pixels, channel: Channel): Float32Array {
  const n = img.width * img.height;
  const out = new Float32Array(n);
  const d = img.data;
  for (let i = 0; i < n; i++) {
    const r = d[i * 4]!;
    const g = d[i * 4 + 1]!;
    const b = d[i * 4 + 2]!;
    out[i] =
      channel === "darkest"
        ? Math.min(r, g, b)
        : 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  return out;
}

/** Médiane de valeurs de 0 à 255 (histogramme à l'unité). */
export function median(values: Float32Array): number {
  const histogram = new Uint32Array(256);
  for (const v of values)
    histogram[Math.min(255, Math.max(0, Math.round(v)))]!++;
  const half = values.length / 2;
  let seen = 0;
  for (let v = 0; v < 256; v++) {
    seen += histogram[v]!;
    if (seen >= half) return v;
  }
  return 255;
}

/**
 * Fond d'une image : moyenne de blocs de `cell` pixels de côté, ramenée à la taille de l'image par interpolation
 * bilinéaire (flou très large et bon marché, à la place d'un flou gaussien).
 */
export function background(
  values: Float32Array,
  width: number,
  height: number,
  cell: number,
): Float32Array {
  const gw = Math.max(1, Math.ceil(width / cell));
  const gh = Math.max(1, Math.ceil(height / cell));
  const sums = new Float64Array(gw * gh);
  const counts = new Uint32Array(gw * gh);
  for (let y = 0; y < height; y++) {
    const row = Math.min(gh - 1, Math.floor(y / cell)) * gw;
    for (let x = 0; x < width; x++) {
      const k = row + Math.min(gw - 1, Math.floor(x / cell));
      sums[k]! += values[y * width + x]!;
      counts[k]!++;
    }
  }
  const means = new Float32Array(gw * gh);
  for (let k = 0; k < means.length; k++)
    means[k] = counts[k] ? sums[k]! / counts[k]! : 0;

  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const gy = Math.min(gh - 1, Math.max(0, (y + 0.5) / cell - 0.5));
    const y0 = Math.floor(gy);
    const y1 = Math.min(gh - 1, y0 + 1);
    const fy = gy - y0;
    for (let x = 0; x < width; x++) {
      const gx = Math.min(gw - 1, Math.max(0, (x + 0.5) / cell - 0.5));
      const x0 = Math.floor(gx);
      const x1 = Math.min(gw - 1, x0 + 1);
      const fx = gx - x0;
      const top = means[y0 * gw + x0]! * (1 - fx) + means[y0 * gw + x1]! * fx;
      const bottom =
        means[y1 * gw + x0]! * (1 - fx) + means[y1 * gw + x1]! * fx;
      out[y * width + x] = top * (1 - fy) + bottom * fy;
    }
  }
  return out;
}

/**
 * Contraste étiré : les `low` valeurs les plus sombres deviennent noires, les `high` plus claires blanches
 * (`-normalize` d'ImageMagick : 2 % et 1 %), le reste réparti entre les deux.
 */
export function stretch(
  values: Float32Array,
  low = 0.02,
  high = 0.01,
): Uint8ClampedArray {
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const out = new Uint8ClampedArray(values.length);
  if (!(max > min)) return out.fill(255);
  const bins = 4096;
  const histogram = new Uint32Array(bins);
  const scale = (bins - 1) / (max - min);
  for (const v of values) histogram[Math.round((v - min) * scale)]!++;
  const quantile = (share: number) => {
    let seen = 0;
    for (let b = 0; b < bins; b++) {
      seen += histogram[b]!;
      if (seen > share * values.length) return min + b / scale;
    }
    return max;
  };
  const lo = quantile(low);
  const hi = Math.max(quantile(1 - high), lo + 1e-6);
  for (let i = 0; i < values.length; i++)
    out[i] = ((values[i]! - lo) / (hi - lo)) * 255;
  return out;
}

/** Côté des blocs du fond : environ un seizième du grand côté de la zone, 8 pixels au moins. */
export function cellSize(width: number, height: number): number {
  return Math.max(8, Math.round(Math.max(width, height) / 16));
}

/** Zone corrigée, en niveaux de gris (RGBA), texte sombre sur fond clair. */
export function correctLighting(img: Pixels): Pixels {
  const { width, height } = img;
  const luma = channelOf(img, "luma");
  const dark = median(luma) < 128;
  const values = dark ? luma : channelOf(img, "darkest");
  if (dark)
    for (let i = 0; i < values.length; i++) values[i] = 255 - values[i]!;
  const bg = background(values, width, height, cellSize(width, height));
  for (let i = 0; i < values.length; i++)
    values[i] = values[i]! / Math.max(bg[i]!, 1);
  const gray = stretch(values);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < gray.length; i++) {
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = gray[i]!;
    data[i * 4 + 3] = 255;
  }
  return { width, height, data };
}
