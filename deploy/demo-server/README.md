# New RIMS on the NCoS server, next to the old RIMS

Server: `ssh -p 2223 root@102.164.37.14` (CentOS 8, Virtualmin, Apache 2.4, MariaDB 10.3, Docker).
Address: `https://demo.rims.com.ng` (DNS on WhoGoHost, A record to 102.164.37.14).

This is how the demo was deployed in December 2026. The old RIMS
(`/home/mount-point/rims/public_html`, database `rims`) is never changed: its database is read
with a read-only login and its folder is mounted read-only.

| What | Where |
|---|---|
| Code (from a `git archive`) | `/home/mount-point/rims-v2/app` (`app/COMMIT` names the commit) |
| Settings and secrets | `/home/mount-point/rims-v2/backend.env`, `db-passwords.env` |
| Logs, sessions, framework files | `/home/mount-point/rims-v2/storage` |
| Uploaded archives | `/home/mount-point/rims-v2/upload` |
| Staff photos and documents | ncos-cdn (`https://s3.tutornest.ng`), bucket `rims`, folders `photos/` and `education/` |
| Frontend | `/home/demo.rims.com.ng/public_html` (Virtualmin site) |
| Database | `rims_v2` on the same MariaDB (the migration joins old and new tables in one query) |
| API container | `rims-v2-api-1`, on `127.0.0.1:8090` only; Apache passes `/api/` and `/up` to it |
| Backups | `/home/mount-point/backups` |

**Never:**

- run `php artisan db:seed` without `--class`: the full seeder creates sample super-admins with
  the password `password`;
- run `docker system prune` or restart Docker: the mail server (Mailcow) runs in Docker here;
- type or paste a secret into a chat or a command line: use the hidden `read -rsp` prompts below.

Run the `docker compose` commands from `/home/mount-point/rims-v2/app/deploy/demo-server`.
From anywhere else they fail with `no configuration file provided`.

## 1. On the PC: build the code archive and the frontend

From `rims-dev`, on the branch to deploy. `core.autocrlf=false` keeps Linux line endings:
with Windows line endings `backend.env` and the shell scripts break on the server. The SQL
dumps in `backend/` hold staff data and are left out.

```bash
mkdir -p /c/Users/HP/rims-v2-upload
git -c core.autocrlf=false archive --prefix=app/ -o /c/Users/HP/rims-v2-upload/rims-app-$(git rev-parse --short HEAD).tar.gz HEAD backend deploy ':(exclude)backend/*.sql'
```

Build the frontend against the server address (the API address is fixed at build time):

```bash
cd frontend-new && npm ci && VITE_API_URL=https://demo.rims.com.ng/api/v1 npm run build
tar -czf /c/Users/HP/rims-v2-upload/frontend-dist.tar.gz -C dist .
```

Create the folder on the **server** first (Windows scp does not create it):

```bash
mkdir -p /home/mount-point/rims-v2/upload && chmod 700 /home/mount-point/rims-v2
```

Then upload the files from PowerShell on the PC:

```powershell
scp -P 2223 C:\Users\HP\rims-v2-upload\rims-app-<commit>.tar.gz C:\Users\HP\rims-v2-upload\frontend-dist.tar.gz root@102.164.37.14:/home/mount-point/rims-v2/upload/
```

## 2. Back up the old database

```bash
mkdir -p /home/mount-point/backups && chmod 700 /home/mount-point/backups
mysqldump --single-transaction --quick --routines --triggers -u rims -p rims \
  | gzip > /home/mount-point/backups/rims-old-$(date +%F-%H%M).sql.gz
zcat "$(ls -t /home/mount-point/backups/rims-old-*.sql.gz | head -1)" | tail -1    # must say "-- Dump completed"
```

If the password is mistyped the dump file is about 20 bytes: delete it with `rm -f` and repeat.

## 3. Folders

```bash
mkdir -p /home/mount-point/rims-v2/storage/app/public /home/mount-point/rims-v2/storage/app/private \
  /home/mount-point/rims-v2/storage/framework/cache/data /home/mount-point/rims-v2/storage/framework/sessions \
  /home/mount-point/rims-v2/storage/framework/views /home/mount-point/rims-v2/storage/logs
chown -R 33:33 /home/mount-point/rims-v2/storage     # www-data inside the container
```

