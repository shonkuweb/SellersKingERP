# Sellers King ERP

Multi-user ERP with a dashboard, inventory, orders, an invoice placeholder and a store connector. For local development use Node 24, run `npm run dev` and open http://127.0.0.1:3000. Run `node test.js` for isolated integration tests.

## Shared VPS installation

Use a Linux VPS with Docker Compose v2 supporting --wait, Bash, ss, curl and Git. Check available capacity and existing routing first. Run as an authorized Docker user. The installation assumes the reverse proxy runs on the host. If a panel or container manages the proxy, use its routing controls and verify upstream connectivity before switching traffic.

```bash
docker compose version
docker ps --format 'table {{.Names}}\t{{.Ports}}'
free -h
df -h /
ss -ltn
```

After checking capacity, run once in an unused directory. For a private repo use the SSH clone URL with a read-only deploy key on the VPS.

```bash
git clone https://github.com/shonkuweb/SellersKingERP.git "$HOME/SellersKingERP" &&
cd "$HOME/SellersKingERP" &&
bash deploy/install.sh
```

The installer uses a separate Compose project, a new persistent SQLite volume and loopback port 18371. It stops on an existing project, volume, port or .env. If only the port conflicts use `ERP_PORT=18372 bash deploy/install.sh` with a verified free port. It does not change the firewall, DNS or other sites. The application has CPU, memory and log limits. Image builds still require spare capacity.

## Domain and TLS

Create an A record for sellerskingerp.shonku.site pointing to this VPS. Only publish an AAAA record if IPv6 also routes to this server. Add a new hostname to the existing proxy with HTTPS and upstream http://127.0.0.1:18371. Preserve the Host and Authorization headers. Keep the internal port closed to public traffic. Registration is open. Apply login and signup rate limits before going live.

### Optional example for existing host Nginx on Debian or Ubuntu

Use only with sites-enabled active, Certbot and its Nginx plugin already installed, DNS pointed at this VPS and ports 80 and 443 reachable. Skip if routing is panel-managed. Check for an existing server_name or wildcard serving this domain before proceeding.

```bash
sudo nginx -T 2>&1 | grep -E 'server_name|sites-enabled'
```

If the domain is unused, run from the project root. Replace the port in the template first if changed.

```bash
(
set -eu
site=sellerskingerp.shonku.site
file=/etc/nginx/sites-available/$site
link=/etc/nginx/sites-enabled/$site
sudo nginx -t
sudo test ! -e "$file"
sudo test ! -L "$file"
sudo test ! -e "$link"
sudo test ! -L "$link"
sudo cp -n deploy/nginx.conf "$file"
sudo ln -s "$file" "$link"
if ! sudo nginx -t; then sudo unlink "$link"; exit 1; fi
sudo systemctl reload nginx
sudo certbot --nginx -d "$site" --redirect
sudo nginx -t
curl -fsS "https://$site/healthz"
)
```

Verify other sites still respond as before. Create a new ERP profile over HTTPS. Generate new keys under Profile → Store connections, one per website. Local keys are not valid here. Set STRATA_SYNC_URL to https://sellerskingerp.shonku.site/api/v1/sync. See [connector instructions](CONNECT.md) and [website agent task](WEBSITE-AGENT.md).

## Updates and rollback

Back up the persistent database using a SQLite-aware backup before updates. From the project directory run `git pull --ff-only && docker compose up -d --build --wait erp`. For initial rollback disable only the new proxy route, validate and gracefully reload that proxy, then run `docker compose stop erp`. Keep the volume. Never run global pruning commands. See [operations notes](deploy/README.md).
