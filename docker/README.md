# Nextcloud Development Environment

## Installation / Running

Build the frontend first, the app directory is mounted into the container:

```bash
# in the app root directory
git submodule update --init external/toolkit
npm install
npm run build # or "npm run watch" while developing
```

Then start Nextcloud:

```bash
docker compose up
```

Afterward you should be able to open <http://localhost:8084/index.php/apps/esign/> (admin/admin).
Some sample PDF documents are put into the `eSign` folder of the admin user.

## eSign settings

The `ESIGN_*` environment variables in `docker-compose.yml` are applied on every start
(by `hooks/before-starting/10-esign.sh`). The defaults point to the TU Graz development
environment. To use other values, put them into a `docker/.env` file, for example:

```bash
ESIGN_ENTRY_POINT_URL=http://127.0.0.1:8000
ESIGN_KEYCLOAK_URL=https://auth-dev.tugraz.at/auth
ESIGN_KEYCLOAK_REALM=tugraz-vpu
ESIGN_KEYCLOAK_CLIENT_ID=my-client
ESIGN_FRAME_ORIGINS=https://service.a-trust.at
```

The Keycloak client needs to allow `http://localhost:8084` as web origin and
`http://localhost:8084/*` as redirect URI for the login to work.

The settings can also be changed in the admin settings at
<http://localhost:8084/index.php/settings/admin/esign>, but the environment variables
will overwrite them on the next start.

## Check nextcloud.log

For debugging, you can show the `nextcloud.log`:

```bash
just show-log
```

There also is a [logging web interface](http://localhost:8084/index.php/settings/admin/logging).

## Tip

In case something is broken try to reset the container:

```bash
just build reset
```
