#!/usr/bin/env python3
"""Capture the Nextcloud eSign UI with fictional data and no live signing services."""

import argparse
from base64 import b64encode
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
from tempfile import TemporaryDirectory
import time
from urllib.error import URLError
from urllib.parse import parse_qs, quote, unquote, urlsplit
from urllib.request import urlopen
from xml.sax.saxutils import escape

from playwright.sync_api import BrowserContext, Locator, Page, Route, expect, sync_playwright


ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "docs" / "screenshots"
APP = "/index.php/apps/esign"
DEMO = "/__esign_showcase"
REPORT = "Quarterly-report.pdf"
AGENDA = "Workshop-agenda.pdf"
DOCUMENTS = {
    REPORT: (
        "Quarterly report",
        "Northwind Community Lab | October 2026",
        "Three workshops delivered and 48 participants welcomed.",
        "Next quarter: publish the handbook and open registration.",
    ),
    AGENDA: (
        "Workshop agenda",
        "Northwind Community Lab | 10 November 2026",
        "09:00  Welcome and project updates",
        "10:00  Group session: planning the next workshops",
    ),
}
CAPTURE_STYLE = "#firstrunwizard, .toastify { visibility: hidden !important; }"


def wait_for_nextcloud(base: str) -> None:
    deadline = time.monotonic() + 300
    while time.monotonic() < deadline:
        try:
            with urlopen(f"{base}/status.php", timeout=5) as response:
                status = json.load(response)
            if status.get("installed") and not status.get("maintenance"):
                if status.get("needsDbUpgrade"):
                    raise RuntimeError("Nextcloud needs an upgrade. Run `just upgrade` first.")
                return
        except (URLError, TimeoutError, ValueError):
            pass
        time.sleep(2)
    raise RuntimeError(f"Nextcloud at {base} was not ready within five minutes.")


def visit(page: Page, base: str, path: str) -> None:
    page.goto(f"{base}{path}?forceLanguage=en")


def sign_in(page: Page, base: str) -> None:
    visit(page, base, "/index.php/login")
    page.locator("#user").fill(os.environ.get("SCREENSHOT_USER", "admin"))
    page.locator("#password").fill(os.environ.get("SCREENSHOT_PASSWORD", "admin"))
    page.locator('button[type="submit"], input[type="submit"]').click()
    page.wait_for_url(lambda url: "/login" not in url)


def capture(page: Page) -> bytes:
    page.evaluate("document.fonts.ready")
    page.mouse.move(0, 0)
    return page.screenshot(animations="disabled", style=CAPTURE_STYLE)


def capture_admin(page: Page, base: str) -> bytes:
    visit(page, base, "/index.php/settings/admin/esign")
    expect(page.locator("#esign-activities label").first).to_be_visible()
    for field, example in {
        "entry-point-url": "https://api.example.org",
        "keycloak-url": "https://login.example.org/auth",
        "keycloak-realm": "example",
        "keycloak-client-id": "esign-nextcloud",
        "frame-origins": "https://sign.example.org",
    }.items():
        page.locator(f"#esign-{field}").fill(example)
    for checkbox in page.locator("#esign-enable-annotations, #esign-activities input").all():
        if not checkbox.is_checked():
            page.locator(f'label[for="{checkbox.get_attribute("id")}"]').click()
    page.evaluate("document.activeElement.blur(); window.scrollTo(0, 0)")
    return capture(page)


def demo_pdf(lines: tuple[str, ...]) -> bytes:
    """Make a one-page PDF with a matching title and a visible demo label."""
    stream = b"".join(
        f"BT /F1 {size} Tf 54 {y} Td ({text}) Tj ET\n".encode("ascii")
        for (size, y), text in zip(
            [(26, 757), (13, 724), (12, 668), (12, 640), (12, 597)],
            (*lines, "Fictional data - for demonstration only"),
            strict=True,
        )
    )
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R "
        b"/Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"endstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    pdf = bytearray(b"%PDF-1.4\n")
    offsets = []
    for number, body in enumerate(objects, 1):
        offsets.append(len(pdf))
        pdf += f"{number} 0 obj\n".encode() + body + b"\nendobj\n"
    xref = len(pdf)
    pdf += b"xref\n0 6\n0000000000 65535 f \n"
    pdf += b"".join(f"{offset:010} 00000 n \n".encode() for offset in offsets)
    pdf += f"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    return bytes(pdf)


