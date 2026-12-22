import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LANGS } from "@/i18n/langs";
import packageJson from "../../package.json";
import {
  appendText,
  chooseReading,
  cleanText,
  correctedZone,
  createTextReader,
  ocrModel,
  ocrUrl,
} from "./ocr";

// tesseract.js simulé : jsdom n'a ni worker ni wasm. La vraie lecture se vérifie dans Chromium (e2e).
const tesseract = vi.hoisted(() => {
  const worker = {
    setParameters: vi.fn(),
    recognize: vi.fn(),
    terminate: vi.fn(),
  };
  return {
    worker,
    createWorker: vi.fn(),
    PSM: { SINGLE_BLOCK: "6" },
    OEM: { LSTM_ONLY: 1 },
  };
});
vi.mock("tesseract.js/dist/tesseract.esm.min.js", () => ({
  default: tesseract,
}));

describe("createTextReader", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tesseract.createWorker.mockResolvedValue(tesseract.worker);
  });

  it("charge le modèle de la langue et ses fichiers depuis l'application, sans CDN, IndexedDB ni blob:", async () => {
    await createTextReader("fr");
    const [langs, oem, options] = tesseract.createWorker.mock.calls[0]!;
    expect(langs).toEqual(["fra"]);
    expect(oem).toBe(1);
    const origin = window.location.origin;
    expect(options).toMatchObject({
      workerPath: expect.stringMatching(
        new RegExp(`^${origin}/assets/ocr/[0-9a-f]{12}/worker\\.min\\.js$`),
      ),
      corePath: expect.stringMatching(
        new RegExp(`^${origin}/assets/ocr/[0-9a-f]{12}$`),
      ),
      cacheMethod: "none",
      workerBlobURL: false,
      gzip: true,
    });
    expect(options.langPath).toBe(options.corePath);
    // Un bloc de texte (PSM 6) : la page entière (PSM 3) sautait des lignes.
    expect(tesseract.worker.setParameters).toHaveBeenCalledWith({
      tessedit_pageseg_mode: "6",
    });
  });

  it("lit une image, nettoie le texte et suit l'avancement", async () => {
    const steps: string[] = [];
    const reader = await createTextReader("en", (step, p) =>
      steps.push(`${step} ${p}`),
    );
    expect(tesseract.createWorker.mock.calls[0]![0]).toEqual(["eng"]);
    const { logger } = tesseract.createWorker.mock.calls[0]![2];
    logger({ status: "loading language traineddata", progress: 0.5 });
    logger({ status: "recognizing text", progress: 1 });
    expect(steps).toEqual(["loading 0.5", "reading 1"]);

    tesseract.worker.recognize.mockResolvedValue({
      data: { text: "Une ligne\ncoupée en deux.\n", confidence: 91 },
    });
    const image = new Blob(["png"]);
    expect(await reader.read(image)).toEqual({
      text: "Une ligne coupée en deux.",
      confidence: 91,
    });
    expect(tesseract.worker.recognize).toHaveBeenCalledWith(image);
    await reader.terminate();
    expect(tesseract.worker.terminate).toHaveBeenCalled();
  });

  it("transmet l'échec du chargement (fichier introuvable)", async () => {
    tesseract.createWorker.mockRejectedValue(new Error("Network error"));
    await expect(createTextReader("fr")).rejects.toThrow("Network error");
  });

  // Audit Q-033 : un échec du réglage perdait le worker déjà créé, sans le terminer (cœur wasm et modèle en mémoire).
  it("termine le worker créé quand son réglage échoue, et transmet l'échec", async () => {
    tesseract.worker.setParameters.mockRejectedValueOnce(
      new Error("worker crashed"),
    );
    await expect(createTextReader("fr")).rejects.toThrow("worker crashed");
    expect(tesseract.worker.terminate).toHaveBeenCalledTimes(1);
    // Un arrêt qui échoue lui aussi ne masque pas l'échec du réglage.
    tesseract.worker.setParameters.mockRejectedValueOnce(
      new Error("worker crashed"),
    );
    tesseract.worker.terminate.mockRejectedValueOnce(new Error("gone"));
    await expect(createTextReader("fr")).rejects.toThrow("worker crashed");
    expect(tesseract.worker.terminate).toHaveBeenCalledTimes(2);
  });
});

