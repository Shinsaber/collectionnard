{
  description = "Collectionnard — environnement de développement (Go, Node, PostgreSQL)";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
  };

  outputs = { self, nixpkgs }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin" ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      devShells = forAllSystems (pkgs:
      let
        # Go 1.27.5 (GO-2026-7037 à 7039, 7049, 7051, 7052 : net/http, mime/multipart, encoding/json) avant son arrivée
        # dans nixpkgs, qui en est à 1.27.4 le 2026-12-20 (surcharge posée le 2026-11-11 pour la 1.27.4, GO-2026-6859) :
        # source officielle, empreinte vérifiée sur go.dev. À retirer dès que nixpkgs fournit go_1_27 ≥ 1.27.5
        # (`nix flake update`, puis `nix develop -c go version`).
        go = pkgs.go_1_27.overrideAttrs (old: rec {
          version = "1.27.5";
          src = pkgs.fetchurl {
            url = "https://go.dev/dl/go${version}.src.tar.gz";
            hash = "sha256-cri6xmlmaxpycG8HA7q/iTbzFhg6/UzcR5rbKlmzR3k=";
          };
        });

        # PostgreSQL local (alternative à Docker) : données dans ./.pgdata
        pgStart = pkgs.writeShellScriptBin "pg-start" ''
          set -euo pipefail
          export PGDATA="$PWD/.pgdata"
          if [ ! -d "$PGDATA" ]; then
            initdb -U colec --auth=trust -D "$PGDATA" >/dev/null
            pg_ctl -D "$PGDATA" -o "-k $PGDATA -p 5432" -l "$PGDATA/log" start
            createdb -h "$PGDATA" -U colec colec
            (cd server && SEED_ON_EMPTY=true go run . migrate)
            echo "Base initialisée (migrations + seed)."
          else
            pg_ctl -D "$PGDATA" -o "-k $PGDATA -p 5432" -l "$PGDATA/log" start
            (cd server && go run . migrate)   # applique les migrations en attente
          fi
        '';
        pgStop = pkgs.writeShellScriptBin "pg-stop" ''
          pg_ctl -D "$PWD/.pgdata" stop
        '';
        pgReset = pkgs.writeShellScriptBin "pg-reset" ''
          set -euo pipefail
          pg_ctl -D "$PWD/.pgdata" stop 2>/dev/null || true
          rm -rf "$PWD/.pgdata"
          pg-start
        '';
        shell = {
          packages = with pkgs; [
            # Backend (Go 1.27 : go.mod exige ≥ 1.26, pgx ≥ 5.9 exige ≥ 1.25)
            go
            gopls
            gotools
            govulncheck
            golangci-lint
            # Frontend : même version majeure que l'image de build de web/Dockerfile ; un test de garde
            # compare les deux (web/src/conventions.test.ts, audit C-011)
            nodejs_26
            # Base de données
            postgresql_16
            pgStart
            pgStop
            pgReset
          ];

          DATABASE_URL = "postgres://colec:colec@localhost:5432/colec?sslmode=disable";
          JWT_SECRET = "dev-secret-dev-secret-dev-secret-0000"; # ≥ 32 caractères (exigé par config.go)
          UPLOAD_DIR = "uploads";
          LOG_FORMAT = "text"; # logs lisibles en dev (json par défaut)
          # Version de Playwright fournie par nixpkgs : `@playwright/test` (web/package.json) est épinglé sur
          # elle, un test de garde compare les deux (web/src/conventions.test.ts). Une chaîne : rien à télécharger.
          PLAYWRIGHT_DRIVER_VERSION = pkgs.playwright-driver.version;

          shellHook = ''
            echo "Collectionnard dev shell — go $(go env GOVERSION), node $(node --version)"
            echo "  pg-start | pg-stop | pg-reset   (PostgreSQL local dans ./.pgdata)"
          '';
        };
      in
      {
        default = pkgs.mkShell shell;

        # Contrôles dans un navigateur (web/e2e, Playwright) : le même shell, plus Chromium de nixpkgs, à la version
        # de Playwright de nixpkgs. Shell à part pour que les autres jobs de la CI ne téléchargent pas le navigateur.
        # `nix develop .#e2e -c sh -c 'cd web && npm run e2e'` ; jamais `npx playwright install`.
        e2e = pkgs.mkShell (shell // {
          PLAYWRIGHT_BROWSERS_PATH = pkgs.playwright-driver.browsers-chromium;
          PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1";
          PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = "true";
        });

        # Exploitation (audit du 2026-12-21, lot B) : analyse des paquets des images (trivy), scripts de deploy/
        # (shellcheck), essais de sauvegarde et de restauration sur une pile jetable (restic).
        # `nix develop .#ops -c trivy image …` ; la CI s'en sert dans le job image-vuln.
        ops = pkgs.mkShell (shell // {
          packages = shell.packages ++ (with pkgs; [ trivy shellcheck restic ]);
        });
      });
    };
}
