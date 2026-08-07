# Security policy

## Supported versions

NextPress is in early development. Only the latest code on the `main` branch gets security fixes.

## Report a vulnerability

Do not report a security problem in a public issue, a pull request or a discussion.

Report it privately through GitHub:

1. Go to the **Security** tab of this repository.
2. Click **Report a vulnerability**.
3. Fill in the form.

Include as much of this information as you can:

- The part of NextPress that has the problem, for example the cpanel, the page builder, an addon or an API route.
- The steps to cause the problem.
- What an attacker can do with it.
- The version or the commit that you tested.

## What happens next

1. You get a reply that confirms the report.
2. The problem is checked, and you get the result.
3. If the problem is real, a fix is made. The report becomes public after the fix is released.

NextPress is maintained by one person, so a reply can take some days. Please do not make the problem public before a fix is available.

## Scope

These are security problems:

- A way to get access to data or actions without the necessary role or capability.
- A way to run code on the server or in the browser of another user.
- A way to get around the bot checks, the rate limits or the upload checks.

These are not security problems for this policy:

- A problem that needs admin access. An admin can already install addons, and an addon runs code on the server.
- A problem that needs a malicious addon. An installed addon is trusted code, like the core code.
- A problem in a dependency that NextPress does not use in a vulnerable way. Report it to that project.
- A problem that only occurs with the Cloudflare Turnstile test keys or other local default values.
