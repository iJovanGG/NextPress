# Exports reference

This page lists everything that an addon can import from NextPress. An addon imports only from these five entry points:

| Entry point | Content | Where it works |
|---|---|---|
| [`nextpress/exports`](#nextpressexports) | Data, users, site options, forms on the server, uploads, mail, storage, dates | Server code. A browser bundle gets [a smaller set](#in-a-browser-bundle). |
| [`nextpress/exports/admin`](#nextpressexportsadmin) | Components for cpanel pages | Server and browser |
| [`nextpress/exports/form`](#nextpressexportsform) | Form components and control functions | Server and browser |
| [`nextpress/exports/input-controls`](#nextpressexportsinput-controls) | Input control components | Server and browser |
| [`nextpress/exports/components`](#nextpressexportscomponents) | Date components and the rich text renderer | Server and browser |

Do not import other NextPress files. The compile does not bundle `nextpress/exports` into a server build. Node loads the copy of the app at run time, so the addon uses the database connection and the state of the app.

Each entry point is an allowlist. If a name is not on this page, an addon cannot use it.

For React, `next/link`, `next/navigation`, `next/image`, `next/form`, `next/script` and `next/dynamic`, import the packages as usual. The compile changes these imports so that the addon uses the copy of the app.

## nextpress/exports

### Database

| Name | Description |
|---|---|
| `db` | The Drizzle database client of the app. |
| `and`, `asc`, `between`, `count`, `desc`, `eq`, `exists`, `gt`, `gte`, `ilike`, `inArray`, `isNotNull`, `isNull`, `like`, `lt`, `lte`, `ne`, `not`, `notInArray`, `or`, `sql` | The Drizzle query operators. Import them from here, not from `drizzle-orm`. |
| `DbExecutor` (type) | `db`, or the `tx` of a `db.transaction()`. |

These core tables are exported, with their row types:

| Table | Row types |
|---|---|
| `pages` | `Page`, `NewPage`, `PageStatus`. Also `pageStatusEnum` and `pageStatuses`. |
| `templates` | `Template`, `NewTemplate` |
| `media` | `Media`, `NewMedia`, `MediaStatus`, `MediaVariant`, `MediaVariants`. Also `mediaStatusEnum` and `mediaStatuses`. |
| `addons` | `Addon`, `NewAddon`, `AddonStatus`, `AddonType`. Also `addonStatusEnum`, `addonStatuses`, `addonTypeEnum` and `addonTypes`. |
| `terms` | `Term` |
| `pageTerms` | `PageTerm` |
| `siteOptions` | `SiteOption`, `NewSiteOption` |
| `user` | `User`, `NewUser` |

The tables `account`, `session` and `verification` are not exported, because they hold password hashes and session tokens.

Prefer the functions below to direct queries on core tables. The functions apply the rules of core, for example routes and published status.

Example:

```ts
import { db, eq, pages } from "nextpress/exports";

const drafts = await db.select({ id: pages.id }).from(pages).where(eq(pages.status, "draft"));
```

### Users and access

| Function | Description |
|---|---|
| `currentUser(): Promise<{ userId, userRole } \| undefined>` | The user of the current request. `undefined` when nobody is logged in. |
| `currentUserCan(capability): Promise<boolean>` | `true` when the user of the current request has the capability. `false` when nobody is logged in. |
| `getRequestContext<T>(): T \| undefined` | The state of the current request. See below. |

`getRequestContext()` returns `undefined` outside a request. The context has these properties:

| Property | Description |
|---|---|
| `requestId` | A unique id for the request. |
| `user` | `{ userId, role, caps }`, where `caps` is a `Set` of capabilities. Absent when nobody is logged in. |
| `data` | An object that addons can use to share values during one request. Put your addon name at the start of each key, for example `"notes:count"`. |

During a page render, the context is a `PageRequestContext`, which also has `page` (`RequestPage`). During a taxonomy archive render, it is a `TaxonomyRequestContext`, which has the taxonomy and term fields. Give the type that you expect, for example `getRequestContext<PageRequestContext>()`. The type is not checked at run time.

### Pages

| Function | Description |
|---|---|
| `getPageById(id, includeTaxonomyTerms?)` | A published page of a registered page type, or `null`. |
| `getPagesByPageType(pageTypes, conf?)` | The published pages of one or more page types, newest first. |
| `searchPagesByTitle(title, pageTypes?, conf?)` | Published pages with the text in the title. The text needs at least 3 characters after a trim, or the function throws. |
| `getPagesForTerm(termId, includeDescendants?, conf?, sortByPageTermOrder?)` | The published pages of a term, newest first. With `sortByPageTermOrder`, in the order of the term. With `includeDescendants`, also the pages of all terms below it, always newest first. |
| `getPagesForTaxonomy(name, conf?)` | The published pages that have a term of the taxonomy. |
| `getSpecialPage(name): Promise<PageEntry \| null>` | The page that holds a special page type. |
| `getSpecialPageRoute(name): Promise<string \| null>` | The URL of that page. |
| `listPageTypes(): RegisteredItem[]` | The registered page types, each with the addon that owns it. |
| `uniqueSlug(desired, pageType, excludeId?, executor?)` | `desired` if no page of the page type uses it. Otherwise, `desired` with the lowest free suffix (`-2`, `-3` and so on). |
| `createPageDocument(input, executor?)` | Creates a page. `input` has `slug`, `content`, `title`, `authorId`, `pageType`, and optionally `status`, `meta` and `styleSettings`. |

The list functions return `NpPage` entries:

```ts
interface NpPage {
  id: number;
  slug: string;
  title: string;
  pageType: string;
  meta: PageMeta;
  publishedAt: Date | null;
  urlPath: string | null; // the URL of the page; null while it has no route
  terms?: Record<string, NpTerm[]>; // only with includeTaxonomyTerms, by taxonomy name
}
```

`getPageById` and `getSpecialPage` return a `PageEntry`, which also has `status`, `authorId`, `content`, `elements` and `createdAt`.

#### Pagination

Each list function accepts one of two forms of `conf`:

| Form | `conf` | Result |
|---|---|---|
| Offset | `{ page?, perPage?, includeTaxonomyTerms? }` | `{ entries, total }` |
| Keyset | `{ after, perPage?, includeTaxonomyTerms? }` | `{ entries, hasMore, nextCursor? }` |

- `perPage` is 20 by default, and 100 at most.
- For the first keyset page, give `after: undefined`. The key `after` must be present, because it selects the keyset form.
- For the next keyset page, give the `nextCursor` of the previous result as `after`.
- `includeTaxonomyTerms` is a taxonomy name or a list of names. Each entry then has `terms`.

Use the keyset form for "Load more" lists. It stays fast on large tables, but it gives no total.

```ts
import { getPagesByPageType } from "nextpress/exports";

const first = await getPagesByPageType("blog:post", { perPage: 10, after: undefined });
const second = first.hasMore
  ? await getPagesByPageType("blog:post", { perPage: 10, after: first.nextCursor })
  : undefined;
```

### Terms and taxonomies

| Function | Description |
|---|---|
| `getTerm(termId): Promise<NpTerm \| null>` | One term. |
| `getChildTerms(termId, conf?)` | The direct children of a term, in tree order. |
| `getTaxonomyTerms(name, conf?)` | All terms of a taxonomy, in tree order, in a flat list. |
| `getTaxonomyOptions(taxonomyName)` | The values of the taxonomy settings, with the defaults for the values that are not set. |
| `listTaxonomies(): RegisteredItem[]` | The registered taxonomies, each with the addon that owns it. |
| `createTerm(taxonomy, input, executor?)` | Creates a term. Returns `{ error }` for a bad input. |
| `addPageTerms(pageId, termIds, executor?)` | Adds terms to a page. |

`getChildTerms` and `getTaxonomyTerms` accept the same two forms of `conf` as the page lists, but without `includeTaxonomyTerms`. The keyset cursor is a `TermTreeCursor`.

```ts
interface NpTerm {
  id: number;
  taxonomy: string;
  parentId: number | null;
  title: string;
  slug: string;
  termOptions: Record<string, unknown>;
  urlPath: string | null;
}
```

### Templates

| Function | Description |
|---|---|
| `saveTemplateContent(target, type, source, content, styleSettings?, templateOptions?, executor?)` | Saves a template. It replaces the template that has the same target and type. |

### Transactions

The functions that write data accept an optional `executor`. Give the `tx` of a transaction, and the write becomes part of it. If the transaction rolls back, all its writes are removed.

```ts
import { addPageTerms, createPageDocument, db } from "nextpress/exports";

await db.transaction(async (tx) => {
  const page = await createPageDocument({ slug, content, title, authorId, pageType: "blog:post" }, tx);
  await addPageTerms(page.id, [categoryId], tx);
});
```

### Site options

| Function | Description |
|---|---|
| `getSiteOption<T>(key, fallback): Promise<T>` | The value of an option, or `fallback` when it is not set. |
| `updateSiteOption(key, value)` | Sets one option. |
| `updateSiteOptions(pairs)` | Sets more than one option. `pairs` is a list of `{ key, value }`. |
| `deleteSiteOption(key)` | Deletes one option. |
| `deleteSiteOptions(keys)` | Deletes more than one option. |

A key can be any string. Put your addon name at the start of each key, for example `"notes.perPage"`. The core keys autocomplete, for example `"site.name"`, `"site.timeZone"` and `"mail.from"`.

### Menus

| Function | Description |
|---|---|
| `getMenu(menuName): Promise<NextpressMenuItem[]>` | The items of a menu, as a tree. |

Each item has `label`, `link`, `newTab` and `children`. `link` is `null` when the target page no longer exists or is not active.

### CDN cache

| Function | Description |
|---|---|
| `addCdnTag(name, value)` | Records that the page in the render shows `name:value`. Call it from element code or from a `loadData` function. It does nothing outside a public page render. The name `path` is reserved, and it throws. |
| `purgeCdnTag(name, value): Promise<string[]>` | Removes the cached copies of each page that has the tag. Returns the paths of those pages. |
| `cdnPurgeAllPages()` | Removes every cached page. Use it for a change that no tag describes. Files and images stay cached. |
| `requestCdnTagPurge(tag)` | Queues a purge of one Cloudflare tag, `name:value` with the value URL-encoded. It does not delete the stored tags. Prefer `purgeCdnTag`. |
| `requestCdnPurgeEverything()` | Queues a purge of the whole Cloudflare cache, also the files and the images. Prefer `cdnPurgeAllPages`. |

Call `purgeCdnTag` after the change is committed. The purges go into a queue, and a timed job sends them to Cloudflare. While the CDN purge is off, the purge functions queue nothing. For example, a plugin that shows the latest notes:

```ts
// In the loadData function of the element:
addCdnTag("notes", "latest");

// In the server action that saves a note, after the commit:
await purgeCdnTag("notes", "latest");
```

See [The CDN cache](../explanation/architecture.md#the-cdn-cache). For a full example, see the guide [5. The CDN cache](../how-to/notes-plugin/5-cdn-cache.md).

### Mail

| Function | Description |
|---|---|
| `nextpressMail(input, timeoutMs?)` | Sends a mail from a mail template. The timeout is 30 seconds by default. |

`input` has these properties:

| Property | Description |
|---|---|
| `mailName` | The name of the mail template. |
| `to` | One address or a list. |
| `params` | One string for each field that the mail template declares, by field name. |
| `cc`, `bcc`, `replyTo`, `attachments` | Optional. `attachments` uses the nodemailer attachment format. |

The function throws when the mail template does not exist, the sender option is empty, a parameter is missing or not declared, the SMTP settings are incomplete, or the send fails.

### Forms on the server

| Function | Description |
|---|---|
| `checkNpFormSubmission(form, payload, options?)` | Checks a payload from `NextpressForm`. See below. |
| `validateFields(form, data, zone?)` | Checks values with the rules of the fields. It does not check the honeypot, the rate limits or the bot check. |
| `verifyBotDetection(payload, options?)` | Checks the Turnstile token of a payload. |
| `getFormById(id)`, `getFormByName(name)` | A form that an admin made in the form builder. |
| `submitForm(payload)` | Sends a payload to a form-builder form, with all its checks. For server code. |

`checkNpFormSubmission` runs these checks in this order. It stops at the first failure.

1. The honeypot, a hidden field that only bots fill. By default, a bot gets a fake success, so it learns nothing.
2. The rate limits in `options.rateLimits`. A post that the honeypot caught does not count.
3. The bot check, when `options.botCheck` is set and both Turnstile keys are set.
4. The values of the fields.

The result is `{ accepted: true, values }`, or `{ accepted: false, failReason, result }`. Return `result` to the form. `failReason` is `"honeypot"`, `"rateLimit"`, `"botCheck"`, `"invalidPayload"` or `"fieldErrors"`.

`options` has these properties:

| Property | Description |
|---|---|
| `rateLimits` | A list of `{ countKey, maxCount, windowSeconds, onRateLimitHit? }`. A post is refused when `countKey` already has `maxCount` posts in the last `windowSeconds`. |
| `botCheck` | `true`, or `{ failOpen?, onFail? }`. With `failOpen`, a post is accepted when Cloudflare cannot be reached. |
| `honeypot` | `{ onTrap? }`, to return a different result for a bot. |

For an example, see [guide 4 of the notes plugin](../how-to/notes-plugin/4-forms.md).

#### Types

| Type | Description |
|---|---|
| `SubmissionPayload` | What the form sends: `values`, `honeypot`, and optionally `formId`, `timeZone` and `botToken`. |
| `SubmitResult` | `{ ok: true }`, or `{ ok: false, error?, fieldErrors? }`. `fieldErrors` has one message for each field name. |
| `SubmitAction` | `(payload: SubmissionPayload) => Promise<SubmitResult>` |
| `PrepareAction`, `PrepareResult` | The same for the step that gets the upload tickets of the files. |
| `FormField`, `FormControl` | A field and its control, as the control functions make them. |
| `StoredFormField`, `StoredFormControl`, `NpForm` | A form from the form builder, as it is stored. |
| `FormHandle`, `ControlHandle`, `ChoiceControlHandle` | The handle of a form, to read and set the values of its controls. |
| `NpFormCheck`, `CheckNpFormOptions`, `RateLimitRule`, `BotCheckOptions` | The types of `checkNpFormSubmission`. |
| `CheckedSubmission`, `FieldErrors` | The result of `validateFields`. |

### Rate limits

| Function | Description |
|---|---|
| `hitRateLimit(key, limit, windowSeconds): RateLimitResult` | Counts one hit. `allowed` is `true` while the key has fewer than `limit` hits in the window. |
| `clearRateLimit(key)` | Removes the hits of a key, for example after a correct login. |
| `hashedClientIp(): Promise<string>` | A hash of the address of the visitor, for a rate limit key. |
| `tooManySubmissions(retryAfterSeconds)` | The form result "Too many submissions. Try again in N minutes." |

The counts are in memory. A restart of the app resets them. Each app instance counts on its own.

Put the visitor in the key, for example `` `notes:save:${await hashedClientIp()}` ``. Without it, one limit applies to all visitors together. The environment variable `CLIENT_IP_HEADER` sets the header that holds the address.

### Uploads

These functions are for an addon that receives files of its own. The order of the steps is important, so read the comments in [nextpress/exports/index.ts](../../nextpress/exports/index.ts) before you use them.

| Function | Description |
|---|---|
| `presignNextpressFormFields(form, values)` | For a prepare route: checks the fields, and returns one upload ticket for each file. |
| `presignFile(input)` | Writes the upload record of one file, and returns its upload ticket. |
| `createFileUpload(input)` | Writes an upload record that has no media record. Commit it before `validUntil`, or the cleanup deletes it. |
| `presignUploadTicket(key, contentType, contentLength, uploadId, sizes, visibility)` | The upload ticket for an upload from `createFileUpload`. |
| `waitForUploadConfirmation(uploadId)` | Waits until the upload check is done. The result is ready, failed, or pending. |
| `lockFileUploadsForUpdate(uploadIds, tx)` | Locks the uploads until the transaction ends. |
| `validateFileUploads(rules, uploadIds, uploads, scope)` | Checks locked uploads against the rules of a field. Returns an error text, or `undefined`. |
| `commitFormFiles(form, values, tx)` | Locks, checks and commits the uploads of all file fields of a form. |
| `commitFiles(input, tx)` | Locks, checks and commits the uploads of one scope. |
| `commitUploadedFiles(uploadIds, scope, executor?)` | Commits the uploads that are ready. |
| `presignPrivateDownload(uploadId, uploadType, ttlSeconds)` | A temporary URL for a private upload. It does not check the user, so check access before you call it. |

When a commit result is not OK, roll back the transaction.

### Storage

| Function | Description |
|---|---|
| `putObject(key, body, contentType, cacheControl)` | Writes a string to the public bucket. |
| `putObjectBody(key, body, contentType, contentLength, cacheControl)` | Writes a stream or a buffer to the public bucket. The length is necessary. |
| `readObject(key)`, `deleteObject(key)` | Reads or deletes an object in the public bucket. |
| `putPrivateObject(key, filePath)` | Writes a file from the disk to the private bucket. |
| `readPrivateObject(key)`, `deletePrivateObject(key)` | Reads or deletes an object in the private bucket. |
| `publicUrl(key)` | The public URL of an object in the public bucket. |

### Media

| Name | Description |
|---|---|
| `NextpressMedia` | Makes the URLs of a file picker value: `new NextpressMedia(value).url("medium")` and `.srcset()`. A size that the file does not have gives the full file. |
| `PickedMedia`, `PickedMediaSize`, `PublicPickedMedia` (types) | The value of a file picker control. |

### Dates and numbers

| Function | Description |
|---|---|
| `formatSiteDate(value)`, `formatSiteTime(value)`, `formatSiteDateTime(value)` | The date or the time in the format and the time zone of the site. Async, for server code. |
| `useSiteDateFormat()` | The same formatters for a component, and also `formatToLocalDate`, `formatToLocalTime` and `formatToLocalDateTime` for the time zone of the browser. |
| `formatDate`, `formatDateMedium`, `formatMonthYear`, `formatDateTime`, `formatDateTimeLong` | Fixed formats in UTC, for tables and lists. |
| `formatBytes(bytes)` | A file size, for example "512 B", "12 KB" or "1.5 MB". |

The server render does not know the time zone of the browser. During that render, the local formatters use the time zone of the site, so call them in an effect or an event handler.

### Page builder elements

| Name | Description |
|---|---|
| `DocumentContext` (type) | The prop that each element gets: `"builder"` in the page builder, `"live"` on a page. |
| `typographyToCss(value)` | Changes a typography value to inline CSS properties. |
| `nextpressIcon(setting): string` | The SVG code of an icon control value, or `""`. For server code. |
| `IconControlSetting` (type) | The value of an icon control. |
| `setColorMode(mode)` | Sets the color mode of the site: `"dark"`, `"light"` or `"device"`. It saves the mode in a cookie and puts the class on `<html>`. For browser code. |
| `ColorMode` (type) | The type of `mode`. |
| `ClientSlot` | Used by the compile. A server-only page renders its client components through it. Do not use it directly. |
| `PAGE_STYLESHEET_OPTION`, `URL_PARENT_OPTION` | The page option keys of the page stylesheet and of the parent term of the URL. |

### Server actions

| Name | Description |
|---|---|
| `ServerException` | Throw `new ServerException(message, code?)` in a server action. The message always reaches the browser. The message of other errors does not. |
| `callServerAction`, `callServerActionOnServer` | Used by the compile. Do not call them directly. |

### Other types

`TopbarItem`, `TopbarItemDeclaration` and `TopbarProcess` are the types of the `topbarItems` manifest key. `SpecialPageDecl` is the type of a `specialPages` declaration. See the [addon manifest reference](addon-manifest.md).

### In a browser bundle

The compile gives a browser bundle a smaller version of `nextpress/exports`. It has no database, no tables and no server functions. It has these names only:

- `formatDate`, `formatDateMedium`, `formatMonthYear`, `formatDateTime`, `formatDateTimeLong`, `formatBytes`
- `useSiteDateFormat`
- `setColorMode`
- `typographyToCss`
- `NextpressMedia`
- `ServerException`
- `NextpressForm`
- The types `DocumentContext`, `PickedMedia`, `SubmissionPayload`, `SubmitResult`, `SubmitAction`, `FormHandle` and the other handle types

If a client component imports another name, for example `db`, the compile fails. To read data in the browser, call a server action.

## nextpress/exports/admin

Components for cpanel pages. They give a plugin page the same layout as the core cpanel pages.

### AdminPage

The frame of a cpanel page.

| Prop | Description |
|---|---|
| `title` | The title of the page. |
| `description` | Optional text below the title. |
| `back` | `{ href, label }`. A link to the parent page, above the title. |
| `actions` | Content at the right of the title, for example an "Add New" link. |
| `children` | The content of the page. |

### AdminCard

A panel with a border. The props are `title`, `description`, `className` and `children`.

### Alerts

`ErrorAlert`, `WarningAlert`, `SuccessAlert` and `InfoAlert` show a message box with an icon. The props are `title`, `className` and `children`. `ErrorAlert` has the role `alert`, so a screen reader reads it at once. The others have the role `status`.

### AdminTable

A table with sorting, filters, pages and bulk actions. It is a client component, so use it in a file with `"use client"`. The table keeps its state in the URL query, so a reload keeps the filters and the page.

```tsx
"use client";

import { useMemo } from "react";
import { AdminTable } from "nextpress/exports/admin";
import type { AdminTableConfig } from "nextpress/exports/admin";
import { getNotes, type Note } from "./noteActions"; // getNotes is a server action

export default function NotesTable() {
  const config = useMemo<AdminTableConfig<Note>>(() => ({
    columns: () => [
      { key: "id", label: "ID", sortable: true },
      { key: "title", label: "Title", sortable: true },
    ],
    getData: getNotes,
    filters: [{ key: "search", type: "text", label: "Search" }],
  }), []);

  return <AdminTable config={config} />;
}
```

Keep the config in `useMemo`. If the config changes on each render, the table loads the data again on each render.

| Prop | Description |
|---|---|
| `config` | An `AdminTableConfig`. See below. |
| `initialData` | Optional. The first page of rows from the server, so the first HTML already has rows. |

`AdminTableConfig` has these properties:

| Property | Description |
|---|---|
| `columns` | A function that returns the columns. Each column has `key`, `label`, and optionally `sortable` and `render(row)`. |
| `getData` | `(query) => Promise<{ rows, total }>`. `query` has `filters`, `sortKey`, `sortDirection`, `page` and `perPage`. `total` is the number of rows for all pages. |
| `filters` | A list of filter fields. See below. |
| `perPage` | The number of rows on a page. |
| `defaultSortKey`, `defaultSortDirection` | The sort when the URL has none. The direction is `"asc"` or `"desc"`. |
| `rowKey` | A function that returns the key of a row. By default, the table uses `row.id`. |
| `emptyMessage` | The text when no row matches. |
| `rowClassName` | A function that returns classes for a row. |
| `bulkMethods` | `(filters) => [{ label, method(rows) }]`. Adds a checkbox column and a bar of bulk actions. `method` returns `true` to clear the selection. |
| `isSelectable`, `unselectableTitle` | A row for which `isSelectable` returns `false` gets a disabled checkbox, with the tooltip from `unselectableTitle`. |

Each filter field has `key` (the name in the URL query), `type`, and optionally `label` and `placeholder`:

| `type` | More properties |
|---|---|
| `"text"` | `minLength` |
| `"select"` | `options`, `emptyLabel` (default "All") |
| `"boolean"` | |
| `"number"` | `min`, `max`, `step` |
| `"daterange"` | The URL query gets two keys: `<key>From` and `<key>To`. |

## nextpress/exports/form

Forms in code. For a full example, see [guide 4 of the notes plugin](../how-to/notes-plugin/4-forms.md).

### Control functions

Each function makes one control for a field: `{ label, control: textControl({ name: "title" }) }`. The options of each function are the same as the [control types](addon-manifest.md#control-types) of the manifest reference, without `type`.

`textControl`, `textareaControl`, `numberControl`, `booleanControl`, `selectControl`, `radioControl`, `togglesControl`, `dateControl`, `datetimeControl`, `timeControl`, `hiddenControl`, `fileuploadControl`, `attributesControl`, `htmlControl`, `svgControl`, `cssControl`, `richtextControl`, `colorControl`, `dimensionsControl`, `lengthControl`, `gradientControl`, `boxshadowControl`, `transformControl`, `filterControl`, `transitionControl`, `textshadowControl`, `typographyControl`, `filepickerControl`, `galleryControl`, `iconControl`, `multiselectControl`, `searchselectControl`, `repeaterControl`.

Import only the functions that you use. The bundle then holds only those controls.

`defineCustomControl(type, settings, parts)` makes a control of your own. `type` must have the form `custom:<name>`. `parts` has:

| Part | Description |
|---|---|
| `component` | The React component of the control. |
| `hasShape(value, control)` | `true` when the value has the correct form. |
| `shapeError` | The error when `hasShape` returns `false`. |
| `rules(control, value)` | Optional. Returns an error text, or `undefined`. An empty value does not get to this check. |
| `empty()` | The value that the form sends when the field is empty. |

The value must be plain JSON data. For files, use `fileuploadControl`.

### Components

| Component | Description |
|---|---|
| `ClassicNextpressForm` | A complete form: all fields, an optional bot check, and a submit button. |
| `NextpressForm` | The form without a layout. Put the parts below in it. |
| `NextpressFormFields` | Shows the fields. With `controlNames`, it shows only those fields, in that order. |
| `NextpressFormBotDetection` | The Turnstile widget. Put it before the submit button. It shows nothing when the site keys are not set. |
| `NextpressFormSubmitButton` | The submit button. The props are `text`, `sendingText` and `classes`. |
| `useNextpressForm()` | For a child of `NextpressForm`. Returns `status` (`"editing"`, `"sending"` or `"sent"`), `busy`, `hasError`, `submit()` and `reset()`. |

`NextpressForm` has these props:

| Prop | Description |
|---|---|
| `fields` | The fields. |
| `action` or `target` | Give one of them: a server action, or a URL that gets the payload as JSON. |
| `children` | The content of the form. |
| `className` | Classes for the `<form>` element. |
| `formId` | Sent in the payload. |
| `onSuccess(result, form)` | Runs one time after a successful send. |
| `onReset()` | Runs when the form starts again. |
| `prepare` | A server action or a URL that returns the upload tickets of the files. Without it, a file field is disabled. |
| `initialValues` | The start values, by field name. The form reads them one time. To show other values, change the `key` of the form. |
| `inert` | The fields show, but a submit does nothing. |
| `ref` | Gets the `FormHandle` of the form. |

`ClassicNextpressForm` has the same props, except `children`, and also:

| Prop | Description |
|---|---|
| `submitLabel` | The text of the submit button. Required. |
| `botDetection` | Shows the Turnstile widget. |
| `buttonClassName`, `buttonAlignment` | The classes and the position (`"start"`, `"center"` or `"end"`) of the button. |
| `successText` | Rich text to show after a successful send. By default: "Thank you. The form was sent." |
| `sendAgain`, `sendAgainLabel` | Shows a button that empties the form for a new send. |

```tsx
import { NextpressForm, NextpressFormFields, NextpressFormSubmitButton } from "nextpress/exports/form";

<NextpressForm action={saveNote} fields={NOTE_FIELDS}>
  <div className="grid grid-cols-2 gap-4">
    <NextpressFormFields controlNames={["title"]} />
    <NextpressFormFields controlNames={["body"]} />
  </div>
  <NextpressFormSubmitButton text="Save" sendingText="Saving…" />
</NextpressForm>
```

## nextpress/exports/input-controls

The input control components of the page builder and the forms, for an addon UI of your own. Each component takes the config of its control as props, for example `TextControlConfig` for `TextControl`.

`TextControl`, `TextareaControl`, `NumberControl`, `BooleanControl`, `SelectControl`, `RadioControl`, `TogglesControl`, `DateControl`, `DateTimeControl`, `TimeControl`, `HiddenControl`, `FileUploadControl`, `AttributesControl`, `HtmlControl`, `SvgControl`, `CssControl`, `RichTextControl`, `ColorControl`, `DimensionsControl`, `LengthControl`, `GradientControl`, `BoxShadowControl`, `TransformControl`, `FilterControl`, `TransitionControl`, `TextShadowControl`, `TypographyControl`, `FilePickerControl`, `GalleryControl`, `IconControl`, `MultiSelectControl`, `SearchSelectControl`, `RepeaterControl`.

`HtmlControl`, `SvgControl` and `CssControl` load the code editor only when they show.

The entry point also exports the types of the values, for example `TypographyValue`, `LengthValue`, `BoxShadowValue`, `PickedMedia` and `RichTextNode`, and `BaseControlConfig` for a custom control.

## nextpress/exports/components

| Name | Description |
|---|---|
| `SiteDate` | Shows a plain date, for example `"2026-11-26"`, in the date format of the site. |
| `SiteTime` | Shows a plain time, for example `"14:30"`, in the time format of the site. |
| `SiteDateTime` | Shows a date and time in the time zone of the site. The server and the browser show the same text. |
| `LocalDateTime` | Shows a date and time in the time zone of the site first, then in the time zone of the browser. |
| `renderRichText(value)` | Changes a rich text value to React elements. |

Each date component takes `value` and `className`.
