#!/usr/bin/env bash
# Stop-hook that mirrors any changes to GitHub after each Claude Code turn.
# - No-op if there are no changes.
# - Refuses to commit if a tracked-or-untracked file matches a secret pattern.
# - Logs to .claude/auto-push.log so failures are visible without tail-ing stdout.
set -u

cd "${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null)}" || exit 0

LOG=".claude/auto-push.log"
mkdir -p .claude
ts() { date -u +%Y-%m-%dT%H:%M:%SZ; }
log() { echo "[$(ts)] $*" >>"$LOG"; }

# Bail early if nothing to commit or push.
if git diff --quiet \
   && git diff --cached --quiet \
   && [ -z "$(git ls-files --others --exclude-standard)" ] \
   && [ -z "$(git log @{u}.. 2>/dev/null)" ]; then
  exit 0
fi

# Refuse if anything that looks like a secret is about to be committed.
DANGER=$(git status --porcelain | awk '{print $2}' | grep -Ei '(^|/)(\.env($|\..+)|.+\.pem$|.+\.key$|.+\.p12$|secrets?\.(json|ya?ml|env))$' || true)
if [ -n "$DANGER" ]; then
  log "REFUSED: would have staged secret-looking file(s): $DANGER"
  exit 1
fi

git add -A
if git diff --cached --quiet; then
  : # nothing new to commit, but maybe unpushed commits exist
else
  git commit -m "auto: $(ts)" >>"$LOG" 2>&1 || { log "commit failed"; exit 1; }
fi

if ! git push origin HEAD >>"$LOG" 2>&1; then
  log "push failed"
  exit 1
fi

log "pushed $(git rev-parse --short HEAD)"