## 4. Database and logins

Passwords are generated on the server and kept in a root-only file; they are never typed or shown.
`mysql -u root -p` asks for the MariaDB root password.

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
- Both logins only work from the container network `172.30.77.0/24`, never from the internet.

## 5. Code and settings

```bash
cd /home/mount-point/rims-v2
tar -xzf upload/rims-app-<commit>.tar.gz && echo <commit> > app/COMMIT
cp app/deploy/demo-server/backend.env.example backend.env
. ./db-passwords.env
sed -i "s|^APP_KEY=.*|APP_KEY=base64:$(openssl rand -base64 32)|; s|^DB_PASSWORD=.*|DB_PASSWORD=$DB_PASSWORD|; s|^RIMS_OLD_DB_PASSWORD=.*|RIMS_OLD_DB_PASSWORD=$RIMS_OLD_DB_PASSWORD|" backend.env
chown root:33 backend.env && chmod 640 backend.env
grep -c $'\r' backend.env                               # must print 0 (no Windows line endings)
grep -E '^[A-Z_]+=$' backend.env | cut -d= -f1          # names only: R2_BUCKET and the two CDN keys
```

Never print `backend.env` itself, or a `grep` that shows values: it holds the APP_KEY and passwords.

### Files on the CDN

The `rims` project and its key are created on the CDN server (`scripts/add-project.sh rims`).
Read the secret there, without showing anything else:

```bash
awk -F'\t' '$1=="rims"{print $3}' /opt/ncos-cdn/secrets/identities.tsv     # on the CDN server
```

Then on this server, enter it at a hidden prompt:

```bash
cd /home/mount-point/rims-v2
read -rsp 'CDN secret key: ' CDN_SECRET; echo
sed -i "s|^PUBLIC_DISK=.*|PUBLIC_DISK=cdn|; s|^CDN_ACCESS_KEY_ID=.*|CDN_ACCESS_KEY_ID=<access key id>|; s|^CDN_SECRET_ACCESS_KEY=.*|CDN_SECRET_ACCESS_KEY=$CDN_SECRET|" backend.env
unset CDN_SECRET
curl -s https://s3.tutornest.ng/nginx-healthz; echo     # ok: the CDN is reachable
```

After the container is up (step 6), check that the app can write, read and delete on the CDN:

```bash
docker compose exec -T api php artisan tinker --execute='$d=Storage::disk("public"); $d->put("healthcheck.txt","ok"); echo $d->get("healthcheck.txt")." / deleted: ".($d->delete("healthcheck.txt")?"yes":"no").PHP_EOL;'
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

At start the container runs the migrations on `rims_v2` and syncs permissions. If it cannot
reach MariaDB, check the grants in step 4 and `docker compose logs api`. After changing
`backend.env`, recreate the container: `docker compose up -d --force-recreate api`.

## 7. Reference data

```bash
for s in ZoneSeeder StateSeeder PrisonSeeder LGASeeder BloodGroupSeeder BloodGenotypeSeeder \
  ComplexionSeeder HairColourSeeder DegreeTypeSeeder RankingSeeder LevelSeeder MaritalStatusSeeder \
  WorkDistributionSeeder TrainingInstituteSeeder DirectorateSeeder StatusSeeder PermissionSeeder RoleSeeder; do
  docker compose exec -T api php artisan db:seed --class="$s" --force || break
