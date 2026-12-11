# eSign deployment options: Nextcloud ExApp or standalone Relay API

**Use a Relay-based ExApp when signing is primarily a feature of one university’s Nextcloud. Use a
standalone Relay API when signing is a shared service for several Nextcloud instances or other
systems.** Both deployments can use the same Relay eSign bundle and the same signing engines.
The decision is about where the API runs, how users authenticate, and who operates it—not about
implementing the signing workflows twice.

## What the two deployments look like

```text
Standalone Relay API
Nextcloud eSign UI ── OIDC access token ──► Relay eSign API ──► Signing engines
Other approved clients ──────────────────► Relay eSign API

Relay-based ExApp
Nextcloud eSign UI ── Nextcloud session ──► AppAPI/HaRP ──► Relay eSign ExApp ──► Signing engines
```

A **full signing service in the ExApp** means a Symfony/Relay server with
[`dbp/relay-esign-bundle`](https://github.com/digital-blueprint/relay-esign-bundle) and its required
dependencies. It runs in a container alongside Nextcloud, not in Nextcloud’s PHP process. We would
reuse the bundle’s signing profiles, PDF-AS communication, qualified batches, and callbacks.
We would **not** ship all the unrelated bundles and TU Graz integrations from the middleware
checkout. A standalone Relay deployment can also contain just eSign; “standalone” does not mean
“the full TU Graz middleware” or “hosted by a third party.”

**Current state:** The [development ExApp](standalone.md) is a small backend that signs with
PDF-AS CLI, simulates personal approval, and checks signature integrity locally. It does not run
Relay and is not a drop-in replacement for the production signing service. The comparison below
is with a production Relay-based ExApp, not that prototype.

## What both deployments still need

- **Official university signing:** An approved institutional signer, such as a private PDF-AS
  Web instance, with the university’s signing key, certificate, and profile. An Austrian
  [Amtssignatur](https://digitalaustria.gv.at/wissenswertes/e-government-a-z/amtssignatur.html)
  also needs the appropriate certificate attribute and visible official mark and notice.
  Moving Relay into an ExApp doesn’t require moving the university’s private key.
- **Personal qualified signing:** A qualified trust provider, such as A-Trust for ID Austria,
  and a workflow in which the individual approves the signature. Either deployment can use
  PDF-AS Web’s mobile-signing flow. A hash-only provider integration is a separate connector
  if we need to keep full PDFs on premises. Nextcloud login determines who may use the app;
  it does not replace the individual’s qualified signing credential.
- **Operations and verification:** Certificate renewal, signing audit records, document
  retention rules, and a validation procedure that checks certificate trust and revocation
  as well as document integrity. The prototype’s local verification is an integrity check,
  not a substitute for trust validation.

## Pros and cons

| Consideration                 | Relay as a Nextcloud ExApp                                                                                                                                                                                                                                                                                                   | Standalone Relay API                                                                                                                                                                                                                                 |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Login and permissions**     | One Nextcloud login. Admins can map groups to individual profiles, including a restricted group for institutional sealing. We must build and maintain the AppAPI-to-Relay identity and authorization integration.                                                                                                            | Uses Relay’s existing authentication options, typically OIDC. This supports users and service accounts across clients, but requires issuer, client and scope configuration. Sharing the same identity provider can avoid a second interactive login. |
| **Installation**              | A university installs eSign and registers the backend through [AppAPI/HaRP](https://docs.nextcloud.com/server/stable/admin_manual/exapps_management/AppAPIAndExternalApps.html). AppAPI can deploy the ExApp image, but does not install an entire Compose stack. Separately hosted PDF-AS services still need provisioning. | The API and its services are deployed independently of Nextcloud, which only needs the URL and authentication settings. If the university already runs Relay or has access to a shared signing API, it may have less to install overall.             |
| **Availability and scaling**  | Signing through this backend depends on Nextcloud, AppAPI routing, and the ExApp. Plan and test uploads, proxy limits, and signing callbacks through that stack.                                                                                                                                                             | The signing API can be upgraded and scaled independently. Other clients can continue signing during Nextcloud maintenance, and several consumers can share one deployment.                                                                           |
| **Document and key custody**  | A university can keep PDFs on its own infrastructure and put official keys behind a private signer. Bundling PDF-AS simplifies setup but couples its lifecycle to the ExApp; deploying it separately isolates the keys and upgrades.                                                                                         | A self-hosted Relay API can provide the same custody. A centrally or externally hosted API receives full PDFs in the existing flow, so hosting location, logging and retention need agreement.                                                       |
| **Readiness and maintenance** | Reusing Relay avoids maintaining a second signing API. We still need ExApp packaging, trusted identity mapping, and end-to-end testing of permissions and callbacks.                                                                                                                                                         | Already supported by the eSign UI and Relay bundle. There is no new Nextcloud authentication adapter to maintain, but the independent API, access controls, and OIDC integration remain.                                                             |

## Recommendation

For a university that **needs both workflows in production now**, start with an eSign-only
standalone Relay API and approved signing services. Keep it independent if SAP, other campus
systems, or multiple Nextcloud instances also need to sign.

For a **Nextcloud-only deployment**, build the Relay-based ExApp and initially keep PDF-AS separate.
Prove one official profile first: sign through AppAPI using only the Nextcloud session, verify the
result independently, and confirm that users outside the profile’s group cannot sign. Then prove
qualified approval and cancellation, including that only the initiating user can retrieve the
signed result. Enable each production activity only after those checks pass; never fall back to
the simulation when a provider is unavailable.
