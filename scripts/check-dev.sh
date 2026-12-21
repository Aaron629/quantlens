#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
target=https://quantlens-dev.aaronhsu629.workers.dev
attempts=5
homepage=""
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

verify() {
  local file path
  while IFS= read -r -d '' file; do
    path=${file#web/}
    if [[ "$path" == index.html ]]; then path=$homepage; fi
    if ! curl --fail --silent --show-error --max-time 15 "$target/$path" -o "$tmp/body" ||
       ! cmp -s "$file" "$tmp/body"; then
      echo "Missing or different asset: $file" >&2
      return 1
    fi
  done < <(find web -type f -print0)
  [[ -s web/index.html ]]
}

if [[ ${1:-} == --self-test ]]; then
  cp -R web "$tmp/site"
  target="file://$tmp/site"
  homepage=index.html
  verify
  echo 'stale' >> "$tmp/site/index.html"
  if verify 2>/dev/null; then exit 1; fi
  exit 0
fi

for ((i=1; i<=attempts; i++)); do
  if verify; then echo "Verified $target"; exit 0; fi
  if ((i<attempts)); then sleep 8; fi
done
exit 1