done
```

Expected counts: zones 18, states 37, prisons 242, LGAs 774, rankings 19, levels 17, roles 2,
permissions 38, users 0, staff 0.

## 8. Migrate staff and admins (old database is only read)

### Staff

```bash
docker compose exec api php artisan app:migrate-rims-data-command --stats
docker compose exec api php artisan app:migrate-rims-data-command --dry-run --skip-education --no-interaction
docker compose exec api php artisan app:migrate-rims-data-command --skip-education --no-interaction
```

`--skip-education` skips the bundled `rims-staff.sql` dump (February 2026). Qualifications
in the live `qualifications` table are migrated with the staff either way. December 2026:
33,270 staff, 0 failed.

**Staff passwords.** The old system stored most passwords empty, the rest as unsalted SHA-256 or
MD5. Every staff password is set to the staff member's **service number**; staff are told
to sign in and change it:

```bash
docker compose exec api php artisan staff:reset-passwords --force
```

(The app still accepts an old SHA-256 or MD5 password and upgrades it to bcrypt at login, in
case a reset is ever skipped.)

### Admins

The old `admin` accounts become `users` with the `super-admin` role, as they are: same emails,
all super-admin. Rows with an invalid email are skipped (`40736@o` in December 2026). Inactive
old accounts stay inactive.

```bash
docker compose exec api php artisan rims:migrate-legacy-admins --dry-run    # table: email, account type, password format
docker compose exec api php artisan rims:migrate-legacy-admins
```

The old admin passwords were not bcrypt, so the command printed temporary ones. All admins were
then given one chosen password, typed at a hidden prompt (the `hashed` cast on `User` hashes it):

```bash
read -rsp 'New admin password: ' ADMIN_PW; echo
docker compose exec -T -e ADMIN_PW="$ADMIN_PW" api php artisan tinker --execute='
App\Models\User::whereHas("roles", fn ($q) => $q->where("slug", "super-admin"))->get()
  ->each(function ($u) { $u->password = getenv("ADMIN_PW"); $u->save(); echo $u->email.PHP_EOL; });'
unset ADMIN_PW
```

Admins must change it at their first sign-in.

```bash
chown -R 33:33 /home/mount-point/rims-v2/storage     # after any root command in the container
```

## 9. Copy photos and documents to the CDN

The command copies each `staff.photo` and `staff_education.url` file from the old folder to the
`public` disk (the CDN, with `PUBLIC_DISK=cdn`), into `photos/` and `education/`, and points
the row at the new copy. Rows already imported are skipped, so it is safe to run again.

```bash
docker compose exec api php artisan rims:import-legacy-files --source=/legacy --dry-run
```

The real run takes a while, so run it in the background and write a log:

```bash
docker compose exec -d api sh -c 'php artisan rims:import-legacy-files --source=/legacy > storage/logs/import-files.log 2>&1'
```

Check progress (one `Copied:` line for photos, a second one for documents when finished):

```bash
grep Copied /home/mount-point/rims-v2/storage/logs/import-files.log
docker compose exec -T api php artisan tinker --execute='echo App\Models\Staff::where("photo","like","photos/%")->count()." photos, ".App\Models\StaffEducation::where("url","like","education/%")->count()." documents".PHP_EOL;'
```

If the count stops rising and there is no second `Copied:` line, start it again with
`--only=education` (or `--only=photos`); it continues where it stopped.

December 2026: photos copied 19,720, not found 2,066, failed 0; documents copied 68, failed 0.
The 2,066 missing photo files do not exist in the old folder; their rows keep the old path
(no picture shown). `--clear-missing` empties those columns instead.

```bash
chown -R 33:33 /home/mount-point/rims-v2/storage
```

## 10. Website in Virtualmin

Create the site from SSH. Website and SSL only: DNS is at WhoGoHost and the app has its own
database. Virtualmin requests the Let's Encrypt certificate itself and renews it.

```bash
virtualmin list-domains --name-only | grep -x demo.rims.com.ng || echo "not there yet - OK"
virtualmin create-domain --domain demo.rims.com.ng --pass "$(openssl rand -hex 16)" --desc "RIMS v2 demo" --unix --dir --web --ssl
virtualmin list-domains --domain demo.rims.com.ng --multiline | grep -E "Username|HTML directory|SSL cert expiry"
```

Frontend:

```bash
tar -xzf /home/mount-point/rims-v2/upload/frontend-dist.tar.gz --no-same-owner -C /home/demo.rims.com.ng/public_html
chown -R demo.rims.com.ng:demo.rims.com.ng /home/demo.rims.com.ng/public_html
```

Back up Apache's configuration before editing:

```bash
cp -a /etc/httpd/conf/httpd.conf /home/mount-point/backups/httpd.conf.$(date +%F-%H%M)
```

Apache directives, in the Virtualmin panel (`https://102.164.37.14:10000`, domain
`demo.rims.com.ng` selected):

1. **Services > Configure SSL Website > Edit Directives**: paste the lines of
   `apache-directives.conf` at the very end (the editor shows only the inside of the
   `<VirtualHost>` block), **Save**.
2. **Services > Configure Website** (the plain, port 80 one) **> Edit Directives**: add at the
   end, **Save**. This redirects http to https; Let's Encrypt renewals still use http.

