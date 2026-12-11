#!/usr/bin/env python3
"""Exercise the standalone stack through an authenticated browser without mocks."""

import base64
import os
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

from screenshots import APP, sign_in, visit


def main():
    base = os.environ.get("ESIGN_SMOKE_URL", "http://localhost:8086").rstrip("/")
    with sync_playwright() as playwright, TemporaryDirectory() as directory:
        browser = playwright.chromium.launch()
        page = browser.new_page(locale="en", viewport={"width": 1440, "height": 1000})
        sign_in(page, base)
        filename = "sample-2.pdf"
        downloaded = Path(directory, filename)

        for kind in ("official", "qualified"):
            visit(page, base, f"{APP}/{kind}-pdf-upload")
            component = page.locator(f"dbp-{kind}-signature-pdf-upload")
            component.locator("#upload-pdf-button").click()
            picker = page.locator(".file-picker")
            picker.get_by_text("eSign", exact=True).click()
            picker.get_by_text(filename, exact=True).click()
            page.get_by_role("button", name="Choose 1 file", exact=True).click()
            if kind == "official":
                with page.expect_response(
                    lambda response: response.url.endswith("/advancedly-signed-documents")
                ) as signing:
                    component.locator("#start-signing-button").click()
            else:
                component.locator("#start-signing-button").click()
                frame = component.frame_locator("#external-auth external-sign-iframe iframe")
                with page.expect_response(
                    lambda response: "/qualified-batch-signing-results/" in response.url
                ) as signing:
                    frame.get_by_role("button", name="Approve test batch").click()
            response = signing.value
            if not response.ok:
                raise RuntimeError(f"Signing returned {response.status}: {response.text()}")
            result = response.json()
            document = result if kind == "official" else result["documents"][0]
            downloaded.write_bytes(base64.b64decode(document["contentUrl"].split(",", 1)[1]))
            expect(component.locator("#zip-download-button")).to_be_visible()
            if kind == "official":
                component.locator("#zip-download-button").click()
                picker.get_by_text("eSign", exact=True).click()
                with page.expect_response(
                    lambda result: result.request.method == "PUT"
                    and "/dav/files/" in result.url and "-sig" in result.url and result.ok
                ) as save:
                    page.get_by_role("button", name="Save in eSign").click()
                saved = page.request.get(save.value.url)
                assert saved.ok and saved.body() == downloaded.read_bytes(), "WebDAV round trip failed"

            visit(page, base, f"{APP}/signature-verification")
            verifier = page.locator("esign-local-verification")
            verifier.locator("input").set_input_files(downloaded)
            expect(verifier.locator("pre")).to_contain_text("Signature is Valid.")
            expect(verifier.locator("pre")).to_contain_text("DEVELOPMENT ONLY")
            print(f"{kind} signing and verification passed")

        unsigned = Path(__file__).resolve().parents[1] / "docker/sample-files" / filename
        verifier.locator("input").set_input_files(unsigned)
        expect(verifier.locator("pre")).to_contain_text("No digital signatures found.")

        denied_user = os.environ.get("ESIGN_SMOKE_DENIED_USER")
        if denied_user:
            denied = browser.new_page(locale="en")
            os.environ["SCREENSHOT_USER"] = denied_user
            os.environ["SCREENSHOT_PASSWORD"] = os.environ["ESIGN_SMOKE_DENIED_PASSWORD"]
            sign_in(denied, base)
            visit(denied, base, f"{APP}/official-pdf-upload")
            result = denied.evaluate("""async () => {
                const element = document.getElementById('initial-state-esign-config');
                const config = JSON.parse(atob(element.value));
                const headers = {Authorization: `Bearer ${config.sessionAuth.token}`};
                const profiles = await fetch(`${config.entryPointUrl}/esign/profiles?type=advanced`, {headers});
                const sign = await fetch(`${config.entryPointUrl}/esign/advancedly-signed-documents`, {
                    method: 'POST', headers, body: new FormData(),
                });
                return [profiles.status, (await profiles.json())['hydra:member'], sign.status];
            }""")
            assert result == [200, [], 403], result
            print("Non-signer denied")


if __name__ == "__main__":
    main()
