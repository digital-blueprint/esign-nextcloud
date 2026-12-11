"""Relay-compatible backend for the Nextcloud standalone development integration."""

import base64
import hmac
import json
import os
import secrets
import subprocess
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock

from flask import Flask, Response, abort, jsonify, request, send_file
from werkzeug.exceptions import HTTPException

app = Flask(__name__, static_folder=None)
MAX_PDF = 8 * 1024 * 1024
app.config["MAX_CONTENT_LENGTH"] = 25 * 1024 * 1024
APP_ID = "esign_backend"
APP_SECRET = os.environ["APP_SECRET"].encode()
GRANT_SECRET = os.environ["ESIGN_STANDALONE_SECRET"].encode()
if min(len(APP_SECRET), len(GRANT_SECRET)) < 32:
    raise RuntimeError("Set independent AppAPI and standalone secrets of at least 32 characters")

PROXY_PATH = os.getenv("ESIGN_PROXY_PATH", "/exapps/esign_backend").rstrip("/")
SIMULATE = os.getenv("ESIGN_SIMULATE_PERSONAL", "false") == "true"
if SIMULATE and os.getenv("ESIGN_USE_INTEGRATOR_KEY") == "true":
    raise RuntimeError("Do not use an integrator key for simulated personal signing")

PROFILES = {
    "advanced": ("local-advanced", "Local signing", "Lokal signieren"),
    "qualified": ("local-simulation", "Simulation — not qualified", "Simulation — nicht qualifiziert"),
}
batch_lock = Lock()
batches = {}


@app.errorhandler(HTTPException)
def error_response(error):
    return jsonify(title=error.name, detail=error.description), error.code


@app.after_request
def response_headers(response):
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


def appapi_user(required=True):
    try:
        raw = base64.b64decode(request.headers.get("Authorization-App-Api", ""), validate=True)
        user, secret = raw.split(b":", 1)
        if request.headers.get("Ex-App-Id") == APP_ID and hmac.compare_digest(secret, APP_SECRET):
            if user or not required:
                return user.decode()
    except (ValueError, UnicodeError):
        pass
    abort(401, "Nextcloud AppAPI authentication required")


def authorize(signing=False):
    uid = appapi_user()
    scheme, _, token = request.headers.get("Authorization", "").partition(" ")
    try:
        payload, mac = token.encode("ascii").split(b".", 1)
        if scheme == "Bearer" and hmac.compare_digest(
            mac, hmac.digest(GRANT_SECRET, payload, "sha256").hex().encode()
        ):
            grant = json.loads(base64.b64decode(payload, validate=True))
            if grant["uid"] == uid and grant["exp"] > time.time():
                if signing and grant["sign"] is not True:
                    abort(403, "Signing requires membership in esign-signers")
                return grant
    except (ValueError, KeyError, TypeError):
        pass
    abort(401, "Reload eSign to obtain a fresh Nextcloud session grant")


@app.get("/heartbeat")
def heartbeat():
    return jsonify(status="ok")


@app.put("/enabled")
def enabled():
    appapi_user(required=False)
    return jsonify()


@app.get("/esign/profiles")
def profiles():
    grant = authorize()
    kind = request.args.get("type")
    profile = PROFILES.get(kind)
    if not grant["sign"] or not profile or (kind == "qualified" and not SIMULATE):
        return jsonify({"hydra:member": []})
    identifier, english, german = profile
    return jsonify({"hydra:member": [{
        "identifier": identifier, "displayNameEn": english, "displayNameDe": german,
        "language": "en", "allowAnnotations": False, "allowManualPositioning": False,
        "invisible": True,
    }]})


def read_pdf(upload):
    if upload is None:
        abort(400, "A PDF upload is required")
    data = upload.stream.read(MAX_PDF + 1)
    if len(data) > MAX_PDF:
        abort(413, "PDFs must be at most 8 MiB each")
    if not data.startswith(b"%PDF-"):
        abort(415, "Only PDF files are supported")
    return data


def run_tool(command, **options):
    # The PDF tools do not need either Nextcloud secret.
    environment = {name: os.environ[name] for name in ("PATH", "HOME", "JAVA_HOME") if name in os.environ}
    environment.update(LC_ALL="C.UTF-8", JAVA_OPTS="-Xmx256m")
    try:
        return subprocess.run(command, capture_output=True, timeout=25, env=environment, **options)
    except subprocess.TimeoutExpired:
        abort(504, "PDF processing timed out")


def sign(pdf):
    with TemporaryDirectory() as directory:
        source = Path(directory, "input.pdf")
        output = Path(directory, "signed.pdf")
        source.write_bytes(pdf)
        password = os.environ["ESIGN_KEYSTORE_PASSWORD"]
        result = run_tool([
            "/opt/pdf-as-cli-5.0.2/bin/pdf-as-cli", "-m", "sign", "-c", "ks",
            "-conf", os.getenv("ESIGN_PDFAS_CONFIG", "/opt/pdfas-config"),
            "-p", "INVISIBLE", "-kst", "PKCS12", "-ksf", os.environ["ESIGN_KEYSTORE"],
            "-ksa", os.getenv("ESIGN_KEY_ALIAS", "esign"), "-kssp", password, "-kskp", password,
            "-o", str(output), str(source),
        ])
        if result.returncode != 0 or not output.is_file() or output.stat().st_size == 0:
            # Do not log the command, keystore password, or uploaded content.
            abort(422, "PDF-AS could not sign this PDF. Check the document and keystore configuration.")
        return output.read_bytes()


