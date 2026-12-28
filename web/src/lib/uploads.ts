// Images envoyées sur ce serveur : le seul endroit qui connaît leur adresse et leur vignette (audit Q-042).
const UPLOADS = "/api/v1/uploads/";

/** Largeur des vignettes, la seule que le serveur produise (`thumbWidths`). */
const THUMB_WIDTH = 240;

/** Plus grande largeur affichée par une vignette, en pixels CSS : nette sur un écran à deux pixels par point. */
export const THUMB_MAX_CSS_WIDTH = THUMB_WIDTH / 2;

/** Adresse d'une image envoyée, d'après son nom de fichier. */
export const uploadUrl = (filename: string) => UPLOADS + filename;

/** Image envoyée sur ce serveur, par opposition à une image externe. */
export const isUpload = (url: string) => url.startsWith(UPLOADS);

/** Vignette d'une image envoyée ; une image externe telle quelle. */
export const thumbUrl = (url: string) =>
  isUpload(url) ? `${url}?w=${THUMB_WIDTH}` : url;
