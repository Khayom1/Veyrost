# Synthetic acceptance only. This image never hosts customer repositories.
FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0
RUN mkdir -p /etc/postgresql-common \
    && printf 'create_main_cluster = false\n' > /etc/postgresql-common/createcluster.conf \
    && apt-get update && apt-get install -y --no-install-recommends \
       postgresql-17=17.12-0+deb13u1 postgresql-client-17=17.12-0+deb13u1 \
       git util-linux coreutils openssl python3 ca-certificates curl xz-utils libatomic1 libstdc++6 \
    && rm -rf /var/lib/apt/lists/*
# Debian trixie's Node 20 is below the preserved Node 22 runtime requirement.
# Official release checksums: https://nodejs.org/en/blog/release/v22.23.5
ARG TARGETARCH
RUN case "$TARGETARCH" in \
      amd64) runtime_arch=x64; runtime_digest=cdeb8670a0c81f51b4dc4ac61919f9b1ad917b304bf8221eb939570663d240f8;; \
      arm64) runtime_arch=arm64; runtime_digest=2babb9eb5264860d540849f4b064a6fbdebcdc323657d9d382ce23d313fd5e09;; \
      *) exit 1;; esac \
    && curl -qfsSL --proto '=https' --tlsv1.2 --max-time 120 \
       "https://nodejs.org/dist/v22.23.5/node-v22.23.5-linux-$runtime_arch.tar.xz" -o /tmp/node.tar.xz \
    && printf '%s  /tmp/node.tar.xz\n' "$runtime_digest" | sha256sum --check \
    && tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1 --no-same-owner \
    && rm /tmp/node.tar.xz \
    && test "$(node --version)" = v22.23.5
WORKDIR /opt/veyrost
COPY hosting/studio-synthetic-runtime/package*.json ./
RUN npm ci --ignore-scripts --omit=dev --no-audit --no-fund \
    && npm cache clean --force \
    && node -e 'if(Number(process.versions.node.split(".")[0])<22)process.exit(1)'
# Copy public source only; never copy the checkout's .git credentials, local
# settings, archives, reports or the caller's node_modules into the image.
COPY studio/*.mjs studio/*.sql ./studio/
COPY scripts/studio-native-git-postgres.sh scripts/studio-native-git-*.mjs \
     scripts/studio-standalone-postgres-plan.mjs ./scripts/
COPY hosting/studio-synthetic-runtime/entrypoint.sh ./scripts/runtime-entrypoint.sh
RUN chmod -R a+rX /opt/veyrost \
    && find studio scripts -type f -print0 | sort -z | xargs -0 sha256sum > source-files.sha256 \
    && dpkg-query -W > installed-packages.txt
ENV PATH=/usr/lib/postgresql/17/bin:/usr/local/bin:/usr/bin:/bin
USER postgres
# PID 1 bounds the entire test, including bootstrap and cleanup. The hosting
# service must also use restartPolicyType=NEVER and a single resource-limited replica.
# Bash -p ignores BASH_ENV and inherited shell functions before preflight.
ENTRYPOINT ["/usr/bin/timeout", "--signal=TERM", "--kill-after=10s", "300s", "/bin/bash", "-p", "/opt/veyrost/scripts/runtime-entrypoint.sh"]
