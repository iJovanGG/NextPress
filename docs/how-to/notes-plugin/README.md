# Build a notes plugin

These five guides make one plugin, `notes`, step by step. The plugin lets the site team write short notes in the cpanel.

| Guide | What you add |
|---|---|
| [1. Roles and capabilities](1-roles-and-capabilities.md) | A capability, `notes:manage_notes`, and a "Notes editor" role |
| [2. Database migrations](2-database-migrations.md) | A table for the notes |
| [3. Admin pages](3-admin-pages.md) | A cpanel page that lists the notes |
| [4. Forms](4-forms.md) | A form that adds a note |
| [5. The CDN cache](5-cdn-cache.md) | An element that shows the latest notes, and a purge of the cached pages when a note is added |

Do the guides in this order. Each guide adds to the files of the guide before it.

You need:

- NextPress running on your computer. See [Start the project](../../../README.md#start-the-project).
- An admin login for the cpanel.
- The basics from [Write your first plugin](../write-your-first-plugin.md): the folder layout, the compile and the activation.

At the end, the plugin has these files:

```
nextpress/plugins/notes/src/
├── manifest.json
├── db/
│   ├── manifest.json
│   ├── drizzle.config.ts
│   ├── schema.ts
│   ├── queries.ts
│   └── migrations/
├── admin-pages/
│   ├── manifest.json
│   ├── NoteList.tsx
│   ├── NoteNew.tsx
│   ├── noteFields.ts
│   └── noteActions.ts
└── elements/
    ├── manifest.json
    ├── LatestNotes.tsx
    └── latestNotesData.ts
```
