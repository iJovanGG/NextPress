# Fix addon problems

This guide lists the usual problems with an addon, from the compile to the public page. For each problem, it gives the cause and the fix.

## Where to find the error

| Step | Where the error shows |
|---|---|
| Compile | The terminal. The command stops with exit code 1. |
| Upload | Below the **Upload** button of the **Plugins** page or the **Themes** page. |
| Activation, Reload, install | In red, below the buttons on the card of the addon. |
| Render, data functions, API routes | The server log. Locally, this is the terminal of `npm run dev`. On a server, run `docker compose logs -f app` in `~/nextpress`. |

## The compile fails

The compile reads each manifest file and each source file that the manifest names. The message names the file or the manifest key. Some messages come from esbuild, and they show the source line.

| Message | Cause | Fix |
|---|---|---|
| `no plugin or theme "hello" in nextpress/plugins or nextpress/themes` | The folder name is not correct. | Use the name of the folder. |
| `manifest.json: unknown manifest key "pageElement"` | A key name is not correct. | Find the correct name in the [addon manifest reference](../reference/addon-manifest.md). |
| `manifest "version" must be semver, like 1.2.3 or 1.2.3-beta` | The version is not a semantic version. | Use the form `0.1.0`. |
| `greeting: renderFile not found at …\src\Greeting.tsx` | The file does not exist at that path. | A path is relative to the folder of its manifest file. Correct the path or move the file. |
| `No matching export in "nextpress/exports/client/index.ts" for import "db"` | A file that runs in the browser imports a name that the browser set of `nextpress/exports` does not have. | Use only the names in [In a browser bundle](../reference/exports.md#in-a-browser-bundle). To read data, call a server action. |
| `No matching export in "nextpress/exports/…" for import "…"` | The name is not on the allowlist of `nextpress/exports`. | Find the name in the [exports reference](../reference/exports.md). |
| `export "…" of a "use server" file is not a function` | A `"use server"` file exports a value that is not a function. | Move the value to a different file. Each export of a `"use server"` file must be an async function. |

A component of an element is compiled for the server and for the browser. Thus an import of a server-only name, for example `db`, fails in an element component, also without `"use client"`. Read data with `loadData`, and give it to the component as the `initialData` prop.

## The upload fails

The message says which rule the zip breaks, for example "manifest.json must be at the zip root". See [Make the zip](install-an-addon.md#2-make-the-zip) for the rules.

## The activation fails

Before NextPress activates an addon, it checks each part of the manifest against the registries. If a check fails, nothing of the addon becomes active, and the card shows the reason. When there is more than one reason, a semicolon separates them.

| Message | Cause | Fix |
|---|---|---|
| `… is already registered` or `… is already registered by "<owner>"` | Another addon, or core, uses the same name. | Put the name of your addon before the name, for example `hello:greeting-style`. |
| `duplicate …` | The manifest declares the same name two times, for example in two fragments. | Remove one declaration. |
| `… is reserved for core` | The addon declares a part that only core can declare, for example the meta tag `name:description`. | Remove the declaration. |
| `migrations failed: …` | A migration failed. The text after the colon gives the cause. The database does not change. | Correct the migration. Then compile, and activate again. |

After you fix the cause, compile the addon, and click **Activate** again.

An icon value that is not valid does not stop the activation. NextPress removes it, and the item shows a letter badge.

## A change does not show

| Change | What to do |
|---|---|
| Code, CSS, settings or labels | Compile, then click **Reload** on the card of the addon. |
| A new database migration | Compile, then click **Deactivate** and **Activate**. A Reload does not apply migrations. |
| A capability removed from a role of another owner, for example `admin` | Restart the server. A Reload or a deactivation does not remove it. |
| A new version on a server | Make a new zip with a higher version, and upload it. See [Install an addon from a zip](install-an-addon.md). |

## An element does not show

- **Not in the elements panel.** The addon is not active, or the role of the user cannot use the element. Look at `requiredRoles` in the manifest, and at the element permissions in **Users**, then **Roles**.
- **Not on the public page.** The element or its `loadData` function threw an error. NextPress leaves out the element, and the rest of the page renders. The server log has the error.
- **No style values.** The element stylesheet sets the CSS variable of the style field. Then the value of the author has no effect. Use the variable with a fallback, and do not set it. See [Write the stylesheet](write-your-first-plugin.md#4-write-the-stylesheet).

## An admin page gives "not found"

- The user does not have the `capability` of the page. Give the capability to the role of the user in the manifest.
- The URL is not correct. An admin page is at `/cpanel/adminpage/<addon>/<path>`. The path of a sub page starts with the path of its parent.