def dav_listing(root: str, directory: str, documents: dict[str, bytes]) -> str:
    entries = {
        "": ("/", "/Projects/", "/Signed documents/"),
        "Projects": ("/Projects/", *(f"/Projects/{name}" for name in documents)),
        "Signed documents": ("/Signed documents/",),
    }[directory]
    responses = []
    for path in entries:
        name = path.strip("/").split("/")[-1]
        is_folder = path.endswith("/")
        properties = (
            "<d:resourcetype><d:collection/></d:resourcetype>"
            if is_folder
            else f"<d:resourcetype/><d:getcontenttype>application/pdf</d:getcontenttype>"
            f"<d:getcontentlength>{len(documents[name])}</d:getcontentlength>"
        )
        responses.append(f"""
          <d:response><d:href>{escape(root + quote(path))}</d:href>
            <d:propstat><d:prop>{properties}
              <d:getlastmodified>Tue, 10 Nov 2026 10:00:00 GMT</d:getlastmodified>
              <d:getetag>"showcase"</d:getetag><oc:permissions>RGDNVCKW</oc:permissions>
            </d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>
          </d:response>""")
    return (
        '<d:multistatus xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns">'
        + "".join(responses)
        + "</d:multistatus>"
    )


SIGNING_FRAME = """<!doctype html>
<html lang="en"><meta charset="utf-8"><title>Demo signature approval</title>
<main style="max-width:32rem;margin:3rem auto;padding:1.5rem;font:1rem system-ui;
             color:#172b44;background:#f1f6fc;border-radius:12px">
  <strong>DEMONSTRATION ONLY</strong>
  <h1>Approve a demo signature</h1>
  <p>Quarterly-report.pdf</p>
  <p>This mock signing service does not use an identity or create a digital signature.</p>
  <button type="button" style="background:#185a8c;color:white;border:0;
    padding:.6rem .9rem;border-radius:6px;font:inherit;cursor:pointer">Approve demo signature</button>
</main><script src="./approve.js"></script></html>"""
SIGNING_APPROVAL = """document.querySelector('button').addEventListener('click', () => {
    parent.postMessage({type: 'pdf-as-callback', code: 'demo'}, location.origin);
});"""
SIGNATURE_PREVIEW = """<svg xmlns="http://www.w3.org/2000/svg" width="520" height="180">
  <rect width="100%" height="100%" fill="white"/>
  <g fill="#222" font-family="sans-serif" font-size="30">
    <text x="20" y="55">Demo signature</text>
    <text x="20" y="105">Alex Example</text>
    <text x="20" y="155">Fictional data</text>
  </g>
</svg>"""


def demo_routing(context: BrowserContext, base: str) -> None:
    origin = urlsplit(base)
    documents = {name: demo_pdf(lines) for name, lines in DOCUMENTS.items()}
    sample = documents[REPORT]
    document = {
        "@type": "http://schema.org/MediaObject",
        "contentSize": len(sample),
        "contentUrl": "data:application/pdf;base64," + b64encode(sample).decode(),
    }

    def route_demo(route: Route) -> None:
        url = urlsplit(route.request.url)
        method = route.request.method
        if (url.scheme, url.netloc) != (origin.scheme, origin.netloc):
            route.abort()
            return
        path = url.path
        if path.startswith(f"{APP}/") and route.request.resource_type == "document":
            response = route.fetch(max_redirects=0)
            # Change only the browser's copy of the initial state. This works regardless of
            # the instance's real credentials, annotation setting, or hidden activities.
            config = b64encode(json.dumps({
                "lang": "en",
                "entryPointUrl": f"{base}{DEMO}",
                "configured": True,
                "keycloak": None,
                "enableAnnotations": True,
                "hiddenActivities": [],
            }).encode()).decode()
            html, replacements = re.subn(
                r'(id="initial-state-esign-config" value=")[^"]*',
                rf"\g<1>{config}",
                response.text(),
                count=1,
            )
            if not replacements:
                route.fulfill(response=response)
                return
            route.fulfill(response=response, body=html)
        elif path == f"{DEMO}/esign/advancedly-signed-documents" and method == "POST":
            route.fulfill(status=201, json=document)
        elif path == f"{DEMO}/esign/profiles" and method == "GET":
            profile_type = parse_qs(url.query).get("type", [""])[0]
            kind = {"advanced": "official", "qualified": "qualified"}.get(profile_type)
            profiles = [] if kind is None else [{
                "identifier": kind,
                "displayNameEn": f"Demo {kind} profile",
                "displayNameDe": f"Demo-Profil ({kind})",
                "language": "en",
                "invisible": False,
                "allowAnnotations": True,
                "allowManualPositioning": True,
            }]
            route.fulfill(json={"hydra:member": profiles})
        elif path in (
            f"{DEMO}/esign/preview/official",
            f"{DEMO}/esign/preview/qualified",
        ) and method in ("GET", "POST"):
            route.fulfill(content_type="image/svg+xml", body=SIGNATURE_PREVIEW)
        elif path == f"{DEMO}/esign/qualified-batch-signing-requests" and method == "POST":
            route.fulfill(status=201, json={
                "identifier": "demo",
                "url": f"{base}{DEMO}/sign",
            })
        elif path == f"{DEMO}/esign/qualified-batch-signing-results/demo" and method == "GET":
            route.fulfill(json={"documents": [document]})
        elif path == f"{DEMO}/sign" and method == "GET":
            route.fulfill(content_type="text/html", body=SIGNING_FRAME)
        elif path == f"{DEMO}/approve.js" and method == "GET":
            route.fulfill(content_type="text/javascript", body=SIGNING_APPROVAL)
        elif path.startswith("/remote.php/dav/files/"):
            match = re.fullmatch(r"(/remote\.php/dav/files/[^/]+)(/.*)?", path)
            if not match:
                route.abort()
                return
            root, suffix = match.groups()
            relative = unquote(suffix or "").strip("/")
            filename = relative.removeprefix("Projects/")
            if method == "PROPFIND" and relative in ("", "Projects", "Signed documents"):
                route.fulfill(
                    status=207,
                    content_type="application/xml",
                    body=dav_listing(root, relative, documents),
                )
            elif method == "GET" and relative.startswith("Projects/") and filename in documents:
                route.fulfill(content_type="application/pdf", body=documents[filename])
            else:
                # Never expose the user's real file listing or write to their storage.
                route.fulfill(status=404)
        elif path.startswith(DEMO):
            route.fulfill(status=404)
        else:
            route.continue_()

    context.route("**/*", route_demo)


