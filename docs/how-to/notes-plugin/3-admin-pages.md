# 3. Admin pages

This guide adds a cpanel page to the `notes` plugin. The page lists the notes from the database. It has a menu entry, and only users with the capability `notes:manage_notes` can open it.

## 1. Declare the pages

Make the file `src/admin-pages/manifest.json`:

```json
{
  "adminMenuPages": [
    {
      "path": "list",
      "adminMenuKey": "notes",
      "title": "Notes",
      "menuLabel": "Notes",
      "icon": "file",
      "capability": "notes:manage_notes",
      "filePath": "NoteList.tsx",
      "serverOnly": true,
      "subPages": [
        {
          "path": "new",
          "title": "Add Note",
          "menuLabel": "Add New",
          "order": 10,
          "capability": "notes:manage_notes",
          "filePath": "NoteNew.tsx"
        }
      ]
    }
  ]
}
```

The parts of this manifest:

- `path` sets the URL. An admin page is at `/cpanel/adminpage/<plugin>/<path>`, so this page is at `/cpanel/adminpage/notes/list`.
- `menuLabel` and `icon` make the menu entry.
- `capability` protects the page. A user without the capability gets a "not found" page. The page also disappears from the menu of that user.
- `serverOnly: true` makes the page a server component. It can be `async` and read the database.
- `subPages` adds second-level pages under the menu entry. The path of the parent goes before the path of a sub page, so the sub page `new` is at `/cpanel/adminpage/notes/list/new`.

The sub page `new` gets its component in [guide 4](4-forms.md).

## 2. Write the list page

Make the file `src/admin-pages/NoteList.tsx`:

```tsx
import { AdminCard, AdminPage } from "nextpress/exports/admin";
import { listNotes } from "../db/queries";

export default async function NoteList() {
  const notes = await listNotes();

  return (
    <AdminPage title="Notes">
      <AdminCard>
        {notes.length === 0 && <p>No notes yet.</p>}
        <ul className="space-y-4">
          {notes.map((note) => (
            <li key={note.id}>
              <h2 className="font-semibold">{note.title}</h2>
              <p className="text-sm">{note.body}</p>
            </li>
          ))}
        </ul>
      </AdminCard>
    </AdminPage>
  );
}
```

The parts of this component:

- The page reads the notes directly, because it is a server component.
- `AdminPage` and `AdminCard` come from `nextpress/exports/admin`. They give the page the same layout as the core screens of the cpanel. `AdminPage` shows the title, and it can also show a back link and actions. `AdminCard` is a panel with a border.
- Tailwind classes work in a plugin. The compile makes the CSS for the classes that the plugin uses.

A server-only page gets two props: `params`, the values of dynamic segments such as `[id]`, and `searchParams`, the query of the URL.

## 3. Compile and test

1. Make a placeholder file `src/admin-pages/NoteNew.tsx` with this content, so that the compile finds the file of the sub page. Guide 4 replaces it.

   ```tsx
   export default function NoteNew() {
     return <p>Coming soon.</p>;
   }
   ```

2. Compile the plugin:

   ```bash
   npx nextpress compile notes
   ```

   The output shows the two pages:

   ```
   list: admin-pages/NoteList.server.mjs + admin-pages/NoteList.css
   list/new: admin-pages/NoteNew.mjs + admin-pages/NoteNew.server.mjs
   ```

3. On the plugins page, click **Reload** for **Notes**.
4. The cpanel menu now has **Notes**, with the sub entry **Add New**. Click **Notes**. The page shows "No notes yet."

## Check the capability

Make a user with the role **Notes editor**, and log in as that user. The user can open the Notes page. A user with a role that does not have `notes:manage_notes` gets a "not found" page.

Next: [4. Forms](4-forms.md)
