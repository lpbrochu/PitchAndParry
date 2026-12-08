#!/usr/bin/env bash
set -euo pipefail

# Pitch & Parry — Build & Run Script
# Usage:
#   ./build.sh               Build production bundle and launch app in browser
#   ./build.sh --clean       Remove dist/ and node_modules/, reinstall, build & run
#   ./build.sh --build-only  Build production bundle without starting the server
#   ./build.sh --dev         Start Vite hot-reload dev server directly

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

CLEAN=false
BUILD_ONLY=false
DEV_MODE=false

for arg in "$@"; do
  case "$arg" in
    --clean)      CLEAN=true ;;
    --build-only) BUILD_ONLY=true ;;
    --dev)        DEV_MODE=true ;;
    -h|--help)
      echo "Usage: ./build.sh [--clean] [--build-only] [--dev]"
      echo "  (default)     Build production bundle into dist/ and launch app in browser"
      echo "  --clean       Clean dist/ and node_modules/ before installing & building"
      echo "  --build-only  Build production bundle without starting the server"
      echo "  --dev         Start Vite hot-reload dev server and open browser"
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

if [ "$DEV_MODE" = true ]; then
  echo "==> Starting Pitch & Parry dev server..."
  exec npm run dev -- --open
fi

echo "==> Building Pitch & Parry production bundle..."
rm -rf dist
npm run build

echo ""
echo "==> Build complete! Output in ./dist:"
ls -lh dist dist/assets 2>/dev/null || ls -lh dist

if [ "$BUILD_ONLY" = true ]; then
  exit 0
fi

echo ""
echo "==> Starting Pitch & Parry server (opening in browser)..."
exec npm run preview -- --open
