# Write a theme

This guide makes a theme with the name `starter`. The theme has a header with the site name and the primary menu, a footer, a global stylesheet and one color of its own. At the end, the theme also gives a default layout for pages.

A theme is an addon, like a plugin. It uses the same manifest, the same compile and the same `nextpress/exports`. A theme can also declare the header, the footer and the default layouts of the site. Only one theme is active at a time.

## What you need

- NextPress running locally. See [Start the project](../../README.md#start-the-project).
- An admin account for the cpanel.
- The guide [Write your first plugin](write-your-first-plugin.md) is useful, but not necessary.

At the end, the theme has these files:

```
nextpress/themes/starter/src/
├── manifest.json
├── Header.tsx
├── Header.module.css
├── headerData.ts
├── Footer.tsx
├── Footer.module.css
├── footerData.ts
├── global.css
└── defaults/
    └── page-layout.json
```

## 1. Write the manifest

Make the folder `nextpress/themes/starter/src`, and in it the file `manifest.json`:

```json
{
  "name": "starter",
  "type": "theme",
  "label": "Starter",
  "description": "A small theme with a header, a footer and one color.",
  "author": "You",
  "version": "0.1.0"
}
```

`name` must be the same as the name of the folder. `type` is `"theme"`. To show an image on the Themes page, add `"screenshot": "screenshot.png"` and put the image in `src/`.

## 2. Make the header

The header has two files. A data function reads the values on the server, and a component shows them.

Make the file `src/headerData.ts`:

```ts
import { getMenu, getSiteOption } from "nextpress/exports";
import type { NextpressMenuItem } from "nextpress/exports";

export interface HeaderData {
  siteName: string;
  menu: NextpressMenuItem[];
}

export async function loadHeader(): Promise<HeaderData> {
  const [siteName, menu] = await Promise.all([
    getSiteOption("site.name", ""),
    getMenu("primary"),
  ]);
  return { siteName, menu };
}
```

Make the file `src/Header.tsx`:

```tsx
import Link from "next/link";
import s from "./Header.module.css";
import type { HeaderData } from "./headerData";

export default function Header({ initialData }: { initialData?: HeaderData }) {
  const { siteName = "", menu = [] } = initialData ?? {};

  return (
    <header className={s.header}>
      <Link href="/" className={s.brand}>{siteName}</Link>
      <nav>
        <ul className={s.menu}>
          {menu.map((item) => (
            <li key={item.label}>
              {item.link ? <Link href={item.link}>{item.label}</Link> : <span>{item.label}</span>}
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
```

Make the file `src/Header.module.css`:

```css
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 24px;
  border-bottom: 1px solid var(--color-border);
}

.brand {
  font-weight: 700;
  color: var(--color-primary);
}

.menu {
  display: flex;
  gap: 24px;
  list-style: none;
}
```

Declare the header in `manifest.json`:

```json
"header": {
  "renderFile": "Header.tsx",
  "loadData": "file:headerData.ts;function:loadHeader"
}
```

The parts of the header:

- `loadData` runs on the server before the header renders. The header gets the return value as the `initialData` prop. The value goes into the page HTML, so return only the values that the header shows.
- **Data that can change needs a CDN tag.** Cloudflare caches the pages that anonymous visitors see. If `loadData` reads data of your own, call `addCdnTag` in it, and `purgeCdnTag` when the data changes. The menu needs no tag of yours, because `getMenu` adds one. See the [CDN rule](../reference/addon-manifest.md#function-references).
- `getMenu("primary")` reads the menu with the name `primary`. An admin makes the menus on the **Menus** page of the cpanel. `item.link` is `null` when the target page no longer exists.
- A CSS module (`.module.css`) gives each class a unique name, so the classes of the theme cannot affect other elements. The compile puts the CSS in a stylesheet that loads with the header.
- The colors come from [theme variables](../reference/addon-manifest.md#theme-variables), for example `--color-primary`. When an admin changes a color on the **Variables** page, the header changes with it. Do not write fixed colors.

## 3. Make the footer

Make the file `src/footerData.ts`:

```ts
import { getSiteOption } from "nextpress/exports";

export interface FooterData {
  siteName: string;
}

export async function loadFooter(): Promise<FooterData> {
  return { siteName: await getSiteOption("site.name", "") };
}
```

Make the file `src/Footer.tsx`:

```tsx
import s from "./Footer.module.css";
import type { FooterData } from "./footerData";

export default function Footer({ initialData }: { initialData?: FooterData }) {
  const year = new Date().getFullYear();
  return (
    <footer className={s.footer}>
      © {year} {initialData?.siteName}
    </footer>
  );
}
```

Make the file `src/Footer.module.css`:

```css
.footer {
  padding: 24px;
  text-align: center;
  border-top: 1px solid var(--color-border);
  background: var(--color-starter-highlight);
}
```

The footer uses the color `starter-highlight`, which the site does not have yet. Step 4 adds it.

Declare the footer in `manifest.json`:

```json
"footer": {
  "renderFile": "Footer.tsx",
  "loadData": "file:footerData.ts;function:loadFooter"
}
```

## 4. Add a global stylesheet and a color

Make the file `src/global.css`:

```css
:root {
  --color-starter-highlight: #f5f5f4;
}

body {
  margin: 0;
}
```

Declare the stylesheet and the color in `manifest.json`:

```json
"colors": [
  { "name": "starter-highlight", "label": "Highlight", "showInColorPicker": true }
],
"stylesheets": [
  { "name": "starter-global", "location": "client", "type": "static", "url": "global.css", "order": 10 }
]
```

The parts of this step:

- A `static` stylesheet with the location `client` loads on every public page.
- The `colors` entry adds **Highlight** to the **Variables** page. The admin can change it there. With `showInColorPicker`, the color is also in the color picker of the page builder.
- The declaration does not give a value. The `:root` rule in `global.css` gives the default value. The CSS variable is `--color-` and the color name.
- Put the theme name at the start of each color name, so that the name cannot be the same as a color of another addon.

Put fonts in `src/`, for example `src/fonts/`, and load them with `@font-face` in `global.css`. Use a relative URL, for example `url("./fonts/my-font.woff2")`. The compile copies the files.

## 5. Compile and activate

1. Compile the theme:

   ```bash
   npx nextpress compile starter
   ```

   The output shows the header, the footer and their data functions:

   ```
   header: Header.mjs + Header.server.mjs + Header.css
   footer: Footer.mjs + Footer.server.mjs + Footer.css
   loadData loadHeader: headerData.server.mjs
   loadData loadFooter: footerData.server.mjs
   ```

2. In the cpanel, open **Themes**. The list now shows **Starter**.
3. Click **Activate** for **Starter**. The theme that was active before becomes inactive.
4. Open the site. The header shows the site name and the primary menu, and the footer has the Highlight color.

After each change, compile again and click **Reload** for **Starter** on the Themes page.

The header and the footer show only in a layout that contains the core **Header** and **Footer** elements. The core page layout contains both. An admin can add them to any layout from the **Theme Parts** group of the page builder.

## 6. Give a default layout

A theme can give the default layout of a page type. The site uses it when no layout of that page type is saved.

1. In the cpanel, open **Templates**. Set the filter **Type** to "layout", and click the name of the layout of the page type `page`. The page builder opens the layout.
2. Make the layout that you want.
3. Click **Settings** in the toolbar. The **Layout settings** dialog opens.
4. Click **Export page content**. The browser copies one JSON object, with `content` and `styles`.
5. Put the value of `content` in the file `src/defaults/page-layout.json`. If the layout has style values, put the value of `styles` in a second file, for example `src/defaults/page-layout.styles.json`.
6. Declare the default in `manifest.json`:

   ```json
   "layoutDefaults": [
     { "pageType": "page", "content": "defaults/page-layout.json", "styles": "defaults/page-layout.styles.json" }
   ]
   ```

7. Compile, and click **Reload**.

The content file is a list of nodes. A simple page layout looks like this:

```json
[
  { "key": "header-1", "elementId": "core:header", "props": {}, "settings": {}, "children": [] },
  { "key": "content-1", "elementId": "core:pagecontent", "props": {}, "settings": { "name": "main" }, "children": [] },
  { "key": "footer-1", "elementId": "core:footer", "props": {}, "settings": {}, "children": [] }
]
```

Things to know about defaults:

- A saved layout always comes first. If the site already has a saved layout for the page type, the theme default does not show. To use the default, the admin opens the layout from **Templates**, clicks **Reset to default** in **Layout settings**, and saves the layout.
- NextPress gives the nodes new keys when the theme loads, so the keys in the file do not matter.
- An element id without an addon name, for example `"herolead"`, means an element of the theme. Write core elements with `core:`, for example `"core:header"`. The export already writes full ids.
- A theme can also give `archiveLayoutDefaults` (one for each taxonomy, or `"*"` for the core archive layout) and `specialPageDefaults` (one for each special page). They use the same files. See [Theme keys](../reference/addon-manifest.md#theme-keys).

## Next steps

- A theme can declare page elements, like a plugin. The default theme `nextpress-2026` has several, for example **Hero Lead** and **Icon Box**. See [Write your first plugin](write-your-first-plugin.md).
- For all manifest keys, see the [addon manifest reference](../reference/addon-manifest.md).
- For the functions that a theme can import, see the [exports reference](../reference/exports.md).
