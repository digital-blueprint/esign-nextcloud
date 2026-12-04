# Agent Documentation

## Overview

Nextcloud app (`esign`) embedding the activities of the eSign app (`@digital-blueprint/esign-app`
from npm) with a custom app shell. See `README.md` for the architecture.

- Frontend sources: `src/` (Lit, dbp toolkit, `@nextcloud/*`), built with rolldown into `js/`
  (`npm run build`), `js/` is not committed
- `external/toolkit` supplies the local `@dbp-toolkit/nextcloud` and `@dbp-toolkit/file-handling`
  npm packages. Initialize it before installing dependencies (`just install` does this).
- Backend: `lib/` (PHP, namespace `OCA\Esign`), templates in `templates/`
- Translations: edit `l10n/de.json` only, then run `just l10n`

## Version Management

The version number for this Nextcloud app is located in:

- `appinfo/info.xml` - This is the primary version file for the Nextcloud app

It uses CalVer (`YY.M.patch`) and needs a matching section in `CHANGELOG.md` for releases.

## Checks

- `just lint` - PHP lint (php-cs-fixer, phpstan, psalm), oxlint (with type checks), prettier,
  translation check
- `just test` - PHP unit tests (they run without a Nextcloud server, using `nextcloud/ocp`)
- `npm run build` - frontend build
- `just release-check` - release metadata and release tooling tests

## App Signing and Deployment

Releases are signed in CI with `scripts/ci-sign-app.sh` (only the paths in `release-files.txt`
are included). For local signing in the Docker development environment there is
`docker/nextcloud/sign-app.sh` (`just sign-app`), which uses the same `release-files.txt`.

To add new runtime files or directories to the release archive, add them to
`release-files.txt` (and to `REQUIRED` in `scripts/check-release.py` if they are mandatory).
