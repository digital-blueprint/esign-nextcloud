#!/bin/sh
########################################################################
# Creates the signature.json and the release archive for the Nextcloud application
# This script runs in a Nextcloud Docker container.
# Only the runtime files listed in release-files.txt are included.
# The frontend needs to be built before (`npm ci && npm run build`).
# Releases are normally signed in CI, see scripts/ci-sign-app.sh
########################################################################

APP_NAME=esign
APP_SOURCE=/var/www/html/custom_apps/${APP_NAME}
APP_DEST=/var/www/deploy/${APP_NAME}
CERT_PATH=/var/www/.nextcloud/certificates
DEPLOYMENT_FILE=${APP_SOURCE}/${APP_NAME}.tar.gz

if [ ! -f "${APP_SOURCE}/js/esign-main.mjs" ]; then
	echo "❌ The frontend is not built, run 'npm ci && npm run build' first."
	exit 1
fi

rm -rf ${APP_DEST} &&
	mkdir ${APP_DEST} &&
	echo "📂 Deployment directory prepared." &&
	grep -v -e '^#' -e '^$' "${APP_SOURCE}/release-files.txt" |
	while IFS= read -r entry; do
		cp -a "${APP_SOURCE}/${entry}" "${APP_DEST}/" || exit 1
	done &&
	find ${APP_DEST} -name '*.map' -delete &&
	rm -f ${APP_DEST}/appinfo/signature.json &&
	echo "✅ Files copied to deployment directory." &&
	if [ "$(find ${APP_DEST} -type l | wc -l)" -gt 0 ]; then
		echo "❌ Error: The following symlinks were found in the deployment directory:"
		find ${APP_DEST} -type l
		echo "Aborting."
		exit 1
	fi &&
	find ${APP_DEST} -type d -empty -delete &&
	echo "🗑️ Empty directories removed." &&
	chown -R www-data:root ${APP_DEST} &&
	su -m -c "./occ integrity:sign-app \
  --privateKey=${CERT_PATH}/${APP_NAME}.key \
  --certificate=${CERT_PATH}/${APP_NAME}.crt --path=${APP_DEST}" www-data &&
	echo "🔐 App signed successfully." &&
	echo "\n🔍 Reviewing files to be included in the archive:\n" &&
	find ${APP_DEST} -type f | sort &&
	echo "\n⏸️ Press Enter to continue with archiving.\n" &&
	read line &&
	tar czf ${DEPLOYMENT_FILE} -C ${APP_DEST}/.. ${APP_NAME} &&
	echo "📦 Archive created: ${APP_NAME}.tar.gz" &&
	echo "\n🔐 Signature for your app archive:\n" &&
	openssl dgst -sha512 -sign ${CERT_PATH}/${APP_NAME}.key ${DEPLOYMENT_FILE} | openssl base64 &&
	echo
