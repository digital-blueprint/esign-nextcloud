# eSign for Nextcloud

[![🧪 Test](https://github.com/digital-blueprint/esign-nextcloud/actions/workflows/test.yml/badge.svg)](https://github.com/digital-blueprint/esign-nextcloud/actions/workflows/test.yml)

A Nextcloud app that brings the activities of the
[digital blueprint eSign application](https://github.com/digital-blueprint/esign-app) into Nextcloud.

- All eSign activities are shown in the app navigation on the left
- PDF documents are picked directly from the Nextcloud files with the native Nextcloud file picker
  ("Upload from device" is still possible)
- Signed documents are saved to a Nextcloud folder of your choice (or downloaded)
- The language of the activities follows the Nextcloud language setting of the user
- The login to the eSign service is done with Keycloak, an existing single sign-on session
  (for example if Nextcloud itself uses the same Keycloak) is reused automatically
- Notifications of the activities are shown as Nextcloud toasts and the activities use the
  Nextcloud theme (including the dark theme)

![Personal signing in Nextcloud with a PDF queued for signing](docs/screenshots/qualified.webp)

See the [screenshot gallery](docs/screenshots/README.md) for all three activities and their dialogs.

## How it works

The eSign activities come from `@digital-blueprint/esign-app` on npm. [Rolldown](https://rolldown.rs/)
bundles them together with `@dbp-toolkit/nextcloud` into `js/`.

- **App shell** (`src/esign-main.js`): Configures the Toolkit shell for eSign. The Toolkit provides
  Nextcloud navigation and routing (`/apps/esign/<activity>`), the dbp provider root, Keycloak
  sign-in, the theme, and the toast notification bridge.
- **Activities** (`src/activities.js`): The list of eSign activities shown in the navigation,
  their metadata (names, descriptions) comes from the eSign npm package.
- **File handling**: The Toolkit connects its file source and sink to the native Nextcloud file
  picker. Files are read and written over WebDAV using the current Nextcloud session.
- **Language**: The Nextcloud language of the user is mapped to a language supported by the
  activities (`de` or `en`) in `PageController`.
- **Backend** (`lib/`): Serves the page with a Content-Security-Policy that allows the
  configured eSign API, Keycloak and signing services, and stores the admin settings.

## Configuration

An admin needs to configure the app in the admin settings (_Administration settings_ ➜ _eSign_)
or with `occ`:

| Setting                | `occ config:app:set esign …` | Description                                                  |
| ---------------------- | ---------------------------- | ------------------------------------------------------------ |
| eSign API URL          | `entry_point_url`            | URL of the Relay API server with the eSign API               |
| Keycloak URL           | `keycloak_url`               | e.g. `https://auth.example.com/auth`                         |
| Realm                  | `keycloak_realm`             | Keycloak realm                                               |
| Client ID              | `keycloak_client_id`         | Public Keycloak client                                       |
| Allowed iframe origins | `frame_origins`              | Comma separated, e.g. the A-Trust security layer or PDF-AS   |
| Annotations            | `enable_annotations`         | `1` or `0`                                                   |
| Hidden activities      | `hidden_activities`          | Comma separated routing names, e.g. `signature-verification` |

The Keycloak client needs to be a public client that allows the Nextcloud origin as web origin
and `https://<your-nextcloud>/*` as redirect URI.

The Relay eSign API must support signing profiles and qualified batch signing. Each signer needs
access to at least one profile of the appropriate type (qualified for personal signing,
advanced for official signing).

## Development

To run eSign locally without the TU Graz API or Keycloak, see the
[standalone ExApp quick start and integrator guide](docs/standalone.md).
For production architecture trade-offs, see
[Nextcloud ExApp vs. standalone Relay API](docs/signing-deployment-options.md).

You need [devenv](https://devenv.sh/) and [direnv](https://direnv.net/), see `just --list`
for all recipes.

```bash
# initialize the Toolkit submodule and install the npm and Composer dependencies
just install

# build the frontend into js/ on changes
just watch

# start the Nextcloud development environment at http://localhost:8084 (admin/admin)
just up

# or open a terminal session with all of the above
just term
```

See [docker/README.md](docker/README.md) for the development environment and the eSign settings
it uses.

### Toolkit source checkout

Git submodules live under `external/`, separate from Composer's `vendor/`. To check out the
pinned Toolkit source before installing with npm directly, run
`git submodule update --init external/toolkit`. npm installs `@dbp-toolkit/nextcloud` and
`@dbp-toolkit/file-handling` from that checkout; the submodule itself is not shipped in releases.
Run `npm ci` again after updating the submodule, then rebuild the frontend.

### Updating the eSign app

```bash
just update-esign-app
```

New activities of the eSign app need to be added to `src/activities.js`.

### Regenerate showcase screenshots

From the development shell, run:

```bash
just screenshots # All activities and dialogs, plus admin settings
just screenshot  # Admin settings only
```

The recipes start the local Nextcloud container and write WebP images to
[`docs/screenshots/`](docs/screenshots/). The showcase covers personal signing, official signing,
and signature verification. It also shows the Nextcloud file and folder pickers, the device upload
and download dialogs, PDF preview, signature placement, annotations, and a simulated personal
signing approval.

Only a local Nextcloud login is needed (`admin` / `admin` by default). The browser uses fictional
files and mocked signing responses; it does not contact Keycloak or create digital signatures.
The admin screenshot fills in example values without saving them.

To capture only the activities and dialogs, run `python3 scripts/screenshots.py --demo-only`
against a running development instance with a built frontend. The script accepts
`SCREENSHOT_URL`, `SCREENSHOT_USER`, and `SCREENSHOT_PASSWORD` overrides. If Nextcloud needs a
database upgrade, run `just upgrade` first.

### Linting and tests

```bash
# PHP (php-cs-fixer, phpstan, psalm), JavaScript (oxlint, prettier) and translation checks
just lint

# Fix linting issues
just fix

# Format all files with the pre-commit hooks
just format

# PHP unit tests
just test

# NixOS VM tests with Nextcloud 32 to 35
just vm-test
```

### Translations

eSign-specific strings use the Nextcloud translation system. `l10n/de.json` is edited by hand,
and `just l10n` checks the strings in `src/`, `lib/` and `templates/` and generates the other
files in `l10n/`. The Toolkit package provides translations for its shared UI.

## Releases

When the tip of `main` passes the test workflow, it updates the unsigned
[continuous prerelease](https://github.com/digital-blueprint/esign-nextcloud/releases/tag/continuous).
The `esign-preview.tar.gz` download URL stays the same across builds. Use that archive, not
the GitHub source archive: it includes the built frontend, so Node.js is not needed on the
server. Previews are not published to the Nextcloud App Store.

From the Nextcloud root (the directory containing `occ`), first move any existing `esign`
checkout out of the apps directory, then run:

```bash
archive=$(mktemp)
curl -fL --retry 3 -o "$archive" \
  "https://github.com/digital-blueprint/esign-nextcloud/releases/download/continuous/esign-preview.tar.gz" &&
  tar -xzf "$archive" -C apps &&
  rm "$archive" &&
  sudo -u www-data php occ app:enable esign
```

Replace `apps` with `custom_apps` if that's your Nextcloud apps directory, and `www-data` with
the user Nextcloud runs as.

The version is in `appinfo/info.xml` (CalVer `YY.M.patch`), it needs a matching section in
`CHANGELOG.md`. Pushing to the `release` branch validates, tests, builds and signs the app and
publishes it to GitHub releases and the Nextcloud App Store
(see [.github/workflows/create_release.yml](.github/workflows/create_release.yml)).

```bash
# Check the release inputs locally
just release-check
```
