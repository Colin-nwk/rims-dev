# New RIMS on the NCoS server, next to the old RIMS

Server: `ssh -p 2223 root@102.164.37.14` (CentOS 8, Virtualmin, Apache, MariaDB 10.3, Docker).
Address: `https://demo.rims.com.ng` (DNS on WhoGoHost, A record to 102.164.37.14).

The old RIMS (`/home/mount-point/rims/public_html`, database `rims`) is never changed:
its database is read with a read-only login and its folder is mounted read-only.

| What | Where |
|---|---|
| Code (git clone) | `/home/mount-point/rims-v2/app` |
| Settings and secrets | `/home/mount-point/rims-v2/backend.env`, `db-passwords.env` |
| Uploads and migrated files | `/home/mount-point/rims-v2/storage` |
| Uploaded bundles | `/home/mount-point/rims-v2/upload` |
| Frontend | the Virtualmin site's `public_html` |
| Database | `rims_v2` on the same MariaDB (the migration joins old and new tables in one query) |
| API container | `rims-v2-api`, on `127.0.0.1:8090` only |
| Backups | `/home/mount-point/backups` |

Never run `php artisan db:seed` without `--class`: the full seeder creates sample
super-admins with the password `password`. Never run `docker system prune` or restart
Docker: the mail server (Mailcow) runs in Docker on this server.

## 1. On the PC: build the bundle

From `rims-dev`, once the branch is committed:

```powershell
git bundle create C:\Users\HP\rims-v2-upload\rims.bundle feature/legacy-file-import
```

Build the frontend against the server address and pack it:

```bash
cd frontend-new && npm ci && VITE_API_URL=https://demo.rims.com.ng/api/v1 npm run build
tar -czf /c/Users/HP/rims-v2-upload/frontend-dist.tar.gz -C dist .
```

Upload (create the parent folder first; scp creates `upload` itself):

```bash
mkdir -p /home/mount-point/rims-v2 && chmod 700 /home/mount-point/rims-v2     # on the server
```

```powershell
scp -P 2223 -r C:\Users\HP\rims-v2-upload root@102.164.37.14:/home/mount-point/rims-v2/upload
```

On the server, `ls /home/mount-point/rims-v2/upload` must show `rims.bundle` and
`frontend-dist.tar.gz` directly (not inside another folder).

## 2. Back up the old database

```bash
mkdir -p /home/mount-point/backups && chmod 700 /home/mount-point/backups
mysqldump --single-transaction --quick --routines --triggers -u rims -p rims \
  | gzip > /home/mount-point/backups/rims-old-$(date +%F-%H%M).sql.gz
zcat /home/mount-point/backups/rims-old-*.sql.gz | tail -1    # must say "-- Dump completed"
```

## 3. Folders

```bash
mkdir -p /home/mount-point/rims-v2/upload \
  /home/mount-point/rims-v2/storage/app/public /home/mount-point/rims-v2/storage/app/private \
  /home/mount-point/rims-v2/storage/framework/cache/data /home/mount-point/rims-v2/storage/framework/sessions \
  /home/mount-point/rims-v2/storage/framework/views /home/mount-point/rims-v2/storage/logs
chmod 700 /home/mount-point/rims-v2
chown -R 33:33 /home/mount-point/rims-v2/storage     # www-data inside the container
```

## 4. Database and logins

Passwords are generated on the server and kept in a root-only file; they are never typed or shown.
`mysql -u root -p` asks for the MariaDB root password (Virtualmin keeps it in
`/etc/webmin/mysql/config`, line `pass=`).