def modal(host: Locator, selector: str) -> Locator:
    dialog = host.locator(f"{selector} dialog[open]")
    expect(dialog).to_be_visible()
    return dialog


def close_modal(dialog: Locator) -> None:
    dialog.locator(".modal-close").click()
    expect(dialog).to_be_hidden()


def capture_activity(page: Page, base: str, kind: str, shots: dict[str, bytes]) -> None:
    page.clock.set_fixed_time(datetime(2026, 11, 17, 12, tzinfo=timezone.utc))
    visit(page, base, f"{APP}/{kind}-pdf-upload")
    activity = page.locator(f"dbp-{kind}-signature-pdf-upload")
    activity.wait_for(state="attached")
    page.locator("dbp-esign-nextcloud-shell").evaluate("""shell => {
        shell.sendSetPropertyEvent('auth', {
            'login-status': 'logged-in',
            token: 'demo-token-not-valid',
            'user-full-name': 'Alex Example',
            'user-id': 'alex-demo',
            person: {roles: ['ROLE_SCOPE_QUALIFIED-SIGNATURE', 'ROLE_SCOPE_OFFICIAL-SIGNATURE']},
        }, true);
    }""")
    upload = activity.locator("#upload-pdf-button")

    if kind == "qualified":
        upload.click()
        page.get_by_role("button", name="Upload from device", exact=True).click()
        device = modal(activity.locator("#file-source"), "#modal-picker")
        shots["upload-from-device"] = capture(page)
        close_modal(device)

    upload.click()
    picker = page.locator(".file-picker")
    picker.get_by_text("Projects", exact=True).click()
    picker.get_by_text(REPORT, exact=True).click()
    choose = page.get_by_role("button", name="Choose 1 file", exact=True)
    expect(choose).to_be_enabled()
    if kind == "qualified":
        shots["file-picker"] = capture(page)
    choose.click()

    row = activity.locator("#table-queued-files .tabulator-row").filter(has_text=REPORT)
    expect(row).to_be_visible()
    shots[kind] = capture(page)

    row.locator("dbp-esign-preview-button button").click()
    preview = modal(activity, "#pdf-preview")
    preview_content = activity.locator("#pdf-preview dbp-pdf-preview")
    expect(preview_content.locator("#page-loader")).to_be_hidden()
    expect(preview_content.locator("#pdf-canvas")).to_be_visible()
    if kind == "qualified":
        shots["pdf-preview"] = capture(page)
    close_modal(preview)

    row.locator("dbp-esign-positioning-switch label").click()
    placement = modal(activity, "#pdf-preview")
    expect(preview_content.locator("#page-loader")).to_be_hidden()
    expect(preview_content.locator("#save-signature-button")).to_be_visible()
    canvas = preview_content.locator(".upper-canvas")
    expect(canvas).to_be_visible()
    box = canvas.bounding_box()
    if box is None:
        raise RuntimeError("The signature placement canvas was not visible.")
    # Drag the signature placeholder below the report text before capturing.
    page.mouse.move(box["x"] + 75, box["y"] + 50)
    page.mouse.down()
    page.mouse.move(box["x"] + 125, box["y"] + 410, steps=8)
    page.mouse.up()
    shots[f"{kind}-signature-placement"] = capture(page)
    preview_content.locator("#save-signature-button").click()
    expect(placement).to_be_hidden()

    row.locator("dbp-esign-annotations-button button").click()
    annotation = modal(activity, "#annotation-view")
    fields = activity.locator("#annotation-view dbp-pdf-annotation-view")
    fields.get_by_role("button", name="annotation-button-title", exact=True).click()
    fields.locator("#additional-select").select_option(label="Reference number")
    fields.locator(".annotation-text-input").fill("DEMO-2026-0042")
    if kind == "qualified":
        shots["pdf-annotations"] = capture(page)
    fields.locator(".save-all-button").click()
    expect(annotation).to_be_hidden()

    activity.locator("#start-signing-button").click()
    if kind == "qualified":
        signing = modal(activity, "#external-auth")
        frame = activity.frame_locator("#external-auth external-sign-iframe iframe")
        approve = frame.get_by_role("button", name="Approve demo signature")
        expect(approve).to_be_visible()
        shots["qualified-signing-dialog"] = capture(page)
        # Simulate the demo iframe completing; there is no real signing service.
        approve.click()
        expect(signing).to_be_hidden()

    save = activity.locator("#zip-download-button")
    expect(save).to_be_visible()
    if kind == "official":
        shots["official-signing-result"] = capture(page)
        save.click()
        picker.get_by_text("Signed documents", exact=True).click()
        expect(page.get_by_role("button", name="Save in Signed documents")).to_be_enabled()
        shots["save-folder-picker"] = capture(page)
        page.get_by_role("button", name="Download instead", exact=True).click()
        modal(activity.locator("#file-sink"), "#modal-picker")
        shots["download-instead"] = capture(page)


