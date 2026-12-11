# Deploy NextPress

This guide puts NextPress on a Linux server. A GitHub Actions workflow builds a Docker image, and a push to `main` deploys it. Caddy, a web server, gets an HTTPS certificate for your domain automatically.

## How the deployment works

At each push to `main`, the workflow [.github/workflows/deploy.yml](../../.github/workflows/deploy.yml) does these steps:

1. Builds the Docker image and pushes it to the GitHub container registry (`ghcr.io`). The build also compiles each addon in the repository.
2. Applies the database migrations.
3. Runs `provision-media`, which sets up the Cloudflare media pipeline. See the [CLI reference](../reference/cli.md#provision-media).
4. Writes the `.env` file from the GitHub secrets.
5. Copies `.env`, `docker-compose.yml` and `Caddyfile` to the server with SSH, and starts the new image.

The server runs two containers: the app and Caddy. The database and the media storage are not on the server:

- **PostgreSQL** is a separate service. The app and the GitHub runner both connect to it.
- **Cloudflare R2** keeps the media files and the addon zips. At each start, the app downloads the zip of each active uploaded addon from R2. Thus a new deployment does not lose an addon that an admin installed in the cpanel.

## What you need

- A Linux server that you can reach with SSH, with a minimum of 1 GB RAM. The setup script is for Debian and Ubuntu. On another distribution, install Docker yourself.
- A domain, with an A record that points to the IP address of the server.
- A PostgreSQL database. The GitHub runner must be able to connect to it from the internet, because the runner applies the migrations.
- A Cloudflare account with R2.
- The NextPress repository on GitHub, in your account.

## 1. Use your own image name

The image name contains the GitHub account of the original repository. Change `ghcr.io/ijovangg/nextpress` to `ghcr.io/<your-account>/nextpress` in these two files:

- `.github/workflows/deploy.yml`, in `IMAGE`
- `deploy/docker-compose.yml`, in `image`

Write the account name in lowercase letters. The registry does not accept capital letters.

## 2. Prepare the server

1. Open ports 80 and 443 in the firewall of the server, or of your hosting provider.
2. Copy the setup script to the server:

   ```bash
   scp deploy/setup-vm.sh <user>@<server>:
   ```

3. On the server, run the script:

   ```bash
   sh setup-vm.sh
   ```

   The script installs Docker, adds a 2 GB swap file and makes the folder `~/nextpress`.

4. Log out, and log in again. Then Docker works without `sudo`.

The script uses `sudo`, so the user must be able to run it. The workflow logs in over SSH as the same user, but it does not use `sudo`.

## 3. Set up Cloudflare R2

1. Make two buckets, for example `nextpress-media` and `nextpress-private`.
2. Turn on public access for the media bucket. Keep public access off for the private bucket. The private bucket holds the addon zips and the private form uploads.
3. Make an R2 API token with write and delete rights on both buckets. Keep the access key id and the secret access key.
4. Add a CORS rule to both buckets. The browser uploads files directly to R2, so R2 must accept the request from your site:

   ```json
   [
     {
       "AllowedOrigins": ["https://example.com"],
       "AllowedMethods": ["GET", "PUT"],
       "AllowedHeaders": ["Content-Type", "If-None-Match", "x-amz-meta-*"]
     }
   ]
   ```

   Use the address of your site in `AllowedOrigins`. The page builder assistant needs `GET` to draw the media images in a capture.

5. Make a Cloudflare user API token for `provision-media`, with these 3 permissions on your account:
   - Workers Scripts Edit
   - Queues Edit
   - Workers R2 Storage Edit

You do not make the queues, the workers or the event rules of the buckets. `provision-media` makes them at each deployment.

## 4. Add the GitHub secrets

In the repository on GitHub, open **Settings**, then **Secrets and variables**, then **Actions**. Add these secrets.

**The server:**

| Secret | Value |
|---|---|
| `VM_HOST` | The IP address or the host name of the server. |
| `VM_USER` | The SSH user. |
| `VM_SSH_KEY` | The private SSH key of that user, the full file. |
| `SITE_ADDRESS` | The domain that Caddy serves, for example `example.com`. Caddy gets the certificate for it. |

**The app:**

| Secret | Value |
|---|---|
| `DATABASE_URL` | The connection string of PostgreSQL, for example `postgres://user:password@host:5432/nextpress`. |
| `BETTER_AUTH_SECRET` | A random secret, for example from `openssl rand -base64 32`. It signs the session cookies. If you change it, all users must log in again. |
| `NEXTPRESS_MEDIA_SECRET` | A second random secret. The media workers send it back with each result. |
| `DOMAIN_URL` | The public address of the site, for example `https://example.com`. The login, the media workers, the canonical tags, `sitemap.xml` and `robots.txt` use it. |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | The keys of a Cloudflare Turnstile widget (**Turnstile**, then **Add widget** in the Cloudflare dashboard). Without them, forms have no bot check. Do not use the test keys from `.env.example`. |

**R2:**

| Secret | Value |
|---|---|
| `R2_ACCOUNT_ID` | The Cloudflare account id. It is the hex subdomain in the S3 API address of a bucket. |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | The keys of the R2 API token. |
| `R2_BUCKET` | The name of the media bucket. |
| `R2_PRIVATE_BUCKET` | The name of the private bucket. |
| `R2_PUBLIC_BASE_URL` | The public address of the media bucket. No slash at the end. The build puts this value into the browser code. If you change it, deploy again. |
| `CLOUDFLARE_API_TOKEN` | The user API token from step 3. |

**Optional:**

| Secrets | Without them |
|---|---|
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` | The site cannot send mail. |
| `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY` and the other `AI_*` secrets | The page builder shows no assistant. |
| `CDN_CACHE` (set it to `1`), `CLOUDFLARE_CACHE_PURGE_TOKEN`, `CLOUDFLARE_ZONE_ID` | Cloudflare does not cache the pages, or a changed page stays old for up to 24 hours. The token is an API token with only the **Cache Purge** permission on the zone. The zone id is on the overview page of the zone. |
| `CDN_CACHE_HOURS`, `CDN_PURGE_DELAY_SECONDS`, `CDN_PURGE_REQUESTS_PER_MINUTE`, `CDN_PURGE_TAGS_PER_REQUEST` | The defaults are 24, 10, 5 and 100. |

[.env.example](../../.env.example) explains each variable.

## 5. Deploy

Push to `main`, or open **Actions** on GitHub and run the workflow **Deploy**. The first run takes some minutes, because the build has no cache yet.

When the run is done, open `https://<your-domain>`. The first request can take some seconds while Caddy gets the certificate.

If a step fails, open the run on GitHub. The log names the step. A failed build or migration does not change the site, because the workflow starts the new image only at the end.

## 6. Create the first admin user

On the server, run:

```bash
cd ~/nextpress
docker compose exec app node bin/nextpress.mjs create-user you@example.com
```

The command asks for the password. Then log in at `https://<your-domain>/login`.

## Update the site

Push to `main`. The workflow builds a new image, applies the new migrations and starts the image. The site is not available for some seconds while the app container starts again.

To change a secret, change it on GitHub, and run the workflow again. The server does not read the GitHub secrets itself.

## Look at the logs

On the server:

```bash
cd ~/nextpress
docker compose logs -f app
```

## Things to know

- The workflow runs one deployment at a time. A second push waits until the first deployment is done.
- The workflow tags each image with the commit sha, as well as `latest`. To go back to an earlier version, push a revert commit. The migrations do not go back automatically.
- The workflow sets `CLIENT_IP_HEADER` to `x-forwarded-for`, because Caddy writes that header. The rate limit of forms reads the visitor IP from it. If you put a second proxy in front of Caddy, for example Cloudflare, change the value in `deploy.yml`. See the comment in [.env.example](../../.env.example).
- A secret value cannot contain a single quote (`'`). The workflow stops with an error if it finds one.
- Without a domain, set `SITE_ADDRESS` to `:80`. Caddy then serves plain HTTP on the IP address. Use this only for a test, because the login sends a password.