```
RewriteEngine on
RewriteCond %{REQUEST_URI} !^/\.well-known/
RewriteRule ^/(.*)$ https://demo.rims.com.ng/$1 [R=301,L]
```

(`virtualmin modify-web --ssl-redirect` does not exist in this Virtualmin version.)

```bash
httpd -t && systemctl reload httpd && echo RELOADED
```

If `httpd -t` reports an error, Apache is not reloaded and the other sites keep running.
The warning `Could not reliably determine the server's fully qualified domain name` is harmless.

## 11. Check

```bash
for u in http://demo.rims.com.ng/login https://demo.rims.com.ng/ https://demo.rims.com.ng/up https://demo.rims.com.ng/login; do printf '%-40s %s\n' "$u" "$(curl -s -o /dev/null -w '%{http_code}' "$u")"; done
curl -s -X POST -H 'Accept: application/json' -H 'Content-Type: application/json' -d '{"service_no":"0000000","password":"wrong"}' -w '\nHTTP %{http_code}\n' https://demo.rims.com.ng/api/v1/staff/login
```

Expected: 301 for http, 200 for the rest, then `Invalid login details` with HTTP 422.
(A plain `curl` GET to an API address without `Accept: application/json` gives 500,
`Route [login] not defined`: the browser app always sends the header, so this is not a fault.)

In the browser: sign in as an admin, open a staff record with a photo and one with a
certificate, then sign in on the staff login with a service number as both username and
password.

## Capacity (heavy login traffic)

The `perf/demo-server-capacity` changes add Redis (sessions, cache, queue, rate limits), 120
PHP-FPM workers, a photo cache in the container's nginx and `BCRYPT_ROUNDS=10`. They need the
Redis settings in `backend.env` (see `backend.env.example`) and a rebuild:
`docker compose up -d --build`.

120 workers can open about 125 database connections; MariaDB's default limit is 151 for all
sites together. Copy `mariadb-capacity.cnf` to `/etc/my.cnf.d/zz-rims-capacity.cnf` and
restart MariaDB **at a quiet hour**: the restart briefly stops the database for every site on
this server (old RIMS, CIMS, Armory, Cases, NC, Swaptify).

```bash
mysql -u root -p -N -e "show variables where Variable_name in ('max_connections','innodb_buffer_pool_size')"
```

## Database access from a PC

Use an SSH tunnel instead of connecting to port 3306 directly:

```powershell
ssh -p 2223 -N -L 3307:127.0.0.1:3306 root@102.164.37.14
```

then connect a database tool to `127.0.0.1`, port `3307`. (HeidiSQL, DBeaver and Workbench
also have a built-in SSH tunnel option: SSH host `102.164.37.14`, port `2223`, database host
`127.0.0.1`, port `3306`.)

Port 3306 is currently reachable from the internet (firewalld `public` zone allows
1025-65535). The Docker networks are in the `docker` zone, so it can be closed for the
internet only without affecting the containers. Test first (runtime only, undone by
`firewall-cmd --reload`), then add `--permanent` once the old and new RIMS still work:

```bash
firewall-cmd --zone=public --add-rich-rule='rule port port="3306" protocol="tcp" reject'
```

## Cut-over to rims.corrections.gov.ng (later)

1. Put the old RIMS in maintenance (stop edits).
2. Back up both databases. Drop and recreate `rims_v2` and restart the container.
3. Empty `photos/` and `education/` in the CDN bucket, otherwise the import makes a second copy
   of every file:

   ```bash
   docker compose exec -T api php artisan tinker --execute='$d=Storage::disk("public"); $d->deleteDirectory("photos"); $d->deleteDirectory("education"); echo "emptied".PHP_EOL;'
   ```

4. Re-run steps 7 to 9, so changes made in the old system meanwhile are included. This resets
   every staff and admin password again: anything changed on the demo is lost. Tell users.
5. Point `rims.corrections.gov.ng` at the new frontend (rebuild it with the new API URL, and
   update `APP_URL`, `FRONTEND_URL` and `SANCTUM_STATEFUL_DOMAINS` in `backend.env`).
6. Remove the `RIMS_OLD_*` lines from `backend.env`, the `/legacy` mount from
   `docker-compose.yml`, and `DROP USER 'rims_legacy_ro'@'172.30.77.%'`.
