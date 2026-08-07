# NextPress

NextPress is a content management system built on Next.js. You make pages in a visual page builder, and you extend the site with addons. An addon is a plugin or a theme.

NextPress is source-available under the [Elastic License 2.0](LICENSE), with an additional permission for agencies. See [Licence](#licence).

> **Status:** NextPress is in early development (version 0.1.0). The addon API and the database schema can change without notice. Do not use it for production sites yet.

## Features

**Page builder**

- A visual editor with drag and drop, undo and redo, copy and paste, and a context menu.
- Core elements: container (flex and grid), heading, text, button, image, gallery, carousel, video, icon, accordion, tabs, counter, form, menu and more.
- Style values for each viewport (Desktop, Notebook, Tablet, Mobile), with hover values and dark values. NextPress makes a CSS file for each page when you save it.
- Node filters: show or hide a part of the page for each visitor, for example only for logged-in users.
- An optional AI assistant that adds and changes elements from a text request. It works with any API that is compatible with the OpenAI API.

**Content**

- Page types, for example blog posts or products, each with its own URL prefix, layout and page options.
- Taxonomies and nested terms, with archive pages.
- Layouts with regions, page templates and archive layouts, all made in the page builder.
- Special pages, for example the home page, the login page and the "not found" page.
- Routes with automatic redirects: when you change a slug, the old URL continues to work.
- Menus, a form builder with file uploads, and mail templates.
- SEO options for each page, a sitemap and `robots.txt`.

**Administration**

- A control panel (cpanel) for pages, media, menus, forms, users and site options.
- Roles and capabilities, and a setting for which roles can use each element.
- A media library with image variants and video.
- Bot checks with Cloudflare Turnstile, and rate limits.

**Addons**

- Plugins add elements, page types, taxonomies, admin pages, API routes, server actions and more.
- Themes give the header, the footer, the default layouts and the base styles.
- An admin installs an addon from a zip file in the cpanel. The site does not need a new build.

## Technology

Next.js 16, React 19, PostgreSQL, Drizzle ORM, better-auth and Tailwind CSS 4. Media files are stored in Cloudflare R2, or in a local MinIO store for development.

## Requirements

- Node.js 24 or later
- Docker, for the local PostgreSQL and MinIO containers

## Start the project

1. Install the packages:

   ```bash
   npm install
   ```

2. Create `.env.local`. The command copies `.env.example`, which already has the values for the local containers, and generates `BETTER_AUTH_SECRET` and `NEXTPRESS_MEDIA_SECRET`. It never changes a value that is already set.

   ```bash
   npm run setup
   ```

3. Start PostgreSQL and MinIO:

   ```bash
   npm run db:up
   ```

4. Apply the database migrations:

   ```bash
   npm run db:migrate
   ```

5. Create the first admin user. The command asks for a password.

   ```bash
   npx nextpress create-user you@example.com
   ```

6. Start the dev server:

   ```bash
   npm run dev
   ```

Open http://localhost:3000 for the site, and http://localhost:3000/login for the control panel.

## Configuration

All settings are environment variables. [.env.example](.env.example) lists each one with a comment. The local defaults work without a change. These parts are optional:

| Part | Variables | Without them |
|---|---|---|
| Cloudflare R2 | `R2_*`, `CLOUDFLARE_API_TOKEN` | Media files go to the local MinIO store. |
| Email | `SMTP_*` | The site cannot send mail, for example password reset mail. |
| Bot checks | `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Forms skip the bot check. The local defaults are the Cloudflare test keys, which always pass. Do not use them in production. |
| AI assistant | `AI_*` | The page builder shows no assistant. |
| More than one app instance | `NEXTPRESS_MULTI_INSTANCE=1` | NextPress expects one instance. |

To set up the Cloudflare media workers and queues, run `npx nextpress provision-media`.

## Addons

Plugins go in `nextpress/plugins/`, and themes go in [nextpress/themes/](nextpress/themes/). Each addon has a `manifest.json` that declares what it adds. The repository includes one addon: the default theme, `nextpress-2026`.

To compile an addon after a change, run `npx nextpress compile <addon>`. Then click **Reload** on the Plugins page or the Themes page of the cpanel. To put an addon on a site that runs somewhere else, see [Install an addon from a zip](docs/how-to/install-an-addon.md).

## Tests

```bash
npm test          # unit tests
npm run test:db   # database tests (PostgreSQL must run)
npm run test:all  # both
```

## Deployment

NextPress runs on any Linux server with SSH and Docker. A GitHub Actions workflow builds the image and deploys it at each push to `main`. Caddy gets an HTTPS certificate automatically. The site needs a PostgreSQL database and Cloudflare R2. See [Deploy NextPress](docs/how-to/deploy.md).

## Documentation

- [GLOSSARY.md](GLOSSARY.md) defines the terms that NextPress uses, for example page type, region and node.
- [docs/explanation/architecture.md](docs/explanation/architecture.md) shows how the main parts of NextPress connect, from the server start to a rendered page.
- [docs/adr/](docs/adr/) records the main architecture decisions and their reasons.
- [docs/reference/addon-manifest.md](docs/reference/addon-manifest.md) lists every key of the addon manifest.
- [docs/reference/exports.md](docs/reference/exports.md) lists the functions and components that an addon can import.
- [docs/reference/cli.md](docs/reference/cli.md) lists the `nextpress` commands and the npm scripts.
- [docs/how-to/write-your-first-plugin.md](docs/how-to/write-your-first-plugin.md) shows how to make a plugin with one page builder element.
- [docs/how-to/write-a-theme.md](docs/how-to/write-a-theme.md) shows how to make a theme with a header, a footer, a color and a default layout.
- [docs/how-to/install-an-addon.md](docs/how-to/install-an-addon.md) makes a zip of an addon and installs it on a running site.
- [docs/how-to/fix-addon-problems.md](docs/how-to/fix-addon-problems.md) lists the usual compile, upload and activation errors and their fixes.
- [docs/how-to/deploy.md](docs/how-to/deploy.md) puts NextPress on a Linux server.
- [docs/how-to/notes-plugin/](docs/how-to/notes-plugin/README.md) builds a plugin with roles and capabilities, a database table, admin pages and a form.

## Contributing

Contributions are not accepted yet. To report a security problem, see [SECURITY.md](SECURITY.md).

## Licence

NextPress is licensed under the [Elastic License 2.0](LICENSE), with an additional permission. In short:

- You can use, change and share NextPress, also for commercial work.
- You can build and host websites with NextPress for your clients, and give them access to the control panel.
- You cannot offer NextPress to third parties as a hosted or managed service, for example a platform where anyone can sign up and run their own NextPress site.

This summary is not the licence. The [LICENSE](LICENSE) file has the full terms.
