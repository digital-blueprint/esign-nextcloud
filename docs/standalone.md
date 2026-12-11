# Standalone eSign for Nextcloud

Run the eSign UI with a self-hosted signing and verification backend, without the TU Graz
middleware API, a separate Keycloak login, or a hosted verification service. The backend is
registered with Nextcloud AppAPI as the `esign_backend` ExApp. It runs the EGIZ PDF-AS CLI and
Poppler locally; no PDF-AS web server or SOAP endpoint is exposed.

**This is a development and integration setup.** Local signing produces a real cryptographic
PAdES signature, but the generated self-signed key provides no public trust. Personal batch
approval is a simulation, not ID Austria or a qualified signature. Verification checks signature
integrity only; it does not establish certificate trust, revocation status, or legal validity.

## Local quick start

Requirements: Docker with Compose v2, Python 3, curl, and the frontend build prerequisites from
the [project README](../README.md). Internet access is needed to fetch dependencies at build
time, not to submit, sign, or verify documents at runtime.

From the checkout:

```sh
just install
npm run build
sh docker/standalone.sh up
```

Open <http://localhost:8086/index.php/apps/esign/> and log in with `admin` / `admin`. The
instance is bound to loopback only. The script registers HaRP and the ExApp, creates the
`esign-signers` group, and adds the local admin. This stack has its own containers and Nextcloud
volume and does not touch the existing TU Graz development instance at port 8084.

1. Open **Local certificate signing**, select `eSign/sample.pdf` from Nextcloud, sign with the local
   profile, and save the result to a Nextcloud folder of your choice.
2. Download the result and select it under **Signature verification**. The report should show
   `Signature is Valid` and the development certificate. Checking the unsigned original should
   report no signatures.
3. Open **Personal signing (simulation)**, queue sample PDFs, and click **Approve test batch**
   in the approval frame. Save the results. This uses the same development key, not a personal key.
4. Sign in as a separate Nextcloud user outside `esign-signers`. Verification is available, but
   the signing activities must offer no signing profiles.

`sh docker/standalone.sh logs` shows the service logs. `sh docker/standalone.sh down` stops the
stack and preserves the Nextcloud volume. The first run creates `docker/.standalone.env` (ignored
by Git) with three independent secrets; keep it with the matching dev volume. Set `ESIGN_DEV_PORT`
before the first run if port 8086 is taken. Running `up` again also rebuilds the backend if needed.
Run `npm run build` (or `just watch`) after changing frontend code.

The browser smoke test uses Playwright with Chromium and does not mock signing:

```sh
python3 scripts/standalone-smoke.py
```

For the permission check, create a Nextcloud account outside `esign-signers` and set
`ESIGN_SMOKE_DENIED_USER` and `ESIGN_SMOKE_DENIED_PASSWORD` before running the test.

## Install alongside an existing Nextcloud

Use Nextcloud 35 with AppAPI and HaRP for this recipe. The existing eSign PHP app is installed
normally; it must include the standalone support from this checkout. This example uses
**manual-install**: you own the Docker container lifecycle, and AppAPI provides registration and
authenticated routing. No Docker socket needs to be mounted into HaRP or the ExApp.

