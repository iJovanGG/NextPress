# Architecture overview

This page shows how the main parts of NextPress connect. It follows a server from its start to a rendered page. Then it shows the cpanel, the addons, the caches, the CDN cache and the media pipeline. For the reasons behind each part, it links to the [architecture decisions](../adr/). The [glossary](../../GLOSSARY.md) defines the terms.

## The parts

NextPress is one Next.js app. The code has two main folders:

- `app/` holds the Next.js routes. Most route files are short. They call into `nextpress/`.
- `nextpress/` holds the core: the registries, the routing, the page builder, the database queries, the addon managers and more.

The app uses these outside services:

| Service | Use |
|---|---|
| PostgreSQL | All the data: pages, routes, terms, users, options, addon records. |
| Cloudflare R2 | The media files, the page stylesheets and the addon zips. MinIO takes its place for local work. |
| Cloudflare workers and queues | They check each upload and make the image variants. |
| Cloudflare CDN, optional | It keeps a copy of the public pages. See [The CDN cache](#the-cdn-cache). |
| SMTP, optional | The mail. |
| An OpenAI-compatible API, optional | The builder assistant. |

## Server start

Next.js runs [instrumentation.ts](../../instrumentation.ts) one time for each server process, before the first request. It does these steps in this order:

1. **Publishes the host modules.** Core puts its own instances of React, react-dom, `next/link` and other modules on `globalThis`. Addon code uses these instances, so that the core and the addons make one React tree. See [ADR 0001](../adr/0001-addons-load-outside-the-bundler.md).
2. **Registers the core.** Core fills the registries with its own parts: the core elements, the page type `page`, the roles, the special pages and more.
3. **Registers the methods.** Addon code can call the methods of `nextpress/exports` from the time that it loads.
4. **Loads the addons.** The boot manager reads the addon records from the database. It downloads the zip of each active uploaded addon from R2, and unpacks it. Then it imports the compiled files of each active addon, and adds the parts from its manifest to the registries.
5. **Starts the outbox.** From this point, the instance receives the changes that other instances make. See [Caches and instances](#caches-and-instances).
6. **Loads the element permissions and the form mails.** They need the roles and the elements from steps 2 and 4.
7. **Starts the timed jobs:** the upload sweep, the outbox cleanup and, when the CDN purge is on, the CDN purge job.

## The registries

A registry is an in-memory list of the parts that exist on this instance. [nextpressRegistries.ts](../../nextpress/registries/nextpressRegistries.ts) holds all of them, for example the elements, the page types, the taxonomies, the admin pages, the API routes, the stylesheets and the themes.

The core and the active addons fill the registries at start. When an admin activates or deactivates an addon, the addon manager adds or removes its parts while the server runs.

The registry decides which parts exist. A database record names a part by its name, with no foreign key. If an addon is not active, the records that name its parts stay in the database, but have no effect. For example, the pages of an inactive page type give "not found". When the addon is active again, the pages come back. See [ADR 0002](../adr/0002-the-registry-is-the-inventory.md).

## A public request

The catch-all route [app/[...slug]/page.tsx](../../app/[...slug]/page.tsx) serves every public page. A real route file always comes first, so `/cpanel`, `/login` and the other app routes do not go through it.

1. **Resolve the route.** `resolveRoute` finds the URL in the `routes` table with one lookup. The result is a page, an archive, or nothing. An old URL is a redirect row, and gives a redirect to the current URL. See [ADR 0005](../adr/0005-one-route-row-for-each-url-segment.md) and [ADR 0010](../adr/0010-ltree-for-the-route-and-term-trees.md).
2. **Check the page.** A draft gives "not found". A page whose page type is not in the registry also gives "not found".
3. **Compose the page.** `composePage` loads the layout of the page type. The layout is the saved layout, or the default of the active theme, or nothing. The content of the page goes into the regions of the layout. Content for a region that the layout does not have is not shown.
4. **Make the request context.** The context holds the page, its page options and the current user. Element code and node filters read it during the render.
5. **Add the stylesheets.** The page gets the stylesheets of the active addons, the stylesheet of each element that it uses, the layout stylesheet, the page stylesheet and the theme variables. See [ADR 0007](../adr/0007-style-values-become-a-page-stylesheet.md).
6. **Render the nodes.** `PageRenderer` walks the tree of nodes. For each node it does these steps:
   1. It checks the node filters, and leaves out a node that the visitor must not see.
   2. It finds the element in the registry.
   3. It runs the `loadData` function of the element, if the element has one. The result goes into the page HTML, so the browser does not request the data again.
   4. It renders the element.

   An error in one element leaves out that element only. The rest of the page renders.

An archive follows the same steps, with the archive layout of the taxonomy in place of the page layout.

Next.js also serves `sitemap.xml` and `robots.txt`. The sitemap lists the published pages at each request. The sitemap and the sitemap line of `robots.txt` use `DOMAIN_URL` as the address of the site.

## The cpanel

The cpanel is at `/cpanel`. Three checks protect it:

1. [proxy.ts](../../proxy.ts) sends a visitor without a session cookie to `/login`. This check reads only the cookie, so it is fast, but a fake cookie passes it.
2. The layout of the cpanel checks the session in the database.
3. Each server action checks the session and the capability again.

The cpanel has two groups of routes:

- `(panel)` has the admin screens: pages, media, menus, forms, users, options, plugins, themes and the admin pages of addons. An addon admin page is at `/cpanel/adminpage/<addon>/<path>`. The admin page registry finds its component.
- `(builder)` has the page builder and the form builder. The page builder opens a page by its id, not by its slug. See [ADR 0004](../adr/0004-the-page-builder-identifies-a-page-by-id.md).

When an admin saves a page, the server stores the content and the style values in separate columns. Then it makes the page stylesheet from the style values, and puts the file in R2.

## Addons

An addon is a plugin or a theme. Its source is in `src/`, and its `manifest.json` declares its parts. Next.js does not compile addon code, because an admin installs an addon while the site runs. These steps take its place:

1. **Compile.** `npx nextpress compile <addon>` compiles the addon with esbuild. The compile changes the imports of React and of `next/*` to the host modules on `globalThis`. It makes a server file and, where necessary, a browser file for each component. See the [CLI reference](../reference/cli.md#compile).
2. **Install.** An admin uploads a zip of the compiled addon in the cpanel. The server checks the zip, and stores it in the private R2 bucket. Then it unpacks the zip into `nextpress/plugins/<addon>` or `nextpress/themes/<addon>`. The addons in the repository skip this step, because the Docker build compiles them.
3. **Activate.** The addon manager imports the compiled files, and adds the parts to the registries. If the addon has database migrations, they run first.

The server serves the files of an addon from these routes:

| Route | What it serves |
|---|---|
| `/plugin/...`, `/theme/...` | The browser files and the stylesheets of an addon. |
| `/api/...` | The API routes of an addon. |
| `/actions/<id>` | The server actions of an addon. |
| `/webhooks/...` | The webhook routes of an addon. |

Only one theme is active at a time. It gives the header and the footer, the default layouts, and the base stylesheets and colors. See the [theme guide](../how-to/write-a-theme.md).

## Caches and instances

Each instance keeps caches in its own memory, for example the site options, the menus, the forms and the page content. The registries are also in memory. When an admin saves a change or activates an addon, the other instances must clear or reload their copy.

The change and a message go into the database in one transaction. The message is a row in the `outbox_events` table. Each instance reads the rows that it did not apply yet, and updates its caches. Thus no instance misses a change, also after a restart. See [ADR 0006](../adr/0006-an-outbox-table-for-messages-between-instances.md).

One instance is the normal setup. Set `NEXTPRESS_MULTI_INSTANCE=1` only when more than one process serves the site.

## The CDN cache

Cloudflare can keep a copy of each public page, so most visits do not reach the server. Set `CDN_CACHE=1` to turn it on. The other CDN variables are in the [deploy guide](../how-to/deploy.md#4-add-the-github-secrets).

The cached copy is the same for every visitor. For this reason, the server HTML holds nothing that is different for each visitor. For example, the color mode comes from a script in `<head>`, which reads the cookie in the browser.

### CDN tags

A CDN tag names one thing that a page shows, in the form `name:value`. For example, `menu:main` is on each page that shows the menu `main`. When that thing changes, a purge of its tag removes all the pages that show it.

1. **The render records the tags.** During the render of a public page, core and element code call `addCdnTag`. After the response, the server writes the tags of the path to the `route_cdn_tags` table. A render for a logged-in user records nothing.
2. **The proxy allows the cache.** [proxy.ts](../../proxy.ts) lets Cloudflare cache a path only when the table has its tags. Thus a purge can always find a cached page. The first visit to a path is not cached, and the second visit can be.
3. **The headers.** The proxy sets `Cloudflare-CDN-Cache-Control` to `CDN_CACHE_HOURS`. It also sets `Cache-Tag` with the stored tags, the tag `page`, and one path tag for each level of the path. A request with a session cookie gets neither header.

Core uses these tags:

| Tag | On a page that | Purged when |
|---|---|---|
| `page` | Is cached. Every cached page has it. | A change has an effect on every page: a site option, the SEO options, the active theme, the theme variables, a plugin that is activated or deactivated. |
| `path:/a`, `path:/a/b` | Has this path or a path below it. The home page has `homepage` instead. | A page or a term is saved, moved or deleted. The purge also removes the pages below its URL. |
| `pageType:<type>` | Is of this page type. | The layout of the page type is saved. |
| `layout:<name>` | Uses this page template. | The layout is saved. |
| `archiveLayout:<taxonomy>` | Is an archive of this taxonomy. | The archive layout or the taxonomy is saved. |
| `pageList:<type>` | Lists the pages of this page type, for example an archive. | A page of this type is published, unpublished or deleted. |
| `menu:<name>` | Shows this menu. | The menu or a page in it changes. |
| `form:<id>` | Shows this form. | The form is created, saved or deleted. |

An addon can add its own tags with `addCdnTag`, and purge them with `purgeCdnTag`. The name `path` is reserved. See the [exports reference](../reference/exports.md#cdn-cache).

### The purge

A purge has two parts, so that a change does not wait for Cloudflare:

1. **In the request.** The change deletes the stored rows that have the tag. Then it adds the purge to the `cdn_purge_actions` table, the purge queue.
2. **In the CDN purge job.** The timed job `core:cdn-purge` sends the queued purges to the Cloudflare API after `CDN_PURGE_DELAY_SECONDS`. Only one instance sends at a time. The job sends at most `CDN_PURGE_REQUESTS_PER_MINUTE` requests, each with at most `CDN_PURGE_TAGS_PER_REQUEST` tags. A failed request stays in the queue, and the job sends it again.

The job stops when the queue stays empty. A new purge wakes it on every instance.

A render can start before a change and end after it. If the render finds that its stored tags are gone, it queues a purge of its path again. Thus Cloudflare does not keep the old page.

The purge is on only when `CDN_CACHE=1`, `CLOUDFLARE_CACHE_PURGE_TOKEN` and `CLOUDFLARE_ZONE_ID` are set. With only `CDN_CACHE=1`, Cloudflare caches the pages, but a changed page stays old until `CDN_CACHE_HOURS` ends.

### In the cpanel

- **Options**, then **CDN** shows if the purge is on, the number of queued purges and the time of the last request to Cloudflare. Its **Purge everything** button clears the whole Cloudflare cache, also the addon files, the build files and the images.
- The **Advanced** tab of the page settings in the page builder has a **Delete cache** button. It purges the saved URL of the page and the pages below it.

## Media

The browser uploads a file directly to R2, with an address that the server signs. The app does not receive the file itself.

1. R2 sends an event to the queue `nextpress-uploads`.
2. The worker `nextpress-media-optimise` checks the file, and makes the image variants.
3. The worker `nextpress-media-notify` posts the result to `/api/media/result`.
4. The app marks the upload as ready. Only this post makes an upload ready.

The upload sweep fails an upload that gets no result. For local work, a local process takes the place of the workers, and MinIO takes the place of R2. See [ADR 0009](../adr/0009-cloudflare-r2-for-media-and-minio-for-local-work.md). `npx nextpress provision-media` sets up the queues and the workers. See the [CLI reference](../reference/cli.md#provision-media).
