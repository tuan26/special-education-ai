#!/usr/bin/env bash
# Snapshot the current working tree (tracked + untracked, honouring .gitignore) to a remote checkpoint branch
# without touching the checked-out branch, the index or the files. Safe to run while an agent is editing.
# Each checkpoint is a fast-forward of the previous one (no force push). Restore with:
#   git fetch origin <branch> && git checkout origin/<branch> -- .
# Usage: infra/scripts/agent-checkpoint.sh <branch> [message]
set -euo pipefail
branch=${1:?usage: agent-checkpoint.sh <branch> [message]}
msg=${2:-checkpoint}
cd "$(git rev-parse --show-toplevel)"

tmp_index=$(mktemp)
trap 'rm -f "$tmp_index"' EXIT
export GIT_INDEX_FILE=$tmp_index
git read-tree HEAD
git add -A
# Refuse obvious secrets even if .gitignore missed them.
if git diff --cached --name-only HEAD | grep -E '(^|/)\.env($|\.)|\.pem$|\.key$' | grep -v '\.env\.example$'; then
  echo "checkpoint refused: secret-like file in working tree" >&2
  exit 1
fi
tree=$(git write-tree)

head=$(git rev-parse HEAD)
prev=$(git ls-remote origin "refs/heads/$branch" | cut -f1)
[ -n "$prev" ] && git fetch -q origin "$branch"
if [ -n "$prev" ] && [ "$(git rev-parse "$prev^{tree}")" = "$tree" ]; then
  echo "checkpoint: no change since $prev"
  exit 0
fi

changed=$(git diff --cached --stat=120 HEAD | tail -n 40)
parents=(-p "$head")
[ -n "$prev" ] && [ "$prev" != "$head" ] && parents=(-p "$prev" -p "$head")
commit=$(printf 'checkpoint: %s\n\nBase: %s\n\n%s\n' "$msg" "$head" "$changed" | git commit-tree "$tree" "${parents[@]}")
for i in 1 2 3 4; do
  git push -q origin "$commit:refs/heads/$branch" && break
  sleep $((2 ** i))
done
echo "checkpoint $commit -> $branch"