1. Set up [HaRP and your reverse proxy](https://docs.nextcloud.com/server/stable/admin_manual/exapps_management/AppAPIAndExternalApps.html#harp).
   Forward `/exapps/` to HaRP without removing the prefix. Use TLS outside local development.
   HaRP must reach Nextcloud, and Nextcloud must be able to reach its own `/exapps/` URL from
   the server. Preserve request bodies and the `Authorization` header on the route.
2. Generate independent random secrets (e.g. `openssl rand -hex 32` three times): the HaRP key,
   `APP_SECRET` for the ExApp registration, and `ESIGN_STANDALONE_SECRET` for Nextcloud session
   grants. Put them in your deployment's secret store. Do not publish them or log request headers.
3. Build and start the backend with `docker build -t esign-backend ./exapp`, then run the image
   on a private network with the hostname/alias `esign_backend`. Pass `APP_SECRET` and
   `ESIGN_STANDALONE_SECRET`; port `23000` is the default. For example, with those variables
   exported and the private Docker network already created:

    ```sh
    docker run -d --name esign_backend --restart unless-stopped --network YOUR_DOCKER_NETWORK \
      --cap-drop ALL --security-opt no-new-privileges --memory 1536m --pids-limit 256 \
      -e APP_SECRET -e ESIGN_STANDALONE_SECRET esign-backend
    ```

    Run an FRP client using
    [`docker/standalone.frpc.sh`](../docker/standalone.frpc.sh) as a template. It needs HaRP's
    client TLS files (`client.crt`, `client.key`, `ca.crt` in `/certs/frp`), `ESIGN_HARP_KEY`,
    and private access to the ExApp and HaRP's FRP port. Keep port `23000` private and unused
    by other ExApps on that HaRP instance. If Nextcloud is under a URL prefix such
    as `/cloud`, route `/cloud/exapps/` to HaRP as documented by Nextcloud and set
    `ESIGN_PROXY_PATH=/cloud/exapps/esign_backend` for the simulation redirect.

4. Run the following as the Nextcloud service user, with the placeholders and paths adapted to
   your installation. The `occ` executable may be `php occ` in your deployment:

    ```sh
    occ app:enable app_api
    occ app_api:daemon:register esign_harp "eSign HaRP" manual-install http harp:8780 \
     https://cloud.example.org --net YOUR_DOCKER_NETWORK --harp \
      --harp_frp_address harp:8782 --harp_shared_key "$HARP_KEY"
    info=$(jq --arg secret "$APP_SECRET" '.secret = $secret' exapp/info.json)
    occ app_api:app:register esign_backend esign_harp --json-info "$info" --wait-finish
    occ group:add esign-signers
    occ group:adduser esign-signers YOUR_NEXTCLOUD_USER
    occ config:system:set esign_standalone_secret --value="$ESIGN_STANDALONE_SECRET"
    occ config:system:set esign_standalone --type=boolean --value=true
    ```

    `exapp/info.json` registers only the required user routes. Leave `esign_standalone` off to
    keep the normal Relay/Keycloak mode. To turn it back off, run
    `occ config:system:set esign_standalone --type=boolean --value=false`.

5. Log in through Nextcloud and run the checks in the quick start. The PHP app issues a
   one-hour grant based on current `esign-signers` membership; reload eSign after a group change
   or expiry. Existing grants expire within an hour, and still require an authenticated
   Nextcloud session belonging to that user.

### Signing options and production considerations

- The default standalone profile uses an invisible signature and does not support positioning
  or annotations. It is not a replacement for the TU Graz profile catalog. The backend accepts
  PDFs up to 8 MiB each and batches of at most three. Batches are held in one worker's memory,
  cannot be retrieved by other users, and expire after ten minutes or a backend restart.
- To supply a test PKCS#12 certificate, mount it read-only (readable by UID 10001), set
  `ESIGN_KEYSTORE` to its container path and set `ESIGN_KEYSTORE_PASSWORD`. `ESIGN_KEY_ALIAS`
  defaults to `esign`; use `ESIGN_PDFAS_CONFIG` to point at a custom PDF-AS configuration.
  `ESIGN_SIMULATE_PERSONAL=true` is only for the generated development key and is off by default.
  If you leave it off, hide `qualified-pdf-upload` in eSign's admin settings.
- Review the upstream PDF-AS and bundled crypto-provider licensing before using or redistributing
  a built image. The upstream IAIK CMS library prints a restricted-use notice. Do not assume that
  the public download grants unrestricted use or redistribution.
- Before production use, review authorization, audit logging, rate limits, key custody, and the
  legal requirements for your signatures. A real Amtssignatur requires an appropriate
  certificate and configuration. A real remote qualified-signing flow needs a qualified trust
  provider; do not promote the simulation. For public-trust verification, use a validator with
  maintained trust lists and revocation information.

### Troubleshooting

- **404 / 503 from `/exapps/`:** check `occ app_api:app:list`, the reverse-proxy rule, and the
  FRP client's logs. Only Nextcloud's proxy should be public.
- **401:** make sure the AppAPI secret matches the registered backend and the standalone secret
  is identical in Nextcloud and the container. Reload eSign to renew the browser grant.
- **No profiles / 403:** add the user to `esign-signers` and reload. The simulation profile is
  only available when explicitly enabled.
- **422 from signing:** try with the supplied sample PDF and the generated development key,
  then check your PDF-AS config, keystore readability, alias and password.