describe("modèles des langues", () => {
  // « Ajouter une langue » (docs/conception.md § 3) : chaque langue de l'interface a son modèle en dépendance.
  it("chaque langue de l'interface a un modèle installé", () => {
    for (const lang of LANGS)
      expect(packageJson.dependencies).toHaveProperty(
        `@tesseract.js-data/${ocrModel(lang)}`,
      );
  });

  it("ocrUrl : adresse absolue sous le dossier des fichiers", () => {
    expect(ocrUrl("fra.traineddata.gz")).toMatch(
      /^http.*\/assets\/ocr\/[0-9a-f]{12}\/fra\.traineddata\.gz$/,
    );
  });
});

describe("correctedZone", () => {
  // jsdom n'a ni createImageBitmap ni canvas 2D : un bitmap de 3 × 1 (un pixel de texte, deux de fond) et un
  // contexte qui garde ses pixels.
  function stubCanvas(blob: Blob | null) {
    const pixels = {
      width: 3,
      height: 1,
      data: new Uint8ClampedArray([
        20, 20, 20, 255, 230, 230, 230, 255, 230, 230, 230, 255,
      ]),
    };
    const ctx = {
      drawImage: vi.fn(),
      getImageData: vi.fn(() => pixels),
      putImageData: vi.fn(),
    };
    const close = vi.fn();
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(() => Promise.resolve({ width: 3, height: 1, close })),
    );
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      ctx as unknown as CanvasRenderingContext2D,
    );
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
      (callback, type) => {
        expect(type).toBe("image/png");
        callback(blob);
      },
    );
    return { pixels, ctx, close };
  }
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("corrige la zone et la rend en PNG", async () => {
    const png = new Blob(["png"], { type: "image/png" });
    const { pixels, ctx, close } = stubCanvas(png);
    expect(await correctedZone(new Blob(["jpeg"]))).toBe(png);
    // Texte sombre sur fond clair : le texte reste noir, le fond blanc.
    expect(Array.from(pixels.data)).toEqual([
      0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255, 255,
    ]);
    expect(ctx.putImageData).toHaveBeenCalledWith(pixels, 0, 0);
    expect(close).toHaveBeenCalled();
  });

  it("échoue si l'image ne s'encode pas, et libère le bitmap", async () => {
    const { close } = stubCanvas(null);
    await expect(correctedZone(new Blob(["jpeg"]))).rejects.toThrow(
      "image encoding failed",
    );
    expect(close).toHaveBeenCalled();
  });
});

describe("chooseReading", () => {
  const corrected = { text: "corrigée", confidence: 88 };

  it("garde la plus confiante, l'autre à portée", () => {
    const raw = { text: "brute", confidence: 91 };
    expect(chooseReading(corrected, raw)).toEqual({
      chosen: raw,
      other: corrected,
    });
    const weak = { text: "brute", confidence: 60 };
    expect(chooseReading(corrected, weak).chosen).toBe(corrected);
  });

  it("préfère la zone corrigée à égalité", () => {
    const raw = { text: "brute", confidence: 88 };
    expect(chooseReading(corrected, raw).chosen).toBe(corrected);
  });
});

describe("cleanText", () => {
  it("recolle les lignes d'un paragraphe et garde les paragraphes", () => {
    expect(
      cleanText("Un jeune garçon\nvit seul.\n\n  Un jour,\r\nil part.\n"),
    ).toBe("Un jeune garçon vit seul.\n\nUn jour, il part.");
  });

  it("recolle un mot coupé en fin de ligne, pas un tiret suivi d'une majuscule", () => {
    expect(cleanText("une aven-\nture")).toBe("une aventure");
    expect(cleanText("Jean-\nPierre")).toBe("Jean- Pierre");
  });

  it("garde à la ligne une réplique de dialogue ou une puce", () => {
    expect(cleanText("Il dit :\n- Viens !\n— Non.\n• Bonus")).toBe(
      "Il dit :\n- Viens !\n— Non.\n• Bonus",
    );
  });

  it("simplifie les espaces et rend les accents isolés en apostrophes", () => {
    expect(cleanText("l`aube  et\tl´été ; l‘eau")).toBe(
      "l’aube et l’été ; l’eau",
    );
    expect(cleanText(" \n \n")).toBe("");
  });
});

describe("appendText", () => {
  it("ajoute à la suite après une ligne vide, ou seul dans un champ vide", () => {
    expect(appendText("Début.  \n", "Suite.")).toBe("Début.\n\nSuite.");
    expect(appendText(undefined, "Seul.")).toBe("Seul.");
    expect(appendText("  ", "Seul.")).toBe("Seul.");
  });
});
