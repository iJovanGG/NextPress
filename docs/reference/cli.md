# CLI reference

NextPress has a command line tool, `nextpress`, and a set of npm scripts. Run all commands from the root folder of the project.

## nextpress

```bash
npx nextpress <command> [argument]
```

| Command | What it does |
|---|---|
| [`compile <addon>`](#compile) | Compiles a plugin or a theme. |
| [`create-user <email>`](#create-user) | Creates an admin user. |
| [`provision-media`](#provision-media) | Sets up the Cloudflare media pipeline. |

An unknown command, or a command without its argument, shows the usage and exits with code 1.

### compile

```bash
npx nextpress compile <addon>
```

Compiles the addon in `nextpress/plugins/<addon>` or `nextpress/themes/<addon>`. The compile reads `src/` and writes the result to the folder of the addon, next to `src/`. The output lists each part that the compile made, for example admin pages, elements and data functions.

The running server does not see the new build automatically. After the compile, click **Reload** for the addon on the **Plugins** page or the **Themes** page of the cpanel. The command shows which page to use.

The command stops with exit code 1 in these cases:

- No folder `<addon>` is in `nextpress/plugins` or `nextpress/themes`.
- A plugin and a theme have the same name. To compile one of them, give its folder to the compile script:

  ```bash
  node scripts/compile-plugin.mjs nextpress/themes/<addon>
  ```

- The compile finds an error, for example a manifest key that is not correct or an import that `nextpress/exports` does not have.

For the parts of an addon that the compile reads, see the [addon manifest reference](addon-manifest.md).

### create-user

```bash
npx nextpress create-user <email>
```

Creates a user with the role `admin`. The command asks for the password two times. Use it to make the first user of a new site, because the login page cannot make an account.

- The command reads `DATABASE_URL` from `.env.local`. The file must exist.
- The password must have a minimum of 8 characters.
- The command stops if a user with the same email already exists.
- The name of the user is the part of the email before `@`. The user can change it in the cpanel.

To use the command in a script, send the password to standard input. Then the command does not ask for it:

```bash
echo "the-password" | npx nextpress create-user admin@example.com
```

### provision-media

```bash
npx nextpress provision-media
```

Sets up the media pipeline on your Cloudflare account. The media pipeline makes the image variants after an upload. Run this command when you deploy a new version of NextPress.

The command does these steps. Each step looks for the part first, and creates it only if it does not exist:

1. Creates the queues `nextpress-uploads`, `nextpress-results` and `nextpress-dead`.
2. Uploads the worker `nextpress-media-optimise`, which makes the image variants.
3. Uploads the worker `nextpress-media-notify`, which tells the site that the variants are ready. The command sets the secrets of this worker again, because Cloudflare does not show their values.
4. Adds an event rule to the public bucket and to the private bucket. The rule sends a message to the uploads queue when a file is uploaded.

The command always uploads the two workers again, also when they already exist. Thus the workers on Cloudflare have the code of your NextPress version.

The command reads these variables from `.env.local`:

| Variable | Use |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Access to the Cloudflare API. |
| `R2_ACCOUNT_ID` | The Cloudflare account. |
| `R2_BUCKET`, `R2_PRIVATE_BUCKET` | The buckets that get an event rule. |
| `NEXTPRESS_MEDIA_SECRET` | The secret that the notify worker sends to the site. |
| `DOMAIN_URL` | The address of the site. The notify worker sends the results to `<DOMAIN_URL>/api/media/result`. |

The command stops with exit code 1 in these cases:

- `CLOUDFLARE_API_TOKEN` is not set.
- `R2_ENDPOINT` is set. This variable sends the media to a local store, for example MinIO, which has no Cloudflare account.
- `R2_ACCOUNT_ID`, `R2_BUCKET` or `R2_PRIVATE_BUCKET` is not set.
- The worker code is not built. Run `npm run build:workers` first. `npm install` and `npm run build` also build it.
- A Cloudflare API call fails. The output names the step that failed. Run the command again after you correct the problem. The steps that were done before are not done again.

For local work you do not need this command. With `R2_ENDPOINT` set, `npm run dev` starts a local media worker.

## npm scripts

```bash
npm run <script>
```

### Set up and run

| Script | What it does |
|---|---|
| `setup` | Creates `.env.local` from `.env.example`, and generates `BETTER_AUTH_SECRET` and `NEXTPRESS_MEDIA_SECRET`. It never changes a value that is already set, so you can run it again. |
| `dev` | Starts the dev server on port 3000. If `R2_ENDPOINT` is set, it also starts the local media worker. Arguments after `--` go to `next dev`. |
| `build` | Builds the site for production. |
| `start` | Starts the production server. Run `build` first. |

### Database

All database scripts read `.env.local`.

| Script | What it does |
|---|---|
| `db:up` | Starts the PostgreSQL and MinIO containers with Docker Compose. |
| `db:down` | Stops the containers. The data stays. |
| `db:migrate` | Applies the migrations that are not applied yet. |
| `db:generate` | Makes a new migration from the changes in the schema. Give it a name: `npm run db:generate -- --name=add_x`. |
| `db:studio` | Opens Drizzle Studio, a browser tool to look at the data and change it. |

### Tests

| Script | What it does |
|---|---|
| `test` | Runs the unit tests. |
| `test:db` | Runs the database tests. PostgreSQL must run. |
| `test:all` | Runs the unit tests and the database tests. |
| `test:watch` | Runs the tests again after each change. |
| `test:compile` | Runs the tests of the addon compile. |
| `test:manifests` | Runs the tests of the manifest merge. |
| `lint` | Runs ESLint. |

### Build steps

| Script | What it does | Runs automatically in |
|---|---|---|
| `build:exports` | Builds `nextpress/exports` into `dist/`, which the addon compile uses. Run it after a change in `nextpress/exports/`. | `npm install` |
| `build:globals` | Compiles `app/globals.css` to `public/nextpress/globals.css`. | `dev`, `build` |
| `build:workers` | Builds the code of the Cloudflare media workers. | `npm install`, `build` |
| `build:worker-policy` | Writes `scripts/workers/policy.ts` from the upload limits of the site. Run it after a change in those limits. | none |
| `check:workers` | Checks the types of the worker code. | none |
