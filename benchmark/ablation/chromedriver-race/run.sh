#!/usr/bin/env bash
# Runs repro.js in the Playwright image, with the study's browser and driver versions.
#   bash benchmark/ablation/chromedriver-race/run.sh [cpus] [seconds]
set -euo pipefail
here=$(cd "$(dirname "$0")" && { pwd -W 2>/dev/null || pwd; })
modules=$here/../../../../Selenium-masters-thesis-code/node_modules
MSYS_NO_PATHCONV=1 docker run --rm --cpus="${1:-4}" -e SECONDS_TO_RUN="${2:-50}" -e NODE_PATH=/nm \
  -v "$modules:/nm:ro" -v "$here:/repro:ro" mcr.microsoft.com/playwright:v1.62.1-noble bash -c '
    browser=$(ls -d /ms-playwright/chromium-*/chrome-linux*/chrome)
    cp /nm/selenium-webdriver/bin/linux/selenium-manager /tmp/sm && chmod +x /tmp/sm
    driver=$(/tmp/sm --browser chrome --browser-path "$browser" --skip-driver-in-path --output json | grep driver_path | cut -d\" -f4)
    "$driver" --version
    node --no-deprecation /repro/repro.js "$browser" "$driver" "$SECONDS_TO_RUN"'
