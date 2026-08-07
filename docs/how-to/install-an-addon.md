# Install an addon from a zip

This guide puts a compiled addon on a site that runs somewhere else, for example a production server. You make a zip of the compiled addon, and an admin uploads it in the cpanel. The site does not need a new build or a restart.

The addons in the repository do not need this guide. The Docker build compiles them, and each deployment includes them.

You need:

- An addon that compiles. See [Write your first plugin](write-your-first-plugin.md) or [Write a theme](write-a-theme.md).
- An admin login for the cpanel of the site.

The examples use the plugin `hello`. For a theme, use `nextpress/themes/<theme>` and the **Themes** page.

## 1. Compile the addon

```bash
npx nextpress compile hello
```

The compile writes the compiled files next to `src/`, in `nextpress/plugins/hello/`.

## 2. Make the zip

The zip holds the compiled files of the addon. The compiled `manifest.json` must be at the root of the zip, not in a folder. Leave out `src/`, because the site does not use it.

On Linux or macOS, run this in the project folder:

```bash
cd nextpress/plugins/hello
zip -r ../hello-0.1.0.zip . -x 'src/*'
```

On Windows, use `tar.exe`, which Windows 10 and later include. Run this in PowerShell, in the project folder:

```powershell
cd nextpress\plugins\hello
tar.exe -a -cf ..\hello-0.1.0.zip --exclude=src *
```

> **Do not use `Compress-Archive` in Windows PowerShell 5.1.** It writes the paths of subfolders with a backslash, for example `admin-pages\NoteList.server.mjs`. On a Linux server, the files of the subfolders then go to the wrong place.

The upload refuses a zip in these cases:

- The zip is larger than 20 MB, larger than 50 MB when unpacked, or has more than 5000 files.
- `manifest.json` is not at the root of the zip.
- The manifest `name` has characters other than `a`–`z`, `0`–`9` and `-`, or more than 64 characters.
- The manifest `version` is not a semantic version, for example `0.1.0`.
- The manifest `type` is not the type of the page. Upload a plugin on the **Plugins** page, and a theme on the **Themes** page.
- A path in the zip is absolute, contains `..`, or is a symbolic link.

## 3. Upload the zip

1. In the cpanel, open **Plugins**.
2. Click **Upload**, and select the zip.
3. The page shows "Uploaded Hello 0.1.0". The list now has **Hello**.

The upload stores the zip in the private R2 bucket. It does not install the addon yet.

## 4. Install the addon

The card of the addon shows one of these buttons:

- **Install 0.1.0**, when the addon is not active.
- **Update to 0.1.0**, when an earlier version is active.

Click the button. The site unpacks the zip into `nextpress/plugins/hello` and activates the addon. If the addon has database migrations, they run during the activation. The card then shows "Installed Hello 0.1.0" or "Updated Hello to 0.1.0".

If the install fails, the card shows the error, and the site does not keep the files. If an update fails, the earlier version comes back, and it is active again if it was active before.

## 5. Publish a new version

1. Change the code in `src/`.
2. Increase `version` in `src/manifest.json`, for example to `0.2.0`.
3. Compile the addon, and make a new zip.
4. Upload the zip, and click **Update to 0.2.0**.

## Things to know

- **Each version uploads one time.** A second upload of the same version is refused. To replace an uploaded version, open **Advanced options** below the **Upload** button, and turn on **Override existing**. You cannot replace the version that is active, so increase the version.
- **A version that ships with the app is refused.** If the site already has the same version in its own folder, for example from the Docker build, the upload is refused.
- **Each start downloads the zip.** At each start, the site downloads the zip of each active uploaded addon from R2. Thus a new deployment, or a second instance, does not lose the addon.
- **Delete removes all versions.** **Delete** shows only when the addon is not active. It removes all uploaded versions and the folder. It does not remove the database tables of the addon, so a new install finds the data again. The default theme cannot be deleted.

If the compile or the activation fails, see [Fix addon problems](fix-addon-problems.md).
