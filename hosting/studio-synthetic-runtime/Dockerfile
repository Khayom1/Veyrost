# Synthetic acceptance only. This image never hosts customer repositories.
FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0
RUN mkdir -p /etc/postgresql-common \
    && printf 'create_main_cluster = false\n' > /etc/postgresql-common/createcluster.conf \
    && apt-get update && apt-get install -y --no-install-recommends \
       postgresql-17=17.12-0+deb13u1 postgresql-client-17=17.12-0+deb13u1 \
       nodejs npm git util-linux coreutils openssl python3 ca-certificates \
    && rm -rf /var/lib/apt/lists/*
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
ENTRYPOINT ["/usr/bin/timeout", "--signal=TERM", "--kill-after=10s", "300s", "/bin/bash", "/opt/veyrost/scripts/runtime-entrypoint.sh"]
