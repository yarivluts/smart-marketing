#!/usr/bin/env bash
# Antigravity Remote Agents (Linux cloud sandbox) bootstrap script.
# Installs project deps + gcloud, firebase-tools, wrangler (Cloudflare), and gh
# into user-local directories (no sudo), and wires non-interactive cloud auth
# from Remote Environment Variables (never hardcode secrets here).
set -euo pipefail

DEFAULT_GCP_PROJECT="growthos-g2w84"
DEPS_CMD="pnpm install --frozen-lockfile"

LOCAL_BIN="$HOME/.local/bin"
NPM_GLOBAL="$HOME/.local/npm-global"
GCLOUD_DIR="$HOME/.local/google-cloud-sdk"
mkdir -p "$LOCAL_BIN" "$NPM_GLOBAL/bin"
export PATH="$NPM_GLOBAL/bin:$LOCAL_BIN:$GCLOUD_DIR/bin:$PATH"

log() { printf '[setup-cloud-tools] %s\n' "$*"; }
warn() { printf '[setup-cloud-tools] WARN: %s\n' "$*" >&2; }

# 1. Project dependencies
log "Installing project dependencies: $DEPS_CMD"
eval "$DEPS_CMD"

# 2. Google Cloud CLI (gcloud)
install_gcloud() {
  if command -v gcloud >/dev/null 2>&1; then
    log "gcloud already installed: $(command -v gcloud)"
    return 0
  fi
  local arch gcloud_arch tmp_tar
  arch="$(uname -m)"
  case "$arch" in
    x86_64) gcloud_arch="x86_64" ;;
    aarch64|arm64) gcloud_arch="arm" ;;
    *) warn "Unsupported arch for gcloud: $arch"; return 0 ;;
  esac
  tmp_tar="/tmp/google-cloud-cli.tar.gz"
  log "Installing gcloud ($gcloud_arch) into $GCLOUD_DIR ..."
  if curl -fsSL --retry 2 "https://dl.google.com/dl/cloudsdk/channels/rapid/downloads/google-cloud-cli-linux-${gcloud_arch}.tar.gz" -o "$tmp_tar"; then
    mkdir -p "$HOME/.local"
    tar -xzf "$tmp_tar" -C "$HOME/.local"
    rm -f "$tmp_tar"
    "$GCLOUD_DIR/install.sh" --quiet --usage-reporting=false --path-update=false --command-completion=false >/dev/null 2>&1 || true
    log "gcloud installed."
  else
    rm -f "$tmp_tar"
    warn "Failed to download gcloud tarball; continuing."
  fi
}

# 3. Firebase CLI & Cloudflare Wrangler (user-local npm prefix)
install_npm_clis() {
  local to_install=()
  command -v firebase >/dev/null 2>&1 || to_install+=("firebase-tools")
  command -v wrangler >/dev/null 2>&1 || to_install+=("wrangler")
  if [ "${#to_install[@]}" -eq 0 ]; then
    log "firebase and wrangler already installed."
    return 0
  fi
  log "Installing npm CLIs (${to_install[*]}) into $NPM_GLOBAL ..."
  if npm_config_prefix="$NPM_GLOBAL" npm install -g --no-audit --no-fund "${to_install[@]}"; then
    log "Installed: ${to_install[*]}"
  else
    warn "Failed to install some npm CLIs (${to_install[*]}); continuing."
  fi
}