def capture_demo(context: BrowserContext, base: str) -> dict[str, bytes]:
    demo_routing(context, base)
    shots = {}
    for kind in ("qualified", "official"):
        page = context.new_page()
        try:
            capture_activity(page, base, kind, shots)
        finally:
            page.close()
    page = context.new_page()
    try:
        visit(page, base, f"{APP}/signature-verification")
        expect(page.locator("dbp-signature-verification a")).to_be_visible()
        shots["verification"] = capture(page)
    finally:
        page.close()
    return shots


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--admin-only", action="store_true", help="Only capture Nextcloud admin settings")
    modes.add_argument("--demo-only", action="store_true", help="Only capture the activities and dialogs")
    args = parser.parse_args()
    cwebp = shutil.which("cwebp")
    if not cwebp:
        raise RuntimeError("cwebp is required. Run `just screenshots` in the devenv shell.")

    base = os.environ.get("SCREENSHOT_URL", "http://localhost:8084").rstrip("/")
    wait_for_nextcloud(base)
    shots = {}
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        context = browser.new_context(
            viewport={"width": 1440, "height": 1120},
            locale="en-US",
            color_scheme="light",
            timezone_id="UTC",
            reduced_motion="reduce",
            service_workers="block",
            extra_http_headers={"Accept-Language": "en"},
        )
        page = context.new_page()
        sign_in(page, base)
        if not args.demo_only:
            page.set_viewport_size({"width": 1440, "height": 1440})
            shots["admin"] = capture_admin(page, base)
        page.close()
        if not args.admin_only:
            shots.update(capture_demo(context, base))
        browser.close()

    OUTPUT.mkdir(parents=True, exist_ok=True)
    # Stage all conversions before replacing any existing screenshots.
    with TemporaryDirectory(dir=OUTPUT) as directory:
        stage = Path(directory)
        png = stage / "capture.png"
        for name, image in shots.items():
            png.write_bytes(image)
            subprocess.run(
                [cwebp, "-quiet", "-lossless", str(png), "-o", str(stage / f"{name}.webp")],
                check=True,
            )
        for name in shots:
            destination = OUTPUT / f"{name}.webp"
            (stage / destination.name).replace(destination)
            print(f"Updated {destination.relative_to(ROOT)}")


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as error:
        raise SystemExit(str(error)) from error
