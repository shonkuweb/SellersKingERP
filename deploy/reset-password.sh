#!/usr/bin/env bash
# Run as a trusted VPS administrator in the ERP checkout.
set +x
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ $# != 1 || ! -t 0 ]]; then
  echo 'Run interactively: bash deploy/reset-password.sh account@example.com' >&2
  exit 1
fi
unset first second
IFS= read -rs -p 'New ERP password: ' first
printf '\n'
IFS= read -rs -p 'Confirm new password: ' second
printf '\n'
if [[ "$first" != "$second" || -z "$first" ]]; then
  echo 'Passwords empty or different. No changes made.' >&2
  exit 1
fi
printf '%s' "$first" | docker compose exec -T erp node -e '
const fs = require("node:fs")
const crypto = require("node:crypto")
const { DatabaseSync } = require("node:sqlite")
const email = process.argv[1].trim().toLowerCase()
const password = fs.readFileSync(0, "utf8")
if (password.length < 8 || password.length > 256) {
  console.error("Use a password of 8 to 256 characters. No changes made.")
  process.exit(1)
}
const file = require("node:path").join(process.env.DATA_DIR || "/state", "erp.sqlite")
if (!fs.existsSync(file)) throw Error("ERP database not found")
const db = new DatabaseSync(file)
try {
  const salt = crypto.randomBytes(16).toString("hex")
  const hash = crypto.scryptSync(password,salt,64,{N:32768,maxmem:64*1024*1024})
  db.exec("PRAGMA busy_timeout=5000; BEGIN IMMEDIATE")
  const user = db.prepare("SELECT id FROM users WHERE email=?").get(email)
  if (!user) throw Error("ERP account not found. No changes made.")
  db.prepare("UPDATE users SET salt=?,hash=? WHERE id=?").run(salt,hash,user.id)
  db.prepare("DELETE FROM sessions WHERE user_id=?").run(user.id)
  db.exec("COMMIT")
  console.log("Password reset. Previous ERP sessions signed out.")
} finally {
  db.close()
}
' -- "$1"
