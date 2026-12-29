# AGENTS.md — GrowthOS

Working rules for any agent in this repo (Codex / ChatGPT Code, and any tool that reads
`AGENTS.md`). They are the same rules for every agent, so they live in one file:

**→ Read [`CLAUDE.md`](./CLAUDE.md) first, in full. It is the contract.**

It covers: reading `PROGRESS.md` + `TASKS.md` at the start of a run and updating
`PROGRESS.md` at the end; the non-negotiable engineering rules (tests ship with every
change, Firestore only through `@growthos/firebase-orm-models`, no hard-coded UI strings,
no Hebrew outside translation files, an admin surface for anything user-manageable); the
branch-and-PR git workflow; the monorepo layout; and the commands.

## Credentials

Never look for a token in a `.env`, a dotfile, or this repo — there are none, by design.
Every credential is in Google Secret Manager and is fetched at the moment of use:

```bash
TOKEN="$(scripts/secrets/get-secret.sh <secret-name>)"
```

**→ [`docs/agent-credentials.md`](./docs/agent-credentials.md)** has the catalogue, the
PowerShell twin, the prerequisites, and the rules about never printing or persisting a
value. Read it before handling any credential.

## Cloud CLIs in Remote Agents (gcloud, firebase, cloudflare, gh)
- `.agents/setup-cloud-tools.sh` (invoked by `.agents/environment.json`) installs pnpm deps plus `gcloud`, `firebase-tools`, `wrangler` (Cloudflare), and `gh` into user-local directories (`~/.local/...`) without `sudo`.
- Set `GCP_SA_KEY_B64` (one-time Base64 key for `antigravity-remote-agent@growthos-g2w84.iam.gserviceaccount.com`) in Antigravity **Settings > Environments** (Global) to authenticate both `gcloud` and `firebase` non-interactively via `GOOGLE_APPLICATION_CREDENTIALS` (default project: `growthos-g2w84`).
- Shell helpers exported in `~/.bashrc` and `~/.profile`:
  - `secret-get <name> [gcp-project=growthos-g2w84]` — reads a secret from Google Secret Manager in-memory (never write to disk or print!).
  - `cf-wrangler <args...>` — runs Cloudflare `wrangler` using `CLOUDFLARE_API_TOKEN` or fetching `cloudflare-api-token` from `growthos-g2w84` Secret Manager in-memory.
- Set optional `GH_TOKEN` in Global Environments for authenticated `gh` CLI commands inside cloud terminals.
- Repository skills (`ux-ui-guardian`, `ux-ui-review`, `pm-product-review`) are committed under `.agents/skills/` and load automatically.
