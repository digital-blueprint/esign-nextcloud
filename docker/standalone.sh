#!/bin/sh
set -eu
cd "$(dirname "$0")"

env_file=.standalone.env
if [ ! -f "$env_file" ]; then
	umask 077
	python3 -c 'import secrets
for name in ("ESIGN_HARP_KEY", "ESIGN_APP_SECRET", "ESIGN_STANDALONE_SECRET"):
    print(f"{name}={secrets.token_hex(32)}")' >"$env_file"
fi
set -a
. "./$env_file"
set +a

compose() {
	docker compose --env-file "$env_file" -f standalone.compose.yml "$@"
}
occ() {
	compose exec -T -u www-data app php occ "$@"
}

case "${1:-up}" in
up)
	if [ ! -f ../js/esign-main.mjs ]; then
		echo 'Build the frontend first: just install && npm run build' >&2
		exit 1
	fi
	compose up -d --build
	port=${ESIGN_DEV_PORT:-8086}
	url="http://localhost:$port"
	for attempt in $(seq 1 120); do
		if curl -fsS "$url/status.php" 2>/dev/null | grep -q '"installed":true' &&
			compose exec -T esign_backend curl -fsS http://127.0.0.1:23000/heartbeat >/dev/null 2>&1; then
			break
		fi
		if [ "$attempt" = 120 ]; then
			echo 'Nextcloud or the ExApp failed to start; inspect standalone.sh logs.' >&2
			exit 1
		fi
		sleep 1
	done
	occ app:enable app_api
	if ! occ group:info esign-signers >/dev/null 2>&1; then
		occ group:add esign-signers
	fi
	occ group:adduser esign-signers admin
	occ config:system:set esign_standalone_secret --value="$ESIGN_STANDALONE_SECRET" --quiet
	if ! occ app_api:daemon:list | grep -q 'esign_harp'; then
		occ app_api:daemon:register esign_harp 'eSign HaRP (Compose)' manual-install http harp:8780 \
			http://proxy --net nextcloud-esign-standalone_default --harp \
			--harp_frp_address harp:8782 --harp_shared_key "$ESIGN_HARP_KEY" --set-default
	fi
	if ! occ app_api:app:list | grep -q 'esign_backend'; then
		info=$(python3 -c 'import json, os
with open("../exapp/info.json") as f:
    metadata = json.load(f)
metadata["secret"] = os.environ["ESIGN_APP_SECRET"]
print(json.dumps(metadata))')
		occ app_api:app:register esign_backend esign_harp --json-info "$info" --wait-finish
	fi
	if ! occ app_api:app:list | grep -q '^esign_backend .*\[enabled\]'; then
		echo 'eSign ExApp is not enabled; check AppAPI and HaRP logs.' >&2
		exit 1
	fi
	occ config:system:set esign_standalone --type=boolean --value=true
	echo "Open $url/index.php/apps/esign/ (admin/admin; local development only)."
	;;
down | logs | ps)
	compose "$@"
	;;
occ)
	shift
	occ "$@"
	;;
*)
	echo 'Usage: sh docker/standalone.sh [up|down|logs|ps|occ …]' >&2
	exit 2
	;;
esac
