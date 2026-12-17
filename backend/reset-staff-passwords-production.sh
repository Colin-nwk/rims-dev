#!/bin/bash

# ============================================
# Reset Staff Passwords - PRODUCTION
# ============================================
# Sets every staff password to their service number.
# Uses .env.production for database credentials.
#
# Usage:
#   ./reset-staff-passwords-production.sh              # run (asks for confirmation)
#   ./reset-staff-passwords-production.sh --dry-run    # count only, change nothing
#
# Speed: hashing uses bcrypt cost 8 by default (~14ms each, ~10 min for 40k staff)
# and updates the database in batches. Override with --rounds, e.g.:
#   ./reset-staff-passwords-production.sh --rounds=6    # faster
#   ./reset-staff-passwords-production.sh --rounds=10   # slower, stronger
# ============================================

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

ENV_FILE=".env.production"

env_val() {
    grep "^$1=" "$ENV_FILE" | head -n1 | cut -d '=' -f2- | tr -d '"' | tr -d "'" | tr -d '\r'
}

echo ""
echo -e "${BLUE}==========================================${NC}"
echo -e "${BLUE}   Reset Staff Passwords - PRODUCTION${NC}"
echo -e "${BLUE}==========================================${NC}"
echo ""

if [ ! -f "artisan" ]; then
    echo -e "${RED}❌ Error: artisan not found. Run this from the backend directory.${NC}"
    exit 1
fi

if [ ! -f "$ENV_FILE" ]; then
    echo -e "${RED}❌ Error: $ENV_FILE not found.${NC}"
    exit 1
fi

echo -e "${BLUE}📁 Target: PRODUCTION ($ENV_FILE)${NC}"
echo ""
echo "   DB Host:  $(env_val DB_HOST)"
echo "   DB Port:  $(env_val DB_PORT)"
echo "   Database: $(env_val DB_DATABASE)"
echo ""

DRY_RUN=false
for arg in "$@"; do
    if [ "$arg" = "--dry-run" ]; then DRY_RUN=true; fi
done

if [ "$DRY_RUN" = false ]; then
    echo -e "${RED}!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!${NC}"
    echo -e "${RED}!!  WARNING: THIS IS THE PRODUCTION DB!  !!${NC}"
    echo -e "${RED}!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!${NC}"
    echo ""
    echo -e "${YELLOW}Every staff member's password will be OVERWRITTEN with their service number.${NC}"
    echo -e "${YELLOW}Anyone who changed their password will lose it. This cannot be undone.${NC}"
    echo ""

    read -p "Type 'RESET PASSWORDS' to confirm: " confirm
    if [ "$confirm" != "RESET PASSWORDS" ]; then
        echo -e "${RED}❌ Cancelled.${NC}"
        exit 0
    fi
fi

echo ""
echo -e "${YELLOW}🔄 Clearing config cache...${NC}"
php artisan config:clear

echo ""
echo -e "${YELLOW}🔐 Resetting staff passwords...${NC}"
echo ""

APP_ENV=production php artisan staff:reset-passwords --env=production --force "$@"

echo ""
echo -e "${GREEN}✅ Done.${NC}"
