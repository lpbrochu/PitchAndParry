#!/usr/bin/env bash
set -euo pipefail

# Pitch & Parry — Production Build Script
# Usage:
#   ./build.sh            Build production bundle into dist/
#   ./build.sh --clean    Remove dist/ and node_modules/, reinstall, then build
#   ./build.sh --preview  Build and launch local preview server

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

CLEAN=false
PREVIEW=false

for arg in "$@"; do
  case "$arg" in
    --clean)   CLEAN=true ;;
    --preview) PREVIEW=true ;;
    -h|--help)
      echo "Usage: ./build.sh [--clean] [--preview]"
      echo "  --clean    Clean dist/ and node_modules/ before installing & building"
      echo "  --preview  Start Vite preview server after building"
      exit 0
      ;;
    *)
      echo "Unknown option: $arg (use --help for usage)" >&2
      exit 1
      ;;
  esac
done

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "Error: Node.js and npm are required. Install Node.js first." >&2
  exit 1
fi

echo "==> Node $(node -v) | npm $(npm -v)"

if [ "$CLEAN" = true ]; then
  echo "==> Cleaning dist/ and node_modules/..."
  rm -rf dist node_modules
fi

if [ ! -d "node_modules" ]; then
  echo "==> Installing dependencies..."
  npm ci 2>/dev/null || npm install
fi

echo "==> Building Pitch & Parry production bundle..."
rm -rf dist
npm run build

echo ""
echo "==> Build complete! Output in ./dist:"
ls -lh dist dist/assets 2>/dev/null || ls -lh dist

if [ "$PREVIEW" = true ]; then
  echo ""
  echo "==> Starting preview server..."
  exec npm run preview
else
  echo ""
  echo "Tip: Run './build.sh --preview' or 'npm run preview' to test the production build locally."
fi
