# 5. The CDN cache

This guide adds an element, **Latest notes**, to the `notes` plugin. The element shows the titles of the five newest notes on a public page. When a user saves a note, the plugin removes the old copies of those pages from the Cloudflare cache.

Cloudflare keeps a copy of each public page. A page with the element shows data from the plugin, and NextPress does not know when that data changes. The plugin must tell it, in two steps:

1. **Tag the page.** The element records a CDN tag during the render. A CDN tag names one thing that a page shows, in the form `name:value`. This guide uses the tag `notes:latest`.
2. **Purge the tag.** After the plugin saves a note, it purges `notes:latest`. Cloudflare then removes each cached page that has the tag.

For how the CDN cache works, see [The CDN cache](../../explanation/architecture.md#the-cdn-cache).

## 1. Write the data function

Make the file `src/elements/latestNotesData.ts`:

```ts
import { addCdnTag } from "nextpress/exports";
import { listNotes } from "../db/queries";

export interface LatestNote {
  id: number;
  title: string;
}

export async function loadLatestNotes(): Promise<LatestNote[]> {
  addCdnTag("notes", "latest");

  const notes = await listNotes();
  return notes.slice(0, 5).map((note) => ({ id: note.id, title: note.title }));
}
```

The parts of this function:

- **`addCdnTag` goes in `loadData`.** `loadData` runs on the server for each render of the element. Outside a public page render, for example in the page builder, `addCdnTag` does nothing.
- **Add the tag also when the list is empty.** The page shows "no notes" in that case. The first new note must also purge it.
- **The name `path` is reserved.** Use a name that starts with your plugin name, for example `notes`. Another addon can then not purge your pages by mistake.
- **Return plain data.** The return value goes into the page HTML, so the function returns the id and the title only.

## 2. Write the element

Make the file `src/elements/LatestNotes.tsx`:

```tsx
import type { LatestNote } from "./latestNotesData";

export default function LatestNotes({ initialData = [] }: { initialData?: LatestNote[] }) {
  if (initialData.length === 0) return <p>No notes yet.</p>;

  return (
    <ul>
      {initialData.map((note) => (
        <li key={note.id}>{note.title}</li>
      ))}
    </ul>
  );
}
```

The element gets the return value of `loadLatestNotes` as the `initialData` prop.

## 3. Declare the element

Make the file `src/elements/manifest.json`. It is a fragment of the manifest:

```json
{
  "pageElements": [
    {
      "name": "latestnotes",
      "label": "Latest notes",
      "category": "Notes",
      "renderFile": "LatestNotes.tsx",
      "loadData": "file:latestNotesData.ts;function:loadLatestNotes"
    }
  ]
}
```

The element id is `notes:latestnotes`. The paths are relative to the fragment.

## 4. Purge the tag

Change `src/admin-pages/noteActions.ts`. Import `purgeCdnTag`, and call it after `createNote`:

```ts
import { checkNpFormSubmission, currentUserCan, purgeCdnTag } from "nextpress/exports";

// ...

  await createNote(String(checked.values.title), String(checked.values.body ?? ""));
  await purgeCdnTag("notes", "latest");
  return { ok: true };
```

Two rules apply here:

- **Purge after the change is saved.** If you purge first, a visitor can request the page between the purge and the save. Cloudflare then keeps the old page again. If the change is in a transaction, purge after the transaction.
- **Purge in each action that changes the data.** If the plugin later gets an edit or a delete action, purge `notes:latest` there too.

`purgeCdnTag` does not wait for Cloudflare. It deletes the stored tags of the pages and adds the purge to a queue. A timed job sends the queued purges to Cloudflare some seconds later. While the CDN purge is off, for example on your computer, nothing goes into the queue.

## 5. Compile and test

1. Compile the plugin:

   ```bash
   npx nextpress compile notes
   ```

2. On the plugins page, click **Reload** for **Notes**.
3. Open a page in the page builder. Drag **Latest notes** from the **Notes** group onto the page, and save the page.
4. Open the page in a private browser window, so that you are not logged in. A render for a logged-in user records no tags.
5. Look at the stored tags of the page. For a page at `/about`, run this query on the database:

   ```sql
   SELECT tags FROM route_cdn_tags WHERE url_path = '/about';
   ```

   The list includes `notes:latest`.

6. In the cpanel, add a note.
7. Run the query again. It returns no row, because the purge deleted the tags of the page.
8. Open the page again in the private window. The list shows the new note, and the query returns the tags again.

On a site with the CDN purge on, **Options**, then **CDN** in the cpanel shows the queued purges and the time of the last request to Cloudflare.

For the CDN functions, see the [exports reference](../../reference/exports.md#cdn-cache).
