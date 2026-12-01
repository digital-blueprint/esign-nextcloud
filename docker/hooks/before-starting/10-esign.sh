#!/bin/sh
########################################################################
# Enables the eSign app and applies the ESIGN_* settings from the environment.
# Runs as www-data on every start of the container, see
# https://github.com/nextcloud/docker#auto-configuration-via-hook-folders
########################################################################
set -eu

cd /var/www/html

if [ ! -f custom_apps/esign/js/esign-main.mjs ]; then
	echo "⚠️ The eSign frontend is not built yet, run 'npm install && npm run build' (or 'just watch') in the app directory."
fi

php occ app:enable esign

# Skip the first run wizard of the development instance
php occ app:disable firstrunwizard >/dev/null 2>&1 || true

set_config() {
	if [ -n "$2" ]; then
		php occ config:app:set esign "$1" --value="$2" >/dev/null
		echo "⚙️ esign $1 = $2"
	fi
}

set_config entry_point_url "${ESIGN_ENTRY_POINT_URL:-}"
set_config keycloak_url "${ESIGN_KEYCLOAK_URL:-}"
set_config keycloak_realm "${ESIGN_KEYCLOAK_REALM:-}"
set_config keycloak_client_id "${ESIGN_KEYCLOAK_CLIENT_ID:-}"
set_config frame_origins "${ESIGN_FRAME_ORIGINS:-}"

# Some sample files to test the file picker
if [ ! -d data/admin/files/eSign ]; then
	mkdir -p data/admin/files/eSign
	if [ -d custom_apps/esign/docker/sample-files ]; then
		cp custom_apps/esign/docker/sample-files/* data/admin/files/eSign/
	fi
	php occ files:scan --path=admin/files/eSign >/dev/null
fi
