# 4. Forms

This guide adds a form to the `notes` plugin. The form is on the sub page **Add New**. When the user sends it, a server action checks the values and saves a new note.

A NextPress form has three parts:

1. **The fields**, a list of controls. The form shows them, and the server checks the values with the same list.
2. **The form component**, which shows the fields and sends the values.
3. **The server action**, which receives the values on the server.

## 1. Write the fields

Make the file `src/admin-pages/noteFields.ts`:

```ts
import { textControl, textareaControl } from "nextpress/exports/form";
import type { FormField } from "nextpress/exports";

export const NOTE_FIELDS: FormField[] = [
  { label: "Title", control: textControl({ name: "title", required: true, maxLength: 120 }) },
  { label: "Note", control: textareaControl({ name: "body", rows: 5, maxLength: 2000 }) },
];
```

Each control function makes one control. `name` is the key of the value. The other options are the same as in the [control types](../../reference/addon-manifest.md#control-types) of the manifest reference. `nextpress/exports/form` has a function for each control type, for example `numberControl`, `selectControl` and `fileuploadControl`.

## 2. Write the server action

Make the file `src/admin-pages/noteActions.ts`:

```ts
"use server";

import { checkNpFormSubmission, currentUserCan } from "nextpress/exports";
import type { SubmissionPayload, SubmitResult } from "nextpress/exports";
import { createNote } from "../db/queries";
import { NOTE_FIELDS } from "./noteFields";

export async function saveNote(payload: SubmissionPayload): Promise<SubmitResult> {
  if (!(await currentUserCan("notes:manage_notes"))) {
    return { ok: false, error: "You cannot add notes." };
  }

  const checked = await checkNpFormSubmission({ fields: NOTE_FIELDS }, payload);
  if (!checked.accepted) return checked.result;

  await createNote(String(checked.values.title), String(checked.values.body ?? ""));
  return { ok: true };
}
```

The parts of this action:

- `"use server"` at the top makes each export of the file a server action. The compile finds these files automatically.
- **The action checks the capability itself.** The capability of the admin page does not protect a server action, because any page can call it. Always check the capability in the action.
- `checkNpFormSubmission` checks the payload in this order: the honeypot (a hidden field that only bots fill), the rate limits, the bot check, and the values of the fields. If a check fails, `checked.result` has the error for the form, so return it.
- `checked.values` has the checked values, by field name.
- The action returns `{ ok: true }` when it succeeds, or `{ ok: false, error: "…" }` when it fails. The form shows the error.

For a public form, also set rate limits and the bot check:

```ts
import { hashedClientIp } from "nextpress/exports";

const checked = await checkNpFormSubmission({ fields: NOTE_FIELDS }, payload, {
  rateLimits: [{ countKey: `notes:save:${await hashedClientIp()}`, maxCount: 5, windowSeconds: 60 }],
  botCheck: true,
});
```

A rate limit counts the sends that have the same `countKey`. Put the address of the visitor in the key, with `hashedClientIp()`. If you do not, one limit applies to all visitors together. The bot check needs the Turnstile keys, and the form needs the `botDetection` prop to show the widget.

## 3. Write the form page

Replace the content of `src/admin-pages/NoteNew.tsx`:

```tsx
import { AdminCard, AdminPage } from "nextpress/exports/admin";
import { ClassicNextpressForm } from "nextpress/exports/form";
import { saveNote } from "./noteActions";
import { NOTE_FIELDS } from "./noteFields";

export default function NoteNew() {
  return (
    <AdminPage title="Add Note" back={{ href: "/cpanel/adminpage/notes/list", label: "Notes" }}>
      <AdminCard>
        <ClassicNextpressForm
          action={saveNote}
          fields={NOTE_FIELDS}
          submitLabel="Save note"
          sendAgain
          sendAgainLabel="Add another note"
        />
      </AdminCard>
    </AdminPage>
  );
}
```

`ClassicNextpressForm` shows all fields and one submit button. After a successful send, it shows a success text. With `sendAgain`, it also shows a button that empties the form for the next note. The page is not server-only, because a form runs in the browser.

For a layout of your own, use `NextpressForm` with `NextpressFormFields` and `NextpressFormSubmitButton`.

## 4. Compile and test

1. Compile the plugin:

   ```bash
   npx nextpress compile notes
   ```

   The output includes the server action file:

   ```
   server actions admin-pages/noteActions.ts: admin-pages/noteActions.server.mjs
   ```

2. On the plugins page, click **Reload** for **Notes**.
3. In the cpanel menu, click **Notes**, and then **Add New**.
4. Type a title and a note, and click **Save note**. The form shows "Thank you. The form was sent."
5. Click **Notes**. The list shows the new note.

Next, show the notes on a public page, and keep the cached pages up to date. See [5. The CDN cache](5-cdn-cache.md). For the full list of manifest keys, see the [addon manifest reference](../../reference/addon-manifest.md).
