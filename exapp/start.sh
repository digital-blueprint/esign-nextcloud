#!/bin/sh
set -eu
umask 077

# A fresh local-only key is generated unless the integrator explicitly mounts a keystore.
if [ -z "${ESIGN_KEYSTORE:-}" ]; then
	keydir=$(mktemp -d)
	openssl req -x509 -newkey rsa:3072 -nodes -days 30 \
		-subj '/CN=eSign DEVELOPMENT ONLY - NOT QUALIFIED' \
		-addext 'basicConstraints=critical,CA:FALSE' \
		-addext 'keyUsage=critical,digitalSignature' \
		-keyout "$keydir/key.pem" -out "$keydir/cert.pem"
	ESIGN_KEYSTORE="$keydir/dev.p12"
	ESIGN_KEYSTORE_PASSWORD=$(openssl rand -hex 16)
	export ESIGN_KEYSTORE ESIGN_KEYSTORE_PASSWORD
	openssl pkcs12 -export -name esign -inkey "$keydir/key.pem" -in "$keydir/cert.pem" \
		-out "$ESIGN_KEYSTORE" -passout env:ESIGN_KEYSTORE_PASSWORD
	rm "$keydir/key.pem"
else
	: "${ESIGN_KEYSTORE_PASSWORD:?Set the PKCS#12 password}"
	export ESIGN_USE_INTEGRATOR_KEY=true
fi

exec gunicorn --workers 1 --threads 4 --timeout 240 \
	--bind "0.0.0.0:${APP_PORT:-23000}" app:app
