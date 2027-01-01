import { expect, test } from "@playwright/test";
import { CLIENT, connecter, donnees, session } from "./donnees";
import { ouvrirErreurs } from "./sources";

// Parcours de bout en bout (Phase 8, lot 6 ; docs/tests.md § 1) : ce que font un nouveau membre et un visiteur, de
// l'invitation à la suppression du compte, sur la pile jetable (`stack.sh`). Une fois, au bureau : la mise en page
// est l'affaire de layout.spec.ts.

const MEMBRE = { username: "dominique", password: "dominique-parcours" };

test("un membre invité s'inscrit, range un item, donne son avis, exporte puis supprime son compte", async ({
  page,
}) => {
  // Inscription par invitation : les conditions d'utilisation publiées sont à accepter (docs/decisions.md § 11,
  // décision 3 ; les numéros qui suivent sont de la même section).
  await page.goto(
    `/register?token=${encodeURIComponent(donnees().invitation)}`,
  );
  await page.locator("#reg-username").fill(MEMBRE.username);
  await page.locator("#reg-email").fill("dominique@example.test");
  const passwords = page.locator('input[autocomplete="new-password"]');
  await passwords.nth(0).fill(MEMBRE.password);
  await passwords.nth(1).fill(MEMBRE.password);
  await page.locator('[data-test="accept-terms"]').click();
  await page
    .locator('[data-test="register-form"] button[type="submit"]')
    .click();
  await expect(page).toHaveURL(/\/$/);

  // Une collection, puis un item ajouté en étapes (Trouver, Exemplaires, Détails).
  await page.goto("/collections");
  await page
    .getByRole("button", { name: "Nouvelle collection" })
    .first()
    .click();
  await page.locator(".el-select", { has: page.locator("#col-type") }).click();
  await page.getByRole("option", { name: "Possession" }).click();
  await page.locator("#col-name").fill("Ma vidéothèque");
  await page.getByRole("button", { name: "Créer" }).click();
  await page.getByRole("link", { name: "Ma vidéothèque" }).first().click();
  await page
    .getByRole("button", { name: "Ajouter un item" })
    .filter({ visible: true })
    .first()
    .click();
  const recherche = page.getByPlaceholder("Rechercher…");
  await recherche.fill("Breaking");
  await recherche.press("Enter");
  await page.locator('[data-test="search-result"]').first().click();
  const suivant = page.locator('[data-test="step-next"]');
  while ((await suivant.textContent())?.includes("Suivant"))
    await suivant.click();
  await suivant.click();
  await expect(page.locator(".el-dialog")).toBeHidden();
  await expect(
    page.getByRole("link", { name: /Breaking Bad/ }).first(),
  ).toBeVisible();

  // Son avis sur la fiche de l'item.
  await page
    .getByRole("link", { name: /Breaking Bad/ })
    .first()
    .click();
  await page.waitForURL(/\/items\//);
  await page.goto(`${page.url().split("?")[0]}?tab=reviews`);
  await page.locator('[data-test="review-write"]').click();
  await page
    .getByRole("radio", { name: "Note globale" })
    .check({ force: true });
  await page
    .locator('textarea[data-test="review-body-input"]')
    .fill("Une série qui tient jusqu'au bout.");
  // Un lien suivi par mégarde : la question se pose, et l'avis commencé reste.
  await page.locator('a[href="/items"]:visible').first().click();
  const boite = page.locator(".el-message-box");
  await expect(boite).toContainText("Quitter sans enregistrer");
  await boite.getByRole("button", { name: "Annuler" }).click();
  await expect(boite).toHaveCount(0);
  await page.locator('[data-test="review-save"]').click();
  await expect(page.locator('[data-test="review-mine"]')).toContainText(
    "tient jusqu'au bout",
  );

  // Ses données : l'export, puis la suppression du compte, mot de passe saisi (décision 5).
  await page.goto("/profile?tab=data");
  const telechargement = page.waitForEvent("download");
  await page.locator('[data-test="export-account"]').click();
  const fichier = await telechargement;
  expect(fichier.suggestedFilename()).toMatch(/\.json$/);
  await page.locator('[data-test="delete-account"]').click();
  await page.locator('[data-test="erase-contributions"]').click();
  await page
    .getByLabel("Mot de passe", { exact: true })
    .last()
    .fill(MEMBRE.password);
  await page.locator('[data-test="confirm-delete"]').click();
  // Une dernière confirmation : la suppression ne s'annule pas.
  await page
    .getByRole("dialog", { name: "Confirmation" })
    .getByRole("button", { name: "Supprimer définitivement" })
    .click();
  await expect(page).toHaveURL(/\/login/);

  // Le compte n'existe plus : il ne se connecte plus.
  const connexion = await page.request.post("/api/v1/auth/login", {
    headers: CLIENT,
    data: MEMBRE,
  });
  expect(connexion.status()).toBe(401);
});

test("un visiteur signale un contenu illicite et suit son signalement", async ({
  page,
}) => {
  // Sans compte, depuis le pied d'une page publique (décision 9) ; la preuve de travail se résout dans le navigateur.
  await page.goto(`/c/${donnees().collectionId}`);
  await page.locator('[data-test="report-link"]').click();
  await expect(page.locator('input[type="url"]')).toHaveValue(/\/c\//);
  await page.locator('[data-test="notice-category"]').click();
  await page.getByRole("option", { name: "Atteinte à la vie privée" }).click();
  await page
    .locator("textarea")
    .fill("Cette collection publie l'adresse d'une personne.");
  await page.locator('input[autocomplete="name"]').fill("Alex Visiteur");
  await page.locator('input[type="email"]').fill("alex@example.test");
  await page.locator('[data-test="good-faith"]').click();
  await page.locator('[data-test="notice-submit"]').click();
  const lien = page.locator('[data-test="notice-sent"] input');
  await expect(lien).toHaveValue(/\/report\/status\?token=/);

  // Le lien de suivi, montré une fois : le signalement attend son examen.
  await page.goto(await lien.inputValue());
  await expect(page.locator('[data-test="notice-status"]')).toContainText(
    "En attente d'examen",
  );
});

// Un onglet resté ouvert pendant un déploiement demande un fichier que le serveur n'a plus : la page ne s'ouvrait pas,
// sans rien dire (2026-12-27, `src/missingFile.ts`).
test("un fichier disparu du serveur propose de recharger, puis la page s'ouvre", async ({
  page,
}) => {
  const morceau = "**/assets/MarkdownBody-*.js";
  await page.goto("/welcome");
  await page.route(morceau, (route) => route.fulfill({ status: 404 }));
  const lien = page.locator('a[href="/legal/privacy"]').first();
  await lien.click();
  const boite = page.locator(".el-message-box");
  await expect(boite).toContainText("une nouvelle version");
  await page.unroute(morceau);
  await boite.getByRole("button", { name: "Recharger" }).click();
  await expect(boite).toHaveCount(0);
  await lien.click();
  await expect(page).toHaveURL(/\/legal\/privacy/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Confidentialité" }),
  ).toBeVisible();
});

// Retours d'essai du 2026-12-28 : un avatar choisi se voyait déjà, et quitter la page le perdait sans rien dire.
test.describe("profil modifié, non enregistré", () => {
  test.use({ storageState: session("shinsaber") });

  test("lien, retour et rechargement préviennent, et la saisie reste", async ({
    page,
  }) => {
    await connecter(page, "shinsaber");
    await page.goto("/");
    await page.locator('a[href="/profile"]:visible').first().click();
    const nom = page.locator('[data-test="profile-form"] input[id$="-name"]');
    await nom.fill("Nom jamais enregistré");
    const boite = page.locator(".el-message-box");
    const rester = async () => {
      await expect(boite).toContainText("Quitter sans enregistrer");
      await boite.getByRole("button", { name: "Annuler" }).click();
      await expect(boite).toHaveCount(0);
      await expect(page).toHaveURL(/\/profile/);
      await expect(nom).toHaveValue("Nom jamais enregistré");
    };

    await page.locator('a[href="/items"]:visible').first().click();
    await rester();
    await page.evaluate(() => window.history.back());
    await rester();

    // Rechargement : la question est celle du navigateur ; la refuser garde la page.
    const question = page.waitForEvent("dialog");
    await page.evaluate(() => {
      setTimeout(() => window.location.reload(), 0);
    });
    const dialogue = await question;
    expect(dialogue.type()).toBe("beforeunload");
    await dialogue.dismiss();
    await expect(nom).toHaveValue("Nom jamais enregistré");

    await page.locator('a[href="/items"]:visible').first().click();
    await boite.getByRole("button", { name: "Quitter" }).click();
    await expect(page).toHaveURL(/\/items/);
  });

  // Audit Q-039 : depuis une page ouverte directement, « Quitter » restait sur place ; retour après retour, l'adresse
  // devenait celle d'une autre page.
  test("« Quitter » quitte une page ouverte directement ; les retours répétés gardent la page", async ({
    page,
  }) => {
    await connecter(page, "shinsaber");
    const nom = page.locator('[data-test="profile-form"] input[id$="-name"]');
    const boite = page.locator(".el-message-box");
    const retour = () => page.evaluate(() => window.history.back());

    await page.goto("/profile");
    await nom.fill("Nom jamais enregistré");
    await page.locator('a[href="/items"]:visible').first().click();
    await boite.getByRole("button", { name: "Quitter" }).click();
    await expect(page).toHaveURL(/\/items/);

    await page.locator('a[href="/profile"]:visible').first().click();
    await nom.fill("Nom jamais enregistré");
    for (let i = 0; i < 2; i++) {
      await retour();
      await expect(boite).toContainText("Quitter sans enregistrer");
      await retour();
      await expect(boite).toHaveCount(0);
      await expect(page).toHaveURL(/\/profile/);
      await expect(nom).toHaveValue("Nom jamais enregistré");
    }
    await retour();
    await boite.getByRole("button", { name: "Quitter" }).click();
    await expect(page).toHaveURL(/\/items/);
  });
});

test.describe("import externe", () => {
  test.use({ storageState: session("admin") });

  // Retour du mainteneur du 2026-12-30 : « retour » quittait la page au lieu de revenir d'une étape.
  test("« retour » du navigateur remonte les étapes d'un import externe, puis quitte la page", async ({
    page,
  }) => {
    await connecter(page, "admin");
    await page.goto("/items");
    await page.getByRole("button", { name: "Administration" }).click();
    await page.getByRole("link", { name: "Sources externes" }).click();
    await ouvrirErreurs(page);
    await expect(page).toHaveURL(/step=simulation/);
    const titre = page.locator('[data-test="step-title"]');
    await page.goBack();
    await expect(titre).toContainText("Étape 2");
    await expect(page.locator('[data-test="external-plan"]')).toBeVisible();
    // Le bouton de la page suit le même historique.
    await page.goForward();
    await expect(titre).toContainText("Étape 3");
    await page.getByRole("button", { name: "Retour", exact: true }).click();
    await expect(titre).toContainText("Étape 2");
    await page.goBack();
    await expect(titre).toContainText("Étape 1");
    await expect(page.locator('[data-test="work-hits"]')).toBeVisible();
    // Au début, « retour » quitte la page, après la question sur la sélection en cours.
    await page.goBack();
    await page.locator(".el-message-box__btns .el-button--danger").click();
    await expect(page).toHaveURL(/\/items$/);
  });
});

// 1.1.2 : 25 types à parcourir à la main pour créer un item. La frappe et l'ouverture de la liste ne se voient pas
// dans jsdom.
for (const [ecran, viewport] of [
  ["bureau", { width: 1280, height: 800 }],
  ["téléphone", { width: 375, height: 740 }],
] as const)
  test.describe(`liste filtrée (${ecran})`, () => {
    test.use({ storageState: session("admin"), viewport });
    test(`le type d'un nouvel item se trouve en tapant, sans accents (${ecran})`, async ({
      page,
    }) => {
      await connecter(page, "admin");
      await page.goto("/items");
      await page
        .getByRole("button", { name: "Nouvel item" })
        .filter({ visible: true })
        .first()
        .click();
      const type = page.locator("#item-type");
      const choix = page.getByRole("option").filter({ visible: true });
      await type.click();
      await expect(choix.nth(9)).toBeAttached();
      await type.pressSequentially("serie");
      await expect(choix.filter({ hasNotText: /série/i })).toHaveCount(0);
      await expect(choix.first()).toBeVisible();
      const premier = (await choix.first().textContent())!.trim();
      await type.press("Enter");
      await expect(
        page.locator(".el-select", { has: type }).getByText(premier),
      ).toBeVisible();
    });
  });