```bash
cd /home/mount-point/rims-v2 && umask 077
printf 'DB_PASSWORD=%s\nRIMS_OLD_DB_PASSWORD=%s\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" > db-passwords.env
. ./db-passwords.env
mysql -u root -p <<SQL
CREATE DATABASE rims_v2 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'rims_v2'@'172.30.77.%' IDENTIFIED BY '$DB_PASSWORD';
GRANT ALL PRIVILEGES ON rims_v2.* TO 'rims_v2'@'172.30.77.%';
CREATE USER 'rims_legacy_ro'@'172.30.77.%' IDENTIFIED BY '$RIMS_OLD_DB_PASSWORD';
GRANT SELECT ON rims.* TO 'rims_legacy_ro'@'172.30.77.%';
GRANT SELECT ON rims_v2.* TO 'rims_legacy_ro'@'172.30.77.%';
SQL
umask 022
```

- `rims_v2` (the app) can only reach the new database.
- `rims_legacy_ro` (the migration) can only read; it also reads `rims_v2.staff`
  because the migration compares both in one query.

## 5. Code and settings

```bash
cd /home/mount-point/rims-v2
git clone -b feature/legacy-file-import upload/rims.bundle app
cp app/deploy/demo-server/backend.env.example backend.env
. ./db-passwords.env
sed -i "s|^APP_KEY=.*|APP_KEY=base64:$(openssl rand -base64 32)|; s|^DB_PASSWORD=.*|DB_PASSWORD=$DB_PASSWORD|; s|^RIMS_OLD_DB_PASSWORD=.*|RIMS_OLD_DB_PASSWORD=$RIMS_OLD_DB_PASSWORD|" backend.env
chown root:33 backend.env && chmod 640 backend.env
grep '=$' backend.env          # left empty: R2_BUCKET and the two CDN keys only
```

## 6. Start the API

Read-only pre-checks first; each must pass:

```bash
docker compose version                       # v2.x
ss -ltn | grep ':8090 ' || echo "8090 free"
docker network inspect $(docker network ls -q) --format '{{.Name}} {{range .IPAM.Config}}{{.Subnet}} {{end}}' | grep 172.30.77 || echo "172.30.77.0/24 free"
httpd -M 2>/dev/null | grep -E 'headers|proxy_http'   # both listed
```

```bash
cd /home/mount-point/rims-v2/app/deploy/demo-server
docker compose up -d --build
docker compose logs -f api          # wait for "Starting Nginx...", then Ctrl+C
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8090/up    # 200
```

At start the container runs the migrations on `rims_v2` and syncs permissions.
If it cannot reach MariaDB, check the grants in step 4 and `docker compose logs api`.

## 7. Reference data and the first admin

```bash
cd /home/mount-point/rims-v2/app/deploy/demo-server
for s in ZoneSeeder StateSeeder PrisonSeeder LGASeeder BloodGroupSeeder BloodGenotypeSeeder \
  ComplexionSeeder HairColourSeeder DegreeTypeSeeder RankingSeeder LevelSeeder MaritalStatusSeeder \
  WorkDistributionSeeder TrainingInstituteSeeder DirectorateSeeder StatusSeeder PermissionSeeder RoleSeeder; do
  docker compose exec -T api php artisan db:seed --class="$s" --force || break
done
```

Create one super-admin (change the name and email; the password is shown once, save it):

```bash
ADMIN_PW=$(openssl rand -base64 18); echo "Admin password: $ADMIN_PW"
docker compose exec -T -e ADMIN_PW="$ADMIN_PW" api php artisan tinker --execute='
$u = App\Models\User::create(["name" => "RIMS Admin", "email" => "admin@corrections.gov.ng", "password" => bcrypt(getenv("ADMIN_PW")), "email_verified_at" => now()]);
$u->roles()->sync([App\Models\Role::where("slug", "super-admin")->value("id")]);
echo "created user ".$u->id.PHP_EOL;'
unset ADMIN_PW
chown -R 33:33 /home/mount-point/rims-v2/storage
```

## 8. Migrate the data (old database is only read)

First check how the old system stored passwords (prints only the first 4 characters):

```bash
mysql -u rims -p rims -e "SELECT LEFT(pwrd,4) prefix, LENGTH(pwrd) len, COUNT(*) n FROM staff GROUP BY prefix, len ORDER BY n DESC LIMIT 8;"
```

