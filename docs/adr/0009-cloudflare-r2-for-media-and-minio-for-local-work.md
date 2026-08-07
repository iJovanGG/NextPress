# Cloudflare R2 for media, and MinIO for local work

Media files are in Cloudflare R2, because its free tier is good. Cloudflare workers check each upload, make the image variants, and post the result to a webhook of the app. Only that post makes an upload ready.

For local work, MinIO takes the place of R2. A local process takes the place of the workers: it receives the MinIO event, runs the real worker code, and posts the upload result to the same webhook. A developer can thus test uploads with no Cloudflare account and with no access to the real bucket.

## Consequences

- The worker code must run both in Cloudflare and in the local process. The local process imports the worker files and does not copy their rules.
