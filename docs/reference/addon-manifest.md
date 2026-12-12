# Addon manifest reference

The manifest declares everything that an addon adds to NextPress. This page lists every key of the manifest and every field of each key.

For the terms on this page, see [GLOSSARY.md](../../GLOSSARY.md).

> NextPress is in early development. The manifest format can change without notice.

## Contents

- [Files and fragments](#files-and-fragments)
- [Value formats](#value-formats)
- [Identity keys](#identity-keys)
- [Theme keys](#theme-keys)
- [pageElements](#pageelements)
- [clientComponents](#clientcomponents)
- [Setting fields](#setting-fields)
- [adminMenuPages and adminMenuSubPages](#adminmenupages-and-adminmenusubpages)
- [apiRoutes](#apiroutes)
- [capabilities and roles](#capabilities-and-roles)
- [pageTypes](#pagetypes)
- [pageOptionGroups and pageOptions](#pageoptiongroups-and-pageoptions)
- [taxonomies, termOptions and taxonomyOptions](#taxonomies-termoptions-and-taxonomyoptions)
- [specialPages](#specialpages)
- [functionalMenuItems](#functionalmenuitems)
- [mailTemplates](#mailtemplates)
- [stylesheets](#stylesheets)
- [metaTags](#metatags)
- [topbarItems](#topbaritems)
- [Theme variables](#theme-variables)
- [colors](#colors)
- [migrations](#migrations)
- [Compiled-only fields](#compiled-only-fields)

## Files and fragments

An addon has a source folder, `src/`, and a compiled form. You write the source. The compile makes the compiled form, and NextPress loads only the compiled form.

```
nextpress/plugins/blog/
├── src/                     ← you write this
│   ├── manifest.json        ← the root manifest
│   ├── components/
│   │   ├── manifest.json    ← a fragment
│   │   └── CommentList.tsx
│   └── admin-pages/
│       ├── manifest.json    ← a fragment
│       └── PostList.tsx
├── manifest.json            ← the compile writes this
└── components/              ← the compile writes this
    ├── CommentList.mjs
    └── CommentList.server.mjs
```

To compile an addon, run:

```bash
npx nextpress compile <addon>
```

The command looks for the addon in `nextpress/plugins` and in `nextpress/themes`. Then click **Reload** on the Plugins page or on the Themes page of the cpanel.

### Fragments

Each folder under `src/` can have its own `manifest.json`. A fragment is a manifest file that is not the root manifest. The compile merges all fragments into one manifest. A key has one of three merge rules:

| Rule | Keys | Behavior |
|---|---|---|
| Root only | The [identity keys](#identity-keys) and the [theme keys](#theme-keys) | Only the root manifest can declare the key. A fragment that declares it is an error. |
| One place | `migrations` | The root manifest or one fragment can declare the key. Two declarations are an error. |
| List | All other keys | The compile joins the lists of all fragments. |

These list keys must be at the top level of a manifest file. They cannot be inside an entry of another key: `stylesheets`, `metaTags`, `topbarItems`, `specialPages` and `colors`.

### Paths

A file path in a fragment is relative to the folder of that fragment. The compile changes each path so that it is relative to the addon root.

## Value formats

### Function references

Some fields name a server function in place of a value. The format is:

```
file:<path>;function:<export>
```

For example, `"file:headerData.ts;function:loadHeader"` names the export `loadHeader` of the file `headerData.ts`. A manifest is JSON, so it cannot hold a function. It can only hold the name of one.

Each field calls its function with different arguments, and expects a different return value. The function can be `async`.

| Field | Argument | Return value |
|---|---|---|
| `loadData` of an element | An object with `settings`, `params`, `searchParams` and `documentContext`. See below. | The data for the `initialData` prop. |
| `loadData` of a theme part | The same object. `settings` holds the settings of the core Header or Footer node. | The data for the `initialData` prop. |
| `options` of a `select` field | An object with the current value of each key in `dependsOn`, by key. Without `dependsOn`, an empty object. | A list of options. An option is a string, or `{ value, label }`. |
| `process` of a `conditional` stylesheet | The [request context](exports.md#users-and-access). | `true` loads the stylesheet. Any other value does not. |
| `process` of a `dynamic` meta tag | The request context. | The text of the `content` attribute. Any value that is not a text, or an empty text, leaves out the tag. |
| `process` of a topbar item | The request context of the page or the archive. | `{ label, href }`, or nothing to hide the link. |
| `function` of a functional menu item | None. Read the request with the [exports](exports.md), for example `currentUser()`. | `{ label?, link, newTab, children }`, or `null` to hide the item. |
| `handler` of an API route | The `Request`. | A `Response`. |

The `loadData` argument has these properties:

| Property | Description |
|---|---|
| `settings` | The values of the content fields of the node, by key. |
| `params` | The values of the dynamic segments of the URL. Empty in the page builder. |
| `searchParams` | The query of the URL. Empty in the page builder. |
| `documentContext` | `"live"` on a public page, or `"builder"` in the page builder. The page builder can simulate another user and another page. A function that loads private data must return sample data for `"builder"`. |

The return value of `loadData` goes into the page HTML. Return plain data, for example objects, lists, strings, numbers, booleans and `null`. Do not return functions or class instances.

> **Rule:** If anonymous visitors see the element, and its `loadData` returns data that can change, the element must use a CDN tag. Call `addCdnTag` in `loadData`. In each action that changes the data, call `purgeCdnTag` with the same tag after the save. If you do not, Cloudflare shows the old data until the cache time ends, by default 24 hours. The settings of the node and the data of core, for example a menu from `getMenu`, need no tag of yours, because core purges them. See the guide [5. The CDN cache](../how-to/notes-plugin/5-cdn-cache.md).

When a function throws:

- `loadData`: the public page leaves out the node. The page builder shows a placeholder.
- `options`: the field shows no options. The server log gets the error.
- `process`: the stylesheet does not load, the meta tag is left out, or the topbar link does not show. The server log gets the error.
- `handler`: the caller gets the status 500 with `{ "error": "the request failed" }`. The server log gets the error.

### Icon values

A field for an icon accepts one of these forms:

| Form | Example | Meaning |
|---|---|---|
| A name | `"heading"` or `"icon:heading"` | One of the icons that core includes. |
| SVG code | `"svg:<svg …>…</svg>"` | The SVG code itself. |
| A file | `"file:icons/star.svg"` | An SVG file of the addon. Activation reads the file. |

An icon value that is not valid is reported and removed when the addon is activated. The item then shows a letter badge.

### Names

Many keys are global, so two addons can collide. Put the name of your addon before each global name, with a colon. For example, the `blog` plugin names its capability `blog:manage_posts` and its page option `blog:featured`.

An element id is always `<addon>:<element>`, in lowercase. NextPress adds the addon name itself, so an element declares only its own name.

## Identity keys

These keys describe the addon. Only the root manifest can declare them.

| Key | Required | Description |
|---|---|---|
| `name` | Yes | The addon name. The folder of the addon must have the same name. |
| `type` | Yes | `"plugin"` or `"theme"`. |
| `version` | Yes | A semantic version, for example `1.2.3` or `1.2.3-beta`. |
| `label` | No | The name that the cpanel shows. If it is missing, the cpanel shows `name`. |
| `description` | No | A short description for the plugins page or the themes page. |
| `author` | No | The author of the addon. |

```json
{
  "name": "blog",
  "type": "plugin",
  "version": "0.1.0",
  "description": "Blog posts for NextPress.",
  "author": "NextPress"
}
```

## Theme keys

Only a theme can use these keys, and only in the root manifest. Activation removes them from a plugin.

| Key | Description |
|---|---|
| `header` | The header of the theme. A [theme part](#theme-parts). |
| `footer` | The footer of the theme. A [theme part](#theme-parts). |
| `screenshot` | A `.png`, `.jpg` or `.webp` image for the themes page. The path is relative to `src/`. |
| `layoutDefaults` | A list of default layouts, one for each page type. Each entry has `pageType` and the [default files](#default-files). |
| `archiveLayoutDefaults` | A list of default archive layouts, one for each taxonomy. Each entry has `taxonomy` and the default files. Use `"*"` for the core archive layout. |
| `specialPageDefaults` | A list of default contents, one for each special page. Each entry has `specialPage` and the default files. |

The page type, the taxonomy or the special page that a default names does not need to exist yet. The default applies when it exists.

### Theme parts

A theme part is like a page element without a name and without children. The core Header and Footer elements show it.

| Field | Description |
|---|---|
| `renderFile` | The React component file. |
| `loadData` | A [function reference](#function-references). The function runs on the server before the part renders. See `loadData` in [pageElements](#pageelements). |

```json
{
  "header": {
    "renderFile": "Header.tsx",
    "loadData": "file:headerData.ts;function:loadHeader"
  }
}
```

### Default files

A default is stored in JSON files that you export from the page builder.

| Field | Description |
|---|---|
| `content` | The path of the JSON file with the default content. |
| `styles` | The path of the JSON file with the default style values. |

## pageElements

A list of elements that an author can put on a page in the page builder.

| Field | Description |
|---|---|
| `name` | Required. The element name. It must be unique in the addon. The element id is `<addon>:<name>`. |
| `label` | The name in the elements panel of the builder. |
| `icon` | An [icon value](#icon-values) for the elements panel. |
| `category` | The group in the elements panel. Without a category, the element is in "Uncategorized". |
| `renderFile` | The React component file of the element. |
| `requiredStylesheets` | A list of paths or outside URLs. Each stylesheet loads once for each page that uses the element, before the element stylesheets. Use it for CSS that several elements share. |
| `loadData` | A [function reference](#function-references). The function runs on the server before the element renders. The element gets its return value as the `initialData` prop. The return value goes into the page HTML, so return only the data that the element shows. |
| `settings` | A list of [content fields](#setting-fields) for the Content tab. |
| `styleSettings` | A list of [style fields](#style-fields) for the Style tab. |
| `sections` | An object that maps a section key to its label. The order of the keys is the display order. A key must not look like an integer, because JavaScript puts those keys first. The compile removes each section that no field uses. |
| `requiredRoles` | The roles that can use the element by default. Without this field, every role can use it. An empty list means only the admin. An admin can change this later in the cpanel. |
| `hasChildren` | `true` if the element can hold other nodes. |
| `childrenType` | An element id or a list of element ids that the element accepts as children. The default is `"*"`, all elements. |
| `childrenExclude` | An element id or a list of element ids that the element does not accept as children. This field overrides `childrenType`. |
| `initialChild` | An element id. The builder adds a node of this element when an author adds the element, so the element is never empty. |
| `maxChildren` | The maximum number of children. |
| `childWrapperClasses` | The CSS classes of the element around the children. The default is `"contents"`. |
| `agentDescription` | What the element is for. The builder assistant reads it. |
| `agentCreateHint` | What the builder assistant must do after it adds the element. |

```json
{
  "pageElements": [
    {
      "name": "addcommentform",
      "label": "Add Comment Form",
      "renderFile": "AddCommentForm.tsx",
      "requiredStylesheets": ["blog.css"],
      "settings": [
        {
          "key": "title",
          "type": "text",
          "label": "Title",
          "default": "Leave a comment",
          "maxLength": 120
        }
      ]
    }
  ]
}
```

## clientComponents

A list of `"use client"` files that other files of the addon import. A client component gets its own bundle, but it does not show in the elements panel.

You do not usually need this key. The compile finds a `"use client"` file that a server file imports, and adds it automatically.

| Field | Description |
|---|---|
| `name` | Required. Unique in the addon. |
| `renderFile` | The component file. |

## Setting fields

Page elements, page options, term options and taxonomy options all use setting fields. A setting field is one control and its value.

### Common fields

| Field | Description |
|---|---|
| `key` | Required. The key of the value. For a page option, a term option or a taxonomy option, the key is global, so put your addon name before it (`blog:featured`). |
| `type` | Required. The [control type](#control-types). |
| `label` | The label of the control. |
| `description` | Help text under the control. |
| `agentDescription` | Text that the builder assistant reads in place of `description`. |
| `default` | The value while no value is set. Style fields have no default. |
| `placeholder` | The placeholder of the input. |
| `required` | `true` makes the value necessary. Only forms read this field. |
| `disabled` | `true` makes the control read-only. |
| `condition` | A [condition](#conditions). The control shows only when the condition is true. |
| `dependsOn` | A list of other setting keys. Their current values go to the options function of the field as arguments. |
| `section` | A key of the `sections` object of the element. Only element fields use it. |

### Conditions

A condition is a group of terms. Each term compares the value of another setting with a value.

```json
{
  "condition": {
    "relation": "and",
    "terms": [
      { "name": "showBanner", "value": true },
      { "name": "layout", "operator": "in", "value": ["grid", "list"] }
    ]
  }
}
```

| Field | Description |
|---|---|
| `relation` | `"and"` or `"or"`. The default is `"and"`. |
| `terms` | A list of terms. A term can also be a group, so you can nest conditions. |
| `name` | The key of the setting to compare. |
| `operator` | `==`, `!=`, `in`, `!in`, `contains`, `!contains`, `<`, `<=`, `>` or `>=`. The default is `==`. |
| `value` | The value to compare with. |

### Control types

Each control type adds its own fields to the [common fields](#common-fields).

| Type | Value | Own fields |
|---|---|---|
| `text` | Text | `inputType` (`text`, `email`, `tel`, `url`, `password`), `autoComplete`, `regex`, `minLength`, `maxLength` |
| `textarea` | Text | `rows`, `maxLength` |
| `richtext` | Formatted text | `minHeight`, `maxLength` |
| `html` | HTML code | `rows`, `maxLength`, `highlights` |
| `css` | CSS code | `rows`, `maxLength`, `scopeKeyword`, `highlights` |
| `svg` | SVG code | `rows`, `maxLength` |
| `attributes` | HTML attributes | `rows`, `maxLength` |
| `number` | Number | `min`, `max`, `step` |
| `boolean` | `true` or `false` | `display` (`switch` or `checkbox`) |
| `select` | One option, or a list if `multiple` | `options`, `multiple` |
| `radio` | One option | `options` |
| `toggles` | A list of options | `options` |
| `date` | Date | `min`, `max` |
| `time` | Time | `min`, `max` |
| `datetime` | Date and time | None |
| `color` | Color | `alpha` |
| `length` | Number and unit | `min`, `max`, `step`, `units`, `allowAuto` |
| `dimensions` | Four lengths (top, right, bottom, left) | `min`, `max`, `units`, `labels` |
| `typography` | Font, size, weight and other text values | `exclude` |
| `gradient` | Gradient | None |
| `boxshadow` | Box shadow | None |
| `textshadow` | Text shadow | None |
| `transform` | Transform | None |
| `filter` | CSS filter | None |
| `transition` | Transition | None |
| `filepicker` | One media file | `mediaTypes` |
| `gallery` | A list of media files | `mediaTypes`, `minItems`, `maxItems` |
| `icon` | Icon, size and color | `hideSize`, `hideColor`, `hideStroke` |
| `repeater` | A list of items | `fields`, `itemTitle`, `minItems`, `maxItems` |
| `hidden` | Any value | None. The control does not show. Other code sets its value. |

The `options` field of `select`, `radio` and `toggles` is a list of options. For `select`, it can also be a [function reference](#function-references) that returns the options on the server.

The sub-fields of a `repeater` cannot use these fields: `condition`, `dependsOn`, `section` and the style field fields.

### Style fields

A style field is a setting field on the Style tab of an element. Its value becomes CSS. The element does not get the value as a prop. A style field has no `default`: the stylesheet of the element sets the default. For the default, use a [theme variable](#theme-variables), not a fixed value.

A style field uses one of these two forms.

**A CSS variable.** NextPress sets the variable on the node for each viewport. Your stylesheet uses the variable.

| Field | Description |
|---|---|
| `cssVariable` | The variable name: `--`, a lowercase letter, and then lowercase letters, digits or `-`. A `typography` field gives an object with one variable for each typography part. |
| `hoverCssVariable` | The variable that gets the hover value. Your stylesheet decides where the hover value applies. |
| `supportsDarkmode` | `true` lets the field have a dark value. |

**A CSS target.** NextPress writes the value on a selector inside the element.

| Field | Description |
|---|---|
| `cssTarget` | A descendant selector: tag names, classes, ids, spaces and `>`. Use class names that only this element uses, so that a nested element does not match. |
| `cssProperty` | The CSS property to write, for example `background-color`. Required for every type except `typography`. |
| `hasHover` | `true` writes the hover value on the `:hover` of the target. |
| `supportsDarkmode` | `true` lets the field have a dark value. |

A style field can use these control types: `select`, `number`, `length`, `color`, `dimensions`, `boxshadow`, `textshadow`, `gradient`, `filter`, `transform`, `transition` and `typography`.

```json
{
  "styleSettings": [
    {
      "key": "accent",
      "type": "color",
      "label": "Accent color",
      "cssVariable": "--accent",
      "hoverCssVariable": "--accent-hover",
      "supportsDarkmode": true
    },
    {
      "key": "titleTypography",
      "type": "typography",
      "label": "Title",
      "cssTarget": ".blog-card-title"
    }
  ]
}
```

## adminMenuPages and adminMenuSubPages

`adminMenuPages` is a list of top-level pages in the cpanel menu. `adminMenuSubPages` is a list of second-level pages.

A page is served at `/cpanel/adminpage/<addon>/<path>`.

### adminMenuPages

| Field | Description |
|---|---|
| `path` | Required. The URL segments after the addon name, for example `"list"` or `"edit/[id]"`. |
| `menuLabel` | Required. The label in the menu. |
| `adminMenuKey` | The identity of the menu item. A sub page names it as its parent. The default is the addon name. It must be unique among all addons and core. |
| `title` | The title of the page. |
| `order` | The position in the menu. Core items, page types and addon pages share one scale. Core items are 10 apart. Without `order`, the item comes after the core items. |
| `icon` | An [icon value](#icon-values). Without a valid icon, the item shows a letter badge. |
| `capability` | The capability that a user must have to see and open the page. |
| `filePath` | The React component file of the page. |
| `serverOnly` | `true` renders the page as a server component only. It can be `async` and read the database. It has no client bundle of its own. |
| `subPages` | A list of sub pages, in the form of `adminMenuSubPages`, without `parentKey`. The compile moves them to `adminMenuSubPages`. The path of the parent goes before the path of each sub page: a sub page `"new"` under the page `"list"` is served at `/cpanel/adminpage/<addon>/list/new`. |

### adminMenuSubPages

| Field | Description |
|---|---|
| `path` | Required. The URL segments after the addon name, in full. The path of the parent does not go before it. |
| `parentKey` | The `adminMenuKey` of the parent item. The parent can belong to core or to another addon. If no item has this key, the page can be opened but is not in the menu. |
| `menuLabel` | The label in the menu. Without a label, the page can be opened but is not in the menu. |
| `title`, `order`, `capability`, `filePath`, `serverOnly` | The same as for `adminMenuPages`. The `order` of a sub page applies only among its siblings. |

```json
{
  "adminMenuPages": [
    {
      "path": "list",
      "adminMenuKey": "blog",
      "title": "All Posts",
      "menuLabel": "Blog",
      "filePath": "PostList.tsx",
      "serverOnly": true,
      "capability": "blog:manage_posts",
      "subPages": [
        { "path": "new", "title": "Add Post", "menuLabel": "Add New", "order": 10, "filePath": "PostEdit.tsx" },
        { "path": "edit/[id]", "title": "Edit Post", "filePath": "PostEdit.tsx" }
      ]
    }
  ]
}
```

## apiRoutes

A list of API routes. A route is served at `/api/<path>`.

| Field | Description |
|---|---|
| `path` | Required. For example, `"comments"` is served at `/api/comments`. It can contain slashes. It must be unique among all addons. |
| `method` | Required. `GET`, `POST`, `PUT`, `PATCH` or `DELETE`. One route has one method. To accept two methods, declare two routes. |
| `handler` | Required. A [function reference](#function-references). The function gets a `Request` and returns a `Response`, like a Next.js route handler. |
| `capability` | The capability that the caller must have. Without it, any caller can use the route, also a visitor who is not logged in. |

## capabilities and roles

### capabilities

A list of capabilities that the addon declares. A declaration does not give the capability to any user. A role gives it.

| Field | Description |
|---|---|
| `name` | Required. Put your addon name before it, for example `blog:manage_posts`. |
| `label` | The name in the cpanel. The default is `name`. |

### roles

A list of roles. An entry can make a new role, or add capabilities to a role that exists. Use the name `admin` to give capabilities to administrators.

The capabilities of a role come only from the manifests of core and the active addons. An admin gives each user a role on the profile page of that user, and the manifest never changes it.

A Reload of the addon adds new capabilities and roles. A capability that the addon gave to a role of another owner, for example `admin`, stays until the server restarts, also after the addon removes it or is deactivated.

| Field | Description |
|---|---|
| `name` | Required. A new role of the addon (put the addon name before it), or a role that exists. |
| `label` | The name of a new role. |
| `capabilities` | Required. The capabilities that the role gets. |
| `capabilityType` | A short form for the capabilities of a page type. A text value gives all seven capabilities of that capability type. An object `{ "capabilityType": "<type>", "primitives": ["edit", "delete"] }` gives only the listed ones. |

The seven capabilities of a capability type `<type>` are `edit_<type>`, `edit_others_<type>`, `edit_published_<type>`, `publish_<type>`, `delete_<type>`, `delete_others_<type>` and `delete_published_<type>`.

```json
{
  "capabilities": [{ "name": "blog:manage_posts", "label": "Manage blog posts" }],
  "roles": [
    {
      "name": "admin",
      "capabilities": ["blog:manage_posts"],
      "capabilityType": "blog:blogposts"
    },
    {
      "name": "blog:contributor",
      "label": "Blog Contributor",
      "capabilities": ["blog:manage_posts"],
      "capabilityType": { "capabilityType": "blog:blogposts", "primitives": ["edit", "delete"] }
    }
  ]
}
```

## pageTypes

A list of page types.

| Field | Description |
|---|---|
| `name` | Required. Unique among all addons. It cannot be `"*"`. |
| `label` | The singular name, for example "Blog Post". |
| `pluralLabel` | The heading of the list in the cpanel, and its menu label. The default is `label`. |
| `slug` | The URL prefix. One segment. For example, `"post"` serves a page with the slug `hello` at `/post/hello`. A change of the slug moves all URLs of the page type. |
| `layout` | The [default files](#default-files) of the layout. Without a layout, the page type uses the layout of the core page type. |
| `pageTemplate` | The default files of the page template. Without it, a new page is empty. |
| `capabilityType` | The name for the seven capabilities of the page type, for example `"blog:blogposts"`. NextPress declares the seven capabilities. Without it, the page type uses the core capabilities. |
| `adminMenuOrder` | The position in the cpanel menu. |
| `adminMenuIcon` | An [icon value](#icon-values). Without it, the menu shows a letter badge. |
| `pageOptionGroups` | Page option groups of this page type. See [pageOptionGroups](#pageoptiongroups-and-pageoptions). The compile adds `pageType` to each. |
| `pageOptions` | Page options of this page type. The compile adds `pageType` to each. |

```json
{
  "pageTypes": [
    {
      "name": "blogPost",
      "label": "Blog Post",
      "pluralLabel": "Blog Posts",
      "slug": "post",
      "capabilityType": "blog:blogposts",
      "pageOptions": [
        { "key": "blog:featured", "type": "boolean", "label": "Featured post" }
      ]
    }
  ]
}
```

## pageOptionGroups and pageOptions

### pageOptionGroups

A page option group is a tab in the page settings. Groups with the same name join, so two addons can add options to one tab.

| Field | Description |
|---|---|
| `pageType` | Required at the top level. A page type name, or `"*"` for all page types. |
| `name` | Required. The name of the group. |
| `label` | The label of the tab. |
| `options` | Page options of this group. The compile adds `pageType` and `group` to each. |

### pageOptions

A page option is a [setting field](#setting-fields) with these added fields:

| Field | Description |
|---|---|
| `pageType` | Required at the top level. A page type name, or `"*"` for all page types. |
| `group` | The name of the group. Without it, the option is on the General tab. |

A key of a page option is global. Put your addon name before it.

## taxonomies, termOptions and taxonomyOptions

### taxonomies

| Field | Description |
|---|---|
| `name` | Required. Unique among all addons. |
| `slug` | Required. The URL prefix of the terms. A term is at `/<slug>/<term slug>`. |
| `pageTypes` | Required. The page types whose pages can have terms of this taxonomy. A page type that does not exist yet is kept. |
| `label` | The singular name. |
| `pluralLabel` | The plural name. |
| `routable` | `true` gives each term a public archive page. The terms of a routable taxonomy are also available in the menu editor, and a page URL can be under a term. |
| `archiveLayout` | The [default files](#default-files) of the archive layout. Only a routable taxonomy uses it. |
| `adminMenuOrder` | The position in the cpanel menu. |
| `adminMenuIcon` | An [icon value](#icon-values). It applies only when the taxonomy has its own top-level menu item. |
| `capabilities` | An object with the keys `manage`, `edit`, `delete` and `assign`. Each value is the capability for that action. The default for each key is `manage_terms`. |
| `termOptions` | Term options of this taxonomy. The compile adds `taxonomy` to each. |
| `taxonomyOptions` | Taxonomy options of this taxonomy. The compile adds `taxonomy` to each. |

### termOptions

A term option is a [setting field](#setting-fields) that each term of a taxonomy gets.

| Field | Description |
|---|---|
| `taxonomy` | Required at the top level. A taxonomy name, or `"*"` for all taxonomies. |
| `category` | The heading of the box that holds the option. Without it, the option is in the "General" box. |
| `routableOnly` | `true` shows the option only for a routable taxonomy. |

### taxonomyOptions

A taxonomy option is a setting field that belongs to the taxonomy itself, not to its terms. It has the same fields as a term option.

## specialPages

A list of special pages. A page can hold the role of a special page, for example "cart".

| Field | Description |
|---|---|
| `name` | Required. A plain name without the addon name, for example `"cart"`. |
| `label` | Required. The name that the cpanel shows. |
| `noIndex` | `true` tells search engines not to index the page, and keeps it out of the sitemap. |
| `defaultContent` | The [default files](#default-files) that the site shows while no published page holds the role. |

## functionalMenuItems

A list of menu items that NextPress builds for each request, for example a login or logout link.

| Field | Description |
|---|---|
| `name` | Required. Unique among all addons. |
| `label` | Required. The label in the menu editor. |
| `function` | Required. A [function reference](#function-references). The function returns the menu item, or `null` to hide it for this request. If the returned item has no label, the menu uses the label that the admin typed. |

## mailTemplates

A list of mails that the addon sends. An admin can change the subject and the text in the cpanel.

| Field | Description |
|---|---|
| `name` | Required. By convention `<addon>:<mail>`, for example `"blog:newComment"`. |
| `label` | Required. The name in the cpanel. |
| `description` | Required. When the site sends the mail. |
| `mailFields` | Required. The `{{tokens}}` that the subject and the text can use. A send must give a value for each one. |
| `defaultSubject` | Required. The subject. |
| `defaultContent` | Required. An object with `html` and `text`. Each value is the content, or `"file:<path>"` for a file. The `text` value can be empty: the mail then has only an HTML part. |

## stylesheets

A list of stylesheets for the public pages or the cpanel. This key must be at the top level.

| Field | Description |
|---|---|
| `name` | Required. Unique among all addons. |
| `location` | Required. `"client"` for the public pages, or `"cpanel"` for the cpanel. |
| `type` | Required. `"static"` always loads. `"conditional"` loads only when its `process` returns `true`. |
| `url` | Required. A path in the addon, or an outside URL. |
| `process` | A [function reference](#function-references). Required for `"conditional"`, and not permitted for `"static"`. It gets the request context. |
| `order` | The place in the cascade. A lower order comes first. The default is `0`. |
| `locationType` | `""` (the default) loads on every page. `"pageType:<name>"` loads a client stylesheet only on the pages of that page type. |
| `props` | More attributes for the `<link>` tag. |

## metaTags

A list of `<meta>` tags. This key must be at the top level.

| Field | Description |
|---|---|
| `location` | Required. `"client"` or `"cpanel"`. |
| `type` | Required. `"static"` uses `metaValue`. `"dynamic"` gets the value from `process` for each request. |
| `metaType` | Required. `"name"`, `"property"` or `"http-equiv"`. |
| `metaKey` | Required. For example, `"robots"` or `"og:title"`. The case of the letters does not matter. |
| `metaValue` | The value of a static tag. |
| `process` | A [function reference](#function-references). Required for `"dynamic"`. |

Core writes `name:description` and Next.js writes `name:viewport`, so an addon cannot declare these two.

## topbarItems

A list of links in the cpanel bar. This key must be at the top level.

| Field | Description |
|---|---|
| `name` | Required. Unique among core and all addons. |
| `targetType` | Required. `"*"` for all pages, or a list of `"pageType:<name>"` values. |
| `process` | Required. A [function reference](#function-references). The function returns `{ "label": "…", "href": "…" }`, or nothing to hide the link. |

## Theme variables

An admin sets the colors and the typography of the site on the **Variables** page of the cpanel. Use these values in your stylesheets, so that your elements match the rest of the site. When the admin changes a value, your elements change with it.

> **Rule:** Do not write fixed colors or fonts in an addon stylesheet. Use the theme variables. If you need a color that the site does not have, declare it in [`colors`](#colors).

### Colors

Each color is a CSS variable with the name `--color-<name>`:

| Variables | Use |
|---|---|
| `--color-background`, `--color-background-dark` | The page background |
| `--color-card`, `--color-card-dark` | The background of a card or a panel |
| `--color-border`, `--color-border-dark` | Borders |
| `--color-divider`, `--color-divider-dark` | Divider lines |
| `--color-primary`, `--color-secondary`, `--color-accent` | The brand colors |
| `--color-success`, `--color-warn`, `--color-error`, `--color-info` | Status colors |
| `--color-success-soft`, `--color-warn-soft`, `--color-error-soft`, `--color-info-soft` | Backgrounds for status messages |

A name that ends with `-dark` is the value for the dark color scheme.

```css
.blog-card {
  background: var(--color-card);
  border: 1px solid var(--color-border);
}

.blog-card-title {
  color: var(--color-primary);
}
```

Do not give a fallback value for these variables, for example `var(--color-primary, #000)`. Every public page sets them, so the compile removes the fallback.

### Typography

The typography of the site applies to these elements: the main content, `h1` to `h6`, `p`, `a`, `span`, `li`, `blockquote` and `strong`. Your elements get it automatically when they use these HTML elements. Do not set the font family, the font size or the text color of text in your stylesheet, unless the design of the element needs a different value. To let the author change the typography of a part of your element, add a [style field](#style-fields) of type `typography`.

### Your own colors

If your addon needs a color that the site does not have, do not write the color value in your stylesheet. Declare the color in [`colors`](#colors), and give it a default value in your stylesheet. The admin can then change it on the Variables page, like the site colors.

1. Declare the color in the manifest. Put your addon name at the start of the name.

   ```json
   {
     "colors": [
       { "name": "blog-highlight", "label": "Highlight", "showInColorPicker": true }
     ]
   }
   ```

2. Set the default value in a `:root` rule of your stylesheet. The variable name is `--color-` and the color name.

   ```css
   :root {
     --color-blog-highlight: #fde68a;
   }
   ```

3. Use the variable in your stylesheet.

   ```css
   .blog-featured {
     background: var(--color-blog-highlight);
   }
   ```

## colors

A list of colors on the Variables page of the cpanel. See [Your own colors](#your-own-colors). This key must be at the top level.

| Field | Description |
|---|---|
| `name` | Required. Lowercase letters, digits and `-`, and it must start with a letter. Unique among all addons. Put your addon name at the start. The CSS variable is `--color-<name>`. |
| `label` | Required. The name on the Variables page. |
| `showInColorPicker` | `true` shows the color in the color picker of the page builder. |

The declaration does not set a value. Set the default value in a `:root` rule of your stylesheet.

## migrations

The path of the folder with the database migrations of the addon. Only the root manifest or one fragment can declare it.

```json
{ "migrations": "migrations" }
```

NextPress applies the migrations only during an activation, not during a **Reload**. A deactivation or a delete does not remove the tables of the addon. See [Database migrations](../how-to/notes-plugin/2-database-migrations.md).

## Compiled-only fields

The compile writes these fields into the compiled manifest. Do not write them in the source manifest.

| Field | Where | Description |
|---|---|---|
| `clientRenderFile` | Elements, client components, admin pages, theme parts | The client bundle. |
| `serverRenderFile` | Elements, client components, admin pages, theme parts | The server build. |
| `stylesheet` | Elements, client components, admin pages, theme parts | The compiled CSS of the imports of the file. |
| `stylesheetHash` | Elements | The version of `stylesheet`. Activation writes it. |
| `serverActions` | Top level | The server actions of the `"use server"` files of the addon. |
