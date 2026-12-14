# Build before mounting any private archive. Run only by immutable local image ID.
FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0 AS vault
RUN apt-get update && apt-get install -y --no-install-recommends \
    postgresql-server-dev-17=17.12-0+deb13u1 libpq-dev=17.12-0+deb13u1 \
    build-essential libsodium-dev ca-certificates git && rm -rf /var/lib/apt/lists/*
RUN git init /vault && cd /vault && git remote add origin https://github.com/supabase/vault.git \
    && git fetch --depth 1 origin 2f05b9be4dcac774a458d5a9e6acae794eb6b8c4 \
    && git checkout --detach FETCH_HEAD \
    && test "$(git rev-parse HEAD)" = 2f05b9be4dcac774a458d5a9e6acae794eb6b8c4 \
    && make PG_CONFIG=/usr/lib/postgresql/17/bin/pg_config CC=gcc with_llvm=no CPPFLAGS=-D_GNU_SOURCE \
    && make PG_CONFIG=/usr/lib/postgresql/17/bin/pg_config with_llvm=no install

FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0
ARG TARGETARCH
RUN mkdir -p /etc/postgresql-common && printf 'create_main_cluster = false\n' > /etc/postgresql-common/createcluster.conf \
    && apt-get update && apt-get install -y --no-install-recommends \
    postgresql-17=17.12-0+deb13u1 postgresql-client-17=17.12-0+deb13u1 \
    libsodium23 python3 ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*
RUN case "$TARGETARCH" in \
      amd64) digest=63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd;; \
      arm64) digest=2d6f8a8c3eb30f365103993601a71fce71e57eeccf6a4c43c42192f899eab436;; \
      *) exit 1;; esac \
    && curl -qfsSL --proto '=https' --tlsv1.2 --max-time 120 \
       "https://github.com/FiloSottile/age/releases/download/v1.4.0/age-v1.4.0-linux-$TARGETARCH.tar.gz" -o /tmp/age.tar.gz \
    && printf '%s  /tmp/age.tar.gz\n' "$digest" | sha256sum --check \
    && tar -xzf /tmp/age.tar.gz -C /tmp \
    && install -m 755 /tmp/age/age /tmp/age/age-keygen /usr/local/bin/ \
    && rm -rf /tmp/age /tmp/age.tar.gz
COPY --from=vault /usr/lib/postgresql/17/lib/supabase_vault.so /usr/lib/postgresql/17/lib/
COPY --from=vault /usr/share/postgresql/17/extension/supabase_vault* /usr/share/postgresql/17/extension/
# Build context uses umask 077. Give the nonroot runtime explicit read/execute
# access to reviewed public code; private inputs never enter these image layers.
COPY --chmod=0555 account-postgres-recovery.sh account-recovery-entry.sh account-recovery-metadata.py account-recovery-metadata.sql account-recovery-fixture.sql account-recovery-acceptance.sh /opt/veyrost/scripts/
ENV PATH=/usr/lib/postgresql/17/bin:/usr/local/bin:/usr/bin:/bin
WORKDIR /work
ENTRYPOINT ["/bin/bash", "/opt/veyrost/scripts/account-recovery-entry.sh"]