# 4. GitHub CLI (gh)
install_gh() {
  if command -v gh >/dev/null 2>&1; then
    log "gh already installed: $(command -v gh)"
    return 0
  fi
  local arch gh_arch version url tmp_dir
  arch="$(uname -m)"
  case "$arch" in
    x86_64) gh_arch="amd64" ;;
    aarch64|arm64) gh_arch="arm64" ;;
    *) warn "Unsupported arch for gh: $arch"; return 0 ;;
  esac
  version="$(curl -fsSL https://api.github.com/repos/cli/cli/releases/latest 2>/dev/null | sed -n 's/.*"tag_name":[[:space:]]*"v\([^"]*\)".*/\1/p' | head -n 1 || true)"
  if [ -z "$version" ]; then
    warn "Could not resolve latest gh version; continuing."
    return 0
  fi
  url="https://github.com/cli/cli/releases/download/v${version}/gh_${version}_linux_${gh_arch}.tar.gz"
  tmp_dir="$(mktemp -d)"
  log "Installing gh v${version} (${gh_arch}) into $LOCAL_BIN ..."
  if curl -fsSL --retry 2 "$url" | tar -xz -C "$tmp_dir"; then
    cp "$tmp_dir/gh_${version}_linux_${gh_arch}/bin/gh" "$LOCAL_BIN/gh"
    chmod +x "$LOCAL_BIN/gh"
    log "gh installed."
  else
    warn "Failed to install gh; continuing."
  fi
  rm -rf "$tmp_dir"
}

install_gcloud || warn "gcloud setup step failed; continuing."
install_npm_clis || warn "npm CLI setup step failed; continuing."
install_gh || warn "gh setup step failed; continuing."

# 5. Non-interactive GCP & Firebase auth from Remote Environment Variables
SA_FILE="${XDG_RUNTIME_DIR:-/tmp}/antigravity-gcp-sa.json"
if [ -n "${GCP_SA_KEY_B64:-}" ]; then
  log "Configuring GCP service account from GCP_SA_KEY_B64 ..."
  printf '%s' "$GCP_SA_KEY_B64" | tr -d ' \n\r' | base64 -d > "$SA_FILE"
  chmod 600 "$SA_FILE"
elif [ -n "${GCP_SA_KEY_JSON:-}" ]; then
  log "Configuring GCP service account from GCP_SA_KEY_JSON ..."
  printf '%s' "$GCP_SA_KEY_JSON" > "$SA_FILE"
  chmod 600 "$SA_FILE"
fi

if [ -s "$SA_FILE" ] && command -v gcloud >/dev/null 2>&1; then
  if gcloud auth activate-service-account --key-file="$SA_FILE" --quiet 2>/dev/null; then
    gcloud config set project "${CLOUDSDK_CORE_PROJECT:-$DEFAULT_GCP_PROJECT}" --quiet >/dev/null 2>&1 || true
    log "Authenticated gcloud and configured project ${CLOUDSDK_CORE_PROJECT:-$DEFAULT_GCP_PROJECT}."
  else
    warn "gcloud service account activation failed (check GCP_SA_KEY_B64 / GCP_SA_KEY_JSON)."
  fi
fi

# 6. Idempotently write shell profile block for interactive & agent shells
write_profile_block() {
  local rc_file="$1"
  local tmp_file
  touch "$rc_file"
  tmp_file="$(mktemp)"
  awk '
    BEGIN { skip = 0 }
    /^# >>> antigravity-cloud-tools >>>$/ { skip = 1; next }
    /^# <<< antigravity-cloud-tools <<<$/ { skip = 0; next }
    !skip { print }
  ' "$rc_file" > "$tmp_file"

  {
    printf '\n# >>> antigravity-cloud-tools >>>\n'
    printf 'export PATH="$HOME/.local/npm-global/bin:$HOME/.local/bin:$HOME/.local/google-cloud-sdk/bin:$PATH"\n'
    printf 'export CLOUDSDK_CORE_PROJECT="${CLOUDSDK_CORE_PROJECT:-%s}"\n' "$DEFAULT_GCP_PROJECT"
    if [ -s "$SA_FILE" ]; then
      printf 'export GOOGLE_APPLICATION_CREDENTIALS="%s"\n' "$SA_FILE"
    fi
    cat <<'EOF'
export JIRA_SITE="${JIRA_SITE:-https://genius-mind.atlassian.net}"
export JIRA_EMAIL="${JIRA_EMAIL:-yariv.luts@gmail.com}"

secret-get() {
  local name="${1:?usage: secret-get <secret-name> [gcp-project]}"
  local project="${2:-growthos-g2w84}"
  gcloud secrets versions access latest --secret="$name" --project="$project"
}

cf-wrangler() {
  if [ -n "${CLOUDFLARE_API_TOKEN:-}" ]; then
    wrangler "$@"
  else
    local tok
    tok="$(secret-get cloudflare-api-token growthos-g2w84)"
    CLOUDFLARE_API_TOKEN="$tok" wrangler "$@"
  fi
}
EOF
    printf '# <<< antigravity-cloud-tools <<<\n'
  } >> "$tmp_file"

  mv "$tmp_file" "$rc_file"
}

write_profile_block "$HOME/.bashrc"
write_profile_block "$HOME/.profile"
log "Remote cloud tools setup complete."
