# Write your first plugin

This guide shows how to make a small plugin with one page builder element. The element shows a greeting. The author can change the name in the Content tab and the text color in the Style tab.

You need:

- NextPress running on your computer. See [Start the project](../../README.md#start-the-project).
- An admin login for the cpanel.
- Some knowledge of React and CSS.

For the full list of manifest keys, see the [addon manifest reference](../reference/addon-manifest.md).

## 1. Make the plugin folder

A plugin is a folder in `nextpress/plugins/`. The folder name is the plugin name. You write the source files in a `src/` folder:

```
nextpress/plugins/hello/
└── src/
    ├── manifest.json
    ├── Greeting.tsx
    └── greeting.css
```

## 2. Write the manifest

The manifest tells NextPress what the plugin adds. Make the file `src/manifest.json`:

```json
{
  "name": "hello",
  "type": "plugin",
  "version": "0.1.0",
  "label": "Hello",
  "description": "A greeting element.",
  "pageElements": [
    {
      "name": "greeting",
      "label": "Greeting",
      "icon": "text",
      "category": "Hello",
      "renderFile": "Greeting.tsx",
      "settings": [
        {
          "key": "name",
          "type": "text",
          "label": "Name",
          "default": "World",
          "maxLength": 60
        },
        {
          "key": "showDate",
          "type": "boolean",
          "label": "Show today's date"
        }
      ],
      "styleSettings": [
        {
          "key": "color",
          "type": "color",
          "label": "Text color",
          "cssVariable": "--hello-color"
        }
      ]
    }
  ]
}
```

The parts of this manifest:

- `name` must be the same as the folder name.
- `type` and `version` are necessary. The version must be a semantic version, for example `0.1.0`.
- `pageElements` declares one element. Its id is `hello:greeting`: NextPress puts the plugin name before the element name.
- `settings` are the fields of the Content tab. The element gets their values in the `settings` prop.
- `styleSettings` are the fields of the Style tab. The element does not get their values. NextPress writes each value into the CSS variable that `cssVariable` names.

## 3. Write the element

The element is a normal React component. Make the file `src/Greeting.tsx`:

```tsx
import "./greeting.css";

export default function Greeting({ settings = {} }: { settings?: Record<string, unknown> }) {
  const name = String(settings.name ?? "World");
  const showDate = settings.showDate === true;

  return (
    <>
      <p className="hello-greeting">Hello, {name}!</p>
      {showDate && <p className="hello-date">{new Date().toDateString()}</p>}
    </>
  );
}
```

The component must be the default export. Import React hooks from `"react"` as usual. NextPress gives the plugin the same React that the app uses.

## 4. Write the stylesheet

Make the file `src/greeting.css`:

```css
.hello-greeting {
  color: var(--hello-color, var(--color-primary));
  font-size: 2rem;
  font-weight: 700;
}
```

Two rules apply here:

- **Use the CSS variable of the style field, with a fallback.** Do not set `--hello-color` in your stylesheet. NextPress sets it on the element when the author picks a color. If your stylesheet also sets it, your value hides the value of the author.
- **Use the theme variables for the fallback.** `--color-primary` is a color that the admin sets on the Variables page. Your element then matches the rest of the site. See [Theme variables](../reference/addon-manifest.md#theme-variables).

Use class names that only your plugin uses, for example names that start with `hello-`. Other elements on the page cannot then match your rules by mistake.

## 5. Compile the plugin

Run this command in the project folder:

```bash
npx nextpress compile hello
```

The output is:

```
compiling "hello" (1 file(s))
  greeting: Greeting.mjs + Greeting.server.mjs + Greeting.css
wrote …\nextpress\plugins\hello\manifest.json
compiled -- press Reload on /cpanel/plugins to pick it up
```

The compile writes the compiled files next to `src/`: a client bundle, a server build, the CSS and the compiled manifest. Do not change these files. The next compile writes them again.

## 6. Activate the plugin

1. Open the cpanel and go to **Plugins** (`/cpanel/plugins`).
2. Find **Hello** in the list. Its state is "inactive".
3. Click **Activate**.

If the activation fails, the plugins page shows the problem, for example a field with a wrong value. See [Fix addon problems](fix-addon-problems.md).

## 7. Use the element

1. Open a page in the page builder.
2. In the elements panel, open the **Hello** group.
3. Drag **Greeting** onto the page.
4. Select the element. On the Content tab, change **Name** and turn on **Show today's date**.
5. On the Style tab, change **Text color**.
6. Save the page, and open it on the public site.

## 8. Change the plugin

After each change in `src/`:

1. Compile the plugin again with `npx nextpress compile hello`.
2. On the plugins page, click **Reload** for the plugin.

The page builder and the public pages then use the new version.

## Next steps

- Put the plugin on another site. See [Install an addon from a zip](install-an-addon.md).
- Load data on the server before the element renders, for example from the database. See `loadData` in [pageElements](../reference/addon-manifest.md#pageelements). If anonymous visitors see the element, add a CDN tag to that data, and purge the tag when the data changes. Else Cloudflare shows old data. See [5. The CDN cache](notes-plugin/5-cdn-cache.md).
- Put the settings into groups on the tabs with `sections`.
- Add a page type, an admin page or an API route. See the [addon manifest reference](../reference/addon-manifest.md).
- Build a larger plugin with roles, a database table, admin pages and a form. See the [notes plugin guides](notes-plugin/README.md).
- Read the source of the default theme in `nextpress/themes/nextpress-2026/src/`. Its elements use many types of settings.
