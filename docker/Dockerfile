# Nextcloud development image for the eSign app
# Change the version to test with other Nextcloud versions, then run `just build` and `just reset`
#FROM nextcloud:32-apache
#FROM nextcloud:33-apache
#FROM nextcloud:34-apache
FROM nextcloud:35-apache

# Use this if there is no release image yet
# https://github.com/digital-blueprint/nextcloud-docker/pkgs/container/nextcloud-docker-pre-apache
#FROM ghcr.io/digital-blueprint/nextcloud-docker-pre-apache:latest

# Run Nextcloud with uid 1000, so the mounted app directory is writable (e.g. for appinfo/signature.json)
RUN deluser www-data
RUN useradd -u 1000 -ms /bin/bash www-data
RUN usermod -a -G www-data www-data
RUN mkdir /var/www/deploy && chown www-data:root /var/www/deploy
