# Use `just <recipe>` to run a recipe
# https://just.systems/man/en/

import ".shared/common.just"

# By default, run the `--list` command
default:
    @just --list

# Variables

transferDir := `if [ -d "$HOME/NextcloudPrivate/Transfer" ]; then echo "$HOME/NextcloudPrivate/Transfer"; else echo "$HOME/Nextcloud/Transfer"; fi`
projectName := 'esign-nextcloud'

# Open a terminal with the project session
[group('dev')]
term-run:
    zellij --layout term.kdl attach {{ projectName }} -c

# Kill the project session
[group('dev')]
term-kill:
    -zellij delete-session {{ projectName }} -f

# Kill and run a terminal with the project session
[group('dev')]
term: term-kill term-run

# Install the npm and composer dependencies
[group('dev')]
install:
    git submodule update --init -- external/toolkit
    npm install
    composer install

# Build the frontend into js/
[group('dev')]
build:
    npm run build

# Rebuild the frontend into js/ on changes
[group('dev')]
watch:
    npm run watch

# Start the Nextcloud development environment in the background (http://localhost:8084)
[group('dev')]
up:
    just --justfile docker/justfile up

# Run pending Nextcloud database/app migrations in the local Docker instance
[group('dev')]
upgrade:
    just --justfile docker/justfile upgrade

# Show whether the local Nextcloud instance needs an upgrade
[group('dev')]
upgrade-status:
    just --justfile docker/justfile upgrade-status

# Regenerate all eSign documentation screenshots with fictional data
[group('dev')]
screenshots: build
    docker compose -f docker/docker-compose.yml up -d app
    python3 scripts/screenshots.py

# Regenerate only the admin settings screenshot
[group('dev')]
screenshot: build
    docker compose -f docker/docker-compose.yml up -d app
    python3 scripts/screenshots.py --admin-only

# Open the app in the local Docker instance
[group('dev')]
open-browser:
    just --justfile docker/justfile open-browser-app

# Update the eSign app to the newest npm release
[group('dev')]
update-esign-app:
    npm update @digital-blueprint/esign-app
    npm ls @digital-blueprint/esign-app

# Run the PHP unit tests
[group('test')]
test:
    composer run test

# Run the GitHub Actions test workflow locally with act
[group('test')]
github-run-test:
    nix-shell -p act --run "act -W .github/workflows/test.yml"

# Run tests for multiple versions of Nextcloud
[group('test')]
vm-test args='':
    nix build -L .#nixosTests.nextcloud-esign {{ args }}

# Interactive NixOS test driver session for the combined Nextcloud versions test
[group('test')]
vm-test-interactive args='':
    if nix build -L .#nixosTests.nextcloud-esign.driverInteractive {{ args }}; then \
        echo "Built driverInteractive attribute"; \
    elif nix build -L .#nixosTests.nextcloud-esign.driver {{ args }}; then \
        echo "driverInteractive missing; using driver attribute"; \
    else \
        echo "Failed to build either driverInteractive or driver attribute"; \
        exit 1; \
    fi
    ./result/bin/nixos-test-driver

# Run all linters (PHP, JavaScript and translations)
[group('linter')]
lint:
    composer run lint
    npm run check
    node scripts/l10n.mjs --check

# Fix PHP and JavaScript linting issues
[group('linter')]
fix:
    composer run cs:fix
    npm run fix

# Check the translations and generate the l10n files from l10n/de.json
[group('l10n')]
l10n:
    node scripts/l10n.mjs

# Check that all strings are translated and the l10n files are up to date
[group('l10n')]
l10n-check:
    node scripts/l10n.mjs --check

# Validate release metadata and runtime inputs without signing credentials
[group('release')]
release-check: build
    python3 -m unittest discover -s tests/release
    python3 scripts/check-release.py --require-build

# Sign the app locally in the Docker environment (needs docker/nextcloud/certificates/esign.{key,crt})
[group('release')]
sign-app: build
    just --justfile docker/justfile sign-app

# Apply the patch to the project repository
[group('patch')]
git-apply-patch:
    git apply {{ transferDir }}/{{ projectName }}.patch

# Create a patch from the staged changes in the project repository
[group('patch')]
@git-create-patch:
    echo "transferDir: {{ transferDir }}"
    git diff --no-ext-diff --staged --binary > {{ transferDir }}/{{ projectName }}.patch
    ls -l1t {{ transferDir }}/ | head -2
