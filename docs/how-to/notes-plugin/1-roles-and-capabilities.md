# 1. Roles and capabilities

This guide adds a capability and a role to the `notes` plugin. The next guides use the capability to protect the admin pages and the form.

A **capability** is the right to do one action. A **role** is a set of capabilities, and each user has one role. A plugin declares its capabilities, and roles give them to users. A declaration alone gives the capability to nobody.

## 1. Make the root manifest

Make the file `nextpress/plugins/notes/src/manifest.json`:

```json
{
  "name": "notes",
  "type": "plugin",
  "version": "0.1.0",
  "label": "Notes",
  "description": "Short notes for the site team.",
  "capabilities": [
    { "name": "notes:manage_notes", "label": "Manage notes" }
  ],
  "roles": [
    { "name": "admin", "capabilities": ["notes:manage_notes"] },
    {
      "name": "notes:editor",
      "label": "Notes editor",
      "capabilities": ["cpanelAccess", "notes:manage_notes"]
    }
  ]
}
```

The parts of this manifest:

- `capabilities` declares `notes:manage_notes`. Capability names are global, so put the plugin name at the start.
- The first role entry names `admin`, a role that exists. The entry adds the capability to administrators.
- The second role entry makes a new role, `notes:editor`. It gets two capabilities:
  - `cpanelAccess`, a core capability. Without it, a user cannot open the cpanel.
  - `notes:manage_notes`, the capability of the plugin.

An admin gives each user a role on the profile page of that user, in **Users**. The manifest never changes the role of a user. The capabilities of a role come only from the manifests of core and the active addons.

## 2. Compile and activate

```bash
npx nextpress compile notes
```

On the plugins page of the cpanel, click **Activate** for **Notes**.

## 3. Check the role

Go to **Users**, and click **Add New**. The role list now has **Notes editor**.

## 4. Check a capability in code

Server code checks a capability with `currentUserCan`:

```ts
import { currentUserCan } from "nextpress/exports";

if (!(await currentUserCan("notes:manage_notes"))) {
  // The user cannot do this.
}
```

`currentUserCan` gives `false` when nobody is logged in. To get the user, use `currentUser`. It gives the user id and the role name, or `undefined`.

Guide 3 protects the admin pages with the manifest field `capability`. Guide 4 uses `currentUserCan` in a server action.

## Change the capabilities later

After you change `capabilities` or `roles`, compile the plugin. Then click **Reload** on the plugins page. A Reload adds the new capabilities and roles.

A capability that you remove can stay until the server restarts. This occurs when the plugin gave the capability to a role of another owner, for example `admin`. A deactivation does not remove it either.

Next: [2. Database migrations](2-database-migrations.md)
