// Lecture de texte dans le navigateur (lot M6, docs/phases/mobile.md). tesseract.js se charge à la demande ; son
// worker, son cœur wasm et les modèles sont servis par l'application (scripts/ocr-assets.mjs, sous `__OCR_BASE__`) :
// par défaut, il les prendrait sur un CDN que la CSP bloque, et la photo ne quitte jamais l'appareil. Ni IndexedDB
// (`cacheMethod: "none"`, rien à déclarer au registre des stockages : le cache HTTP garde les fichiers) ni worker en
// `blob:` (absent de la CSP). Une zone se lit deux fois, brute et corrigée (lib/textImage.ts), en bloc de texte
// (PSM 6 : la lecture automatique de la page sautait des lignes sans que sa confiance baisse) ; la lecture la plus
// confiante est proposée, l'autre reste à portée.
import { OCR_MODELS, type Lang } from "@/i18n/langs";
import { correctLighting } from "./textImage";

/** Texte lu, déjà nettoyé, et confiance moyenne de Tesseract (0 à 100). */
export interface Reading {
  text: string;
  confidence: number;
}

/** Avancement d'une étape, de 0 à 1 : chargement des fichiers, puis lecture. */
export type OcrProgress = (
  step: "loading" | "reading",
  progress: number,
) => void;

export interface TextReader {
  read(image: Blob): Promise<Reading>;
  /** Arrête le worker (lecture en cours comprise) et rend sa mémoire. */
  terminate(): Promise<void>;
}

/** Code Tesseract du modèle d'une langue de l'interface. */
export function ocrModel(lang: Lang): string {
  return OCR_MODELS[lang];
}

/** Adresse absolue d'un fichier de la lecture : le worker les demande depuis sa propre adresse. */
export function ocrUrl(name = ""): string {
  return new URL(__OCR_BASE__ + name, window.location.href).href;
}

/**
 * Crée un lecteur pour une langue : charge tesseract.js, son worker, son cœur et le modèle de la langue (une seule
 * fois par lecteur). `onProgress` suit le chargement puis chaque lecture.
 */
export async function createTextReader(
  lang: Lang,
  onProgress?: OcrProgress,
): Promise<TextReader> {
  const { default: Tesseract } =
    await import("tesseract.js/dist/tesseract.esm.min.js");
  // Moteur LSTM seul : celui des modèles `best_int`.
  const worker = await Tesseract.createWorker(
    [ocrModel(lang)],
    Tesseract.OEM.LSTM_ONLY,
    {
      workerPath: ocrUrl("worker.min.js"),
      corePath: ocrUrl().replace(/\/$/, ""),
      langPath: ocrUrl().replace(/\/$/, ""),
      gzip: true,
      cacheMethod: "none",
      workerBlobURL: false,
      logger: (m) =>
        onProgress?.(
          m.status.startsWith("recognizing") ? "reading" : "loading",
          m.progress,
        ),
    },
  );
  try {
    await worker.setParameters({
      tessedit_pageseg_mode: Tesseract.PSM.SINGLE_BLOCK,
    });
  } catch (e) {
    // Le worker créé ne serait plus joignable : il rend sa mémoire avant que l'échec remonte (audit Q-033).
    try {
      await worker.terminate();
    } catch {
      /* worker déjà perdu : l'échec du réglage, plus parlant, est celui qui remonte */
    }
    throw e;
  }
  return {
    async read(image) {
      const { data } = await worker.recognize(image);
      return { text: cleanText(data.text), confidence: data.confidence };
    },
    async terminate() {
      await worker.terminate();
    },
  };
}

/** Zone corrigée (lib/textImage.ts), en PNG pour ne rien perdre de plus. */
export async function correctedZone(zone: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(zone);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas unavailable");
    ctx.drawImage(bmp, 0, 0);
    const pixels = ctx.getImageData(0, 0, bmp.width, bmp.height);
    pixels.data.set(correctLighting(pixels).data);
    ctx.putImageData(pixels, 0, 0);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) =>
          blob ? resolve(blob) : reject(new Error("image encoding failed")),
        "image/png",
      ),
    );
  } finally {
    bmp.close();
  }
}

/**
 * Lecture proposée entre celle de la zone corrigée et celle de la zone brute : la plus confiante, la corrigée à
 * égalité (bon choix sur les huit photos de l'essai).
 */
export function chooseReading(
  corrected: Reading,
  raw: Reading,
): { chosen: Reading; other: Reading } {
  return raw.confidence > corrected.confidence
    ? { chosen: raw, other: corrected }
    : { chosen: corrected, other: raw };
}

/** Début d'une réplique de dialogue ou d'une puce : garde sa ligne. */
const LINE_START = /^[-–—•]/;

/**
 * Texte de Tesseract mis en forme pour un champ : les lignes d'un paragraphe recollées (sauf une réplique qui commence
 * par un tiret), un mot coupé en fin de ligne recollé (la suite commence par une minuscule), espaces simples,
 * apostrophes et accents graves isolés (`, ´, ‘) entre deux lettres rendus en apostrophe, paragraphes séparés par une
 * ligne vide.
 */
export function cleanText(raw: string): string {
  return raw
    .replace(/\r/g, "")
    .split(/\n\s*\n/)
    .map((paragraph) =>
      paragraph
        .split("\n")
        .map((line) => line.replace(/[ \t\u00a0]+/g, " ").trim())
        .filter(Boolean)
        .reduce((text, line) => {
          if (!text) return line;
          if (LINE_START.test(line)) return `${text}\n${line}`;
          if (/\p{Ll}-$/u.test(text) && /^\p{Ll}/u.test(line))
            return text.slice(0, -1) + line;
          return `${text} ${line}`;
        }, "")
        .replace(/(\p{L})[`´‘](\p{L})/gu, "$1’$2"),
    )
    .filter(Boolean)
    .join("\n\n");
}

/** Ajoute un texte lu à un texte existant : à la suite, séparé par une ligne vide, ou seul si le champ est vide. */
export function appendText(current: string | undefined, text: string): string {
  const before = (current ?? "").trimEnd();
  return before ? `${before}\n\n${text}` : text;
}
