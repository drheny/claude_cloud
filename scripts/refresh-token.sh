#!/usr/bin/env bash
# Renouvelle le token Instagram (étape 5 du README) avant l'expiration des 60 jours.
# Conseil : lance-le tous les 45 jours (rappel calendrier), ou via cron.
set -euo pipefail
cd "$(dirname "$0")/.."
command -v node >/dev/null 2>&1 || { echo "✗ Node.js est requis (>= 20)."; exit 1; }
exec node scripts/refresh-token.mjs
