#!/usr/bin/env bash
set -euo pipefail

VSCODE_VERSION="1.115.0"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EXTENSIONS_DIR="$REPO_ROOT/extensions"

if [[ -d "$EXTENSIONS_DIR" && "$(ls -A "$EXTENSIONS_DIR" 2>/dev/null | wc -l)" -gt 10 ]]; then
  echo "extensions/ already populated ($(ls "$EXTENSIONS_DIR" | wc -l | tr -d ' ') entries) — skipping."
  exit 0
fi

mkdir -p "$EXTENSIONS_DIR"

VS_CODE_EXTENSIONS="/Applications/Visual Studio Code.app/Contents/Resources/app/extensions"
if [[ -d "$VS_CODE_EXTENSIONS" && "$(ls -A "$VS_CODE_EXTENSIONS" | wc -l)" -gt 10 ]]; then
  echo "Copying built-in extensions from $VS_CODE_EXTENSIONS"
  cp -r "$VS_CODE_EXTENSIONS"/. "$EXTENSIONS_DIR/"
  exit 0
fi

echo "No local VSCode installation found. Downloading from GitHub..."

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

curl -L --progress-bar \
  "https://github.com/microsoft/vscode/archive/refs/tags/${VSCODE_VERSION}.tar.gz" \
  -o "$TMP_DIR/vscode.tar.gz"

echo "Extracting extensions..."
tar -xzf "$TMP_DIR/vscode.tar.gz" -C "$TMP_DIR" "vscode-${VSCODE_VERSION}/extensions"
cp -r "$TMP_DIR/vscode-${VSCODE_VERSION}/extensions/." "$EXTENSIONS_DIR/"

echo "Done — $(ls "$EXTENSIONS_DIR" | wc -l | tr -d ' ') extensions installed."
