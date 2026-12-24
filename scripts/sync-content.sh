#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

ONEDRIVE_DAILY="/Users/mlamp/Library/CloudStorage/OneDrive-个人/write/日更"
REPO_DAILY="$(pwd)/日更"
DOCS_DAILY="$(pwd)/docs/日更"

# 先同步到临时目录：任何一步失败都不破坏仓库内现有副本（避免权限故障时清空历史源稿）
TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/qisisay-sync.XXXXXX")"
trap 'rm -rf "$TMP_DIR"' EXIT

# CI：没有 OneDrive，就只能用 repo/日更 → docs/日更
if [ ! -d "$ONEDRIVE_DAILY" ]; then
  echo "[sync-content] CI mode: repo(日更) -> docs/日更"
  rsync -a --delete "$REPO_DAILY/" "$TMP_DIR/stage/"
  rm -rf "$DOCS_DAILY"
  mv "$TMP_DIR/stage" "$DOCS_DAILY"
  exit 0
fi

# 本地：OneDrive 为真源，同步到 repo/日更（用于提交给 CI）
echo "[sync-content] local mode: onedrive(日更) -> repo(日更) + docs/日更"

rsync -a --delete "$ONEDRIVE_DAILY/" "$TMP_DIR/stage/"
if [ ! -d "$TMP_DIR/stage" ] || [ -z "$(ls -A "$TMP_DIR/stage")" ]; then
  echo "[sync-content] ERROR: staged sync is empty, abort without touching repo" >&2
  exit 1
fi

rm -rf "$REPO_DAILY"
mv "$TMP_DIR/stage" "$REPO_DAILY"

rm -rf "$DOCS_DAILY"
mkdir -p "$DOCS_DAILY"
rsync -a --delete "$REPO_DAILY/" "$DOCS_DAILY/"

echo "[sync-content] done"