- `$2y$` with length 60: bcrypt, staff keep their passwords.
- Anything else (for example 32 hex characters = MD5): the new app cannot check them and
  login fails; decide on a reset before the site is used.
- Empty: the migration gives those staff the password `password`; decide on a reset
  (`staff:reset-passwords` sets each to the service number) before the site is used.

```bash
docker compose exec api php artisan app:migrate-rims-data-command --stats
docker compose exec api php artisan app:migrate-rims-data-command --dry-run --skip-education --no-interaction
docker compose exec api php artisan app:migrate-rims-data-command --skip-education --no-interaction
```

`--skip-education` skips the bundled `rims-staff.sql` dump (February 2026). Qualifications
in the live `qualifications` table are migrated with the staff either way.

### Admin logins

The 4 old `admin` accounts become `users` with the `super-admin` role. Old bcrypt passwords are
kept, so admins sign in with the password they already use. Any other password format gets a
random temporary password, printed once: give it to its owner. Inactive old accounts stay
inactive. Emails already in `users` are skipped.

```bash
docker compose exec api php artisan rims:migrate-legacy-admins --dry-run    # table: email, account type, password format
docker compose exec api php artisan rims:migrate-legacy-admins
```

If all old admins migrate with their passwords, the admin made in step 7 is optional; skip it
or deactivate it later.

## 9. Migrate photos and documents

```bash
docker compose exec api php artisan rims:import-legacy-files --source=/legacy --dry-run
docker compose exec api php artisan rims:import-legacy-files --source=/legacy
chown -R 33:33 /home/mount-point/rims-v2/storage
find /home/mount-point/rims-v2/storage ! -user 33 | head      # must print nothing
```

These commands run as root in the container (root is needed to read the old folder), so
the `chown` gives the files back to the web user. Repeat it after any later root command.

It copies each `staff.photo` and `staff_education.url` file from the old folder into
`storage/app/public/photos` and `.../education`, and points the row at the new copy.
Rows already imported are skipped, so it is safe to run again. Files it cannot find are
listed; add `--clear-missing` to empty those columns.

## 10. Website in Virtualmin

1. **Create Virtual Server**: domain `demo.rims.com.ng`, features: Apache website and
   SSL website only (no DNS, mail, MySQL). Note the home directory it shows.
2. **Server Configuration > SSL Certificate > Let's Encrypt**: request for
   `demo.rims.com.ng` only.
3. **Web Configuration > Website Redirects** (or SSL options): redirect HTTP to HTTPS.
4. **Web Configuration > Configure Website (SSL, port 443) > Edit Directives**: paste
   `apache-directives.conf` before `</VirtualHost>`, save, **Apply Changes**.
5. Frontend into the site's `public_html` (replace `<home>`):

```bash
tar -xzf /home/mount-point/rims-v2/upload/frontend-dist.tar.gz -C <home>/public_html
chown -R --reference=<home>/public_html <home>/public_html
httpd -t && systemctl reload httpd
```

## 11. Check

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://demo.rims.com.ng/up          # 200
curl -s -o /dev/null -w '%{http_code}\n' https://demo.rims.com.ng/staff        # 200 (index.html)
```

Then sign in with the admin, open a few staff records, their photos and a certificate.

## Cut-over to rims.corrections.gov.ng (later)

1. Put the old RIMS in maintenance (stop edits).
2. Back up both databases. Drop and recreate `rims_v2`, empty
   `storage/app/public/photos` and `storage/app/public/education` (otherwise the import
   makes a second copy of every file), restart the container, re-run steps 7 to 9, so
   changes made in the old system meanwhile are included.
3. Point `rims.corrections.gov.ng` at the new frontend (rebuild it with the new API URL).
4. Remove the `RIMS_OLD_*` lines from `backend.env`, the `/legacy` mount from
   `docker-compose.yml`, and `DROP USER 'rims_legacy_ro'@'172.30.77.%'`.
