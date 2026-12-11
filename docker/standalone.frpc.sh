#!/bin/sh
set -eu
umask 077
cat >/tmp/esign-frpc.toml <<EOF
serverAddr = "${ESIGN_FRP_HOST:-harp}"
serverPort = 8782
loginFailExit = false

transport.tls.certFile = "/certs/frp/client.crt"
transport.tls.keyFile = "/certs/frp/client.key"
transport.tls.trustedCaFile = "/certs/frp/ca.crt"
transport.tls.serverName = "harp.nc"
metadatas.token = "$ESIGN_HARP_KEY"

[[proxies]]
name = "esign_backend"
type = "tcp"
localIP = "${ESIGN_BACKEND_HOST:-esign_backend}"
localPort = 23000
remotePort = 23000
EOF
exec frpc -c /tmp/esign-frpc.toml