def document(data, name):
    return {"identifier": secrets.token_hex(16), "name": name, "contentSize": len(data),
            "contentUrl": "data:application/pdf;base64," + base64.b64encode(data).decode()}


@app.post("/esign/advancedly-signed-documents")
def advanced():
    authorize(signing=True)
    if request.form.get("profile") != PROFILES["advanced"][0]:
        abort(403, "Unknown signing profile")
    upload = request.files.get("file")
    pdf = read_pdf(upload)
    return jsonify(document(sign(pdf), upload.filename)), 201


def purge_batches():
    for identifier, batch in list(batches.items()):
        if time.monotonic() >= batch["expires"]:
            del batches[identifier]


def owned_batch(identifier, uid):
    purge_batches()
    batch = batches.get(identifier)
    if batch is None or batch["uid"] != uid:
        abort(404, "Batch not found or expired")
    return batch


@app.post("/esign/qualified-batch-signing-requests")
def create_batch():
    grant = authorize(signing=True)
    if not SIMULATE:
        abort(404)
    files = request.files.getlist("files[]")
    parameters = request.form.getlist("requests[]")
    if not 1 <= len(files) <= 3 or len(files) != len(parameters):
        abort(400, "Provide one to three PDFs and matching requests")
    for value in parameters:
        try:
            profile = json.loads(value)["profile"]
        except (ValueError, KeyError, TypeError):
            abort(400, "Invalid batch signing parameters")
        if profile != PROFILES["qualified"][0]:
            abort(403, "Unknown signing profile")
    documents = [(read_pdf(upload), upload.filename) for upload in files]
    identifier = secrets.token_hex(24)
    with batch_lock:
        purge_batches()
        if len(batches) >= 4:
            abort(429, "Too many pending batches; try again later")
        batches[identifier] = {
            "uid": grant["uid"], "expires": time.monotonic() + min(600, grant["exp"] - time.time()),
            "documents": documents, "state": "pending", "csrf": secrets.token_urlsafe(32),
        }
    return jsonify(identifier=identifier, url=f"{PROXY_PATH}/esign/approval/{identifier}.html"), 201


@app.get("/esign/approval/<identifier>.html")
def approval_page(identifier):
    uid = appapi_user()
    with batch_lock:
        batch = owned_batch(identifier, uid)
        if batch["state"] != "pending":
            abort(409, "Batch is no longer pending")
        csrf = batch["csrf"]
    response = Response(
        '<!doctype html><html lang="en"><meta charset="utf-8"><title>eSign simulation</title>'
        '<p>Local test approval. This does not create a qualified signature.</p>'
        f'<button type="button" data-csrf="{csrf}">Approve test batch</button>'
        '<script src="approval.js" defer></script></html>', mimetype="text/html",
    )
    response.headers["Content-Security-Policy"] = (
        "default-src 'none'; script-src 'self'; connect-src 'self'; frame-ancestors 'self'"
    )
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.get("/esign/approval/approval.js")
def approval_script():
    appapi_user()
    return send_file("/app/approval.js", mimetype="text/javascript", conditional=False)


@app.post("/esign/approval/<identifier>.html")
def approve(identifier):
    uid = appapi_user()
    with batch_lock:
        batch = owned_batch(identifier, uid)
        if not hmac.compare_digest(request.headers.get("X-Esign-Approval", "").encode(), batch["csrf"].encode()):
            abort(403, "Invalid approval token")
        if batch["state"] != "pending":
            abort(409, "Batch is no longer pending")
        batch["state"] = "processing"
        documents = batch.pop("documents")
    try:
        signed = [(sign(data), name) for data, name in documents]
    except HTTPException:
        with batch_lock:
            batches.pop(identifier, None)
        raise
    with batch_lock:
        batch = owned_batch(identifier, uid)
        batch.update(state="signed", documents=signed)
    return jsonify(code=identifier)


@app.get("/esign/qualified-batch-signing-results/<identifier>")
def batch_result(identifier):
    grant = authorize(signing=True)
    with batch_lock:
        batch = owned_batch(identifier, grant["uid"])
        if batch["state"] != "signed":
            abort(409, "Batch has not been approved")
        documents = batches.pop(identifier)["documents"]
    return jsonify(documents=[document(data, name) for data, name in documents])


@app.post("/esign/verify")
def verify():
    authorize()
    pdf = read_pdf(request.files.get("file"))
    with TemporaryDirectory() as directory:
        path = Path(directory, "input.pdf")
        path.write_bytes(pdf)
        result = run_tool(["pdfsig", "-nocert", str(path)], text=True, errors="replace")
    report = result.stdout.strip()
    if "does not contain any signatures" in report or "does not contain any signatures" in result.stderr:
        return jsonify(report="No digital signatures found.")
    if not report:
        abort(422, "Unable to read the PDF signatures")
    return jsonify(report=report.replace(str(path), "PDF"))
