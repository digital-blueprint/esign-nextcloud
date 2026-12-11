FROM eclipse-temurin:21-jre-noble

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates curl fonts-dejavu-core openssl poppler-utils python3-flask gunicorn unzip \
    && rm -rf /var/lib/apt/lists/*
RUN set -eux; \
    base=https://apps.egiz.gv.at/releases/pdf-as/release/5.0.2; \
    curl -fsSL "$base/pdf-as-cli-5.0.2.tar" -o /tmp/cli.tar; \
    curl -fsSL "$base/cfg/defaultConfig.zip" -o /tmp/config.zip; \
    echo 'db5f89a94b3a3ad8dfd744a0bcf989b5c96768a41c812ebd9e792b739e7ba980  /tmp/cli.tar' | sha256sum -c -; \
    echo '74f6cfd42f8ce72854bdfaf645c121376e619cb1f2139dd32fa68afc69207282  /tmp/config.zip' | sha256sum -c -; \
    tar -xf /tmp/cli.tar -C /opt; \
    unzip -q /tmp/config.zip -d /opt/pdfas-config; \
    rm /tmp/cli.tar /tmp/config.zip

RUN useradd --create-home --uid 10001 esign
WORKDIR /app
COPY app.py approval.js start.sh ./
USER esign
ENTRYPOINT ["sh", "/app/start.sh"]
