import { AddonKeyedMap } from "NextPress/registries/AddonKeyedMap";
import { nextpressCaches } from "NextPress/caches/nextpressCaches";
import type { ActivatedAddon, AddonRegistry } from "NextPress/addons/types";
import { readFileWithin } from "NextPress/addons/managers/diskManager";
import { undeclaredTokens } from "./renderMail";
import type { MailTemplateDeclaration, ManifestMailTemplate } from "./types";

const FILE_PREFIX = "file:";

// Through nextpressCaches, not by importing mailCache: that would pull the
// database client in behind every registry. No cache yet means nothing to purge.
function purgeMailTemplates(names: string[]): void {
  for (const name of names) nextpressCaches.mailTemplates?.delete(name);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function readContent(baseDir: string, value: string): string {
  if (!value.startsWith(FILE_PREFIX)) return value;
  return readFileWithin(baseDir, value.slice(FILE_PREFIX.length));
}

function tokenProblem(
  declaration: Pick<MailTemplateDeclaration, "mailFields" | "defaultSubject" | "defaultContent">
): string | undefined {
  const { mailFields, defaultSubject, defaultContent } = declaration;
  const unknown = undeclaredTokens(mailFields, defaultSubject, defaultContent.html, defaultContent.text);
  return unknown.length > 0 ? `uses fields not in mailFields: ${unknown.join(", ")}` : undefined;
}

function warnTaken(name: string, owner: string, existing: string): void {
  console.warn(
    `[nextpress] mail template "${name}" from "${owner}" is already registered by "${existing}" -- skipped`
  );
}

// Manifests are read off disk permissively, so the shape is checked here.
function toDeclaration(
  owner: string,
  baseDir: string,
  entry: ManifestMailTemplate
): MailTemplateDeclaration {
  const { name, label, description, mailFields, defaultSubject, defaultContent } =
    entry;

  if (!isString(label) || !isString(description) || !isString(defaultSubject)) {
    throw new Error("label, description and defaultSubject must be strings");
  }
  if (!Array.isArray(mailFields) || !mailFields.every(isString)) {
    throw new Error("mailFields must be an array of strings");
  }
  if (!isString(defaultContent?.html) || !isString(defaultContent?.text)) {
    throw new Error("defaultContent needs html and text strings");
  }

  const content = {
    html: readContent(baseDir, defaultContent.html),
    text: readContent(baseDir, defaultContent.text),
  };

  const problem = tokenProblem({ mailFields, defaultSubject, defaultContent: content });
  if (problem) throw new Error(problem);

  return {
    name,
    owner,
    label,
    description,
    mailFields,
    defaultSubject,
    defaultContent: content,
  };
}

// Every mail that exists. The mail_templates table only holds edited copies.
export class MailRegistry implements AddonRegistry {
  private mails = new AddonKeyedMap<MailTemplateDeclaration>();

  // A mail name keys its edited copy, so two owners cannot share one.
  findConflicts(addon: ActivatedAddon): string[] {
    const conflicts: string[] = [];
    for (const mail of addon.manifest.mailTemplates ?? []) {
      const owner = this.owner(mail?.name);
      if (owner && owner !== addon.key) {
        conflicts.push(`mail template "${mail.name}" is already registered by "${owner}"`);
      }
    }
    return conflicts;
  }

  // A bad entry is skipped with a warning; the owner's other mails still
  // register. "file:" paths resolve against the addon's folder.
  register(addon: ActivatedAddon): void {
    const owner = addon.key;

    for (const entry of addon.manifest.mailTemplates ?? []) {
      const name = entry?.name;
      if (!isString(name) || name === "") {
        console.warn(`[nextpress] mail template from "${owner}" has no name -- skipped`);
        continue;
      }

      const existing = this.owner(name);
      if (existing !== undefined && existing !== owner) {
        warnTaken(name, owner, existing);
        continue;
      }

      try {
        this.mails.set(owner, name, toDeclaration(owner, addon.dir, entry));
        // A name looked up before it existed is cached as not found.
        purgeMailTemplates([name]);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        console.warn(`[nextpress] mail template "${name}" from "${owner}": ${reason} -- skipped`);
      }
    }
  }

  // For mails outside a manifest: drops the owner's entries under `names`, then adds
  // `declarations`. A name that another owner holds is left alone.
  replaceOwned(
    owner: string,
    names: string[],
    declarations: MailTemplateDeclaration[]
  ): void {
    for (const name of names) {
      if (this.owner(name) === owner) this.mails.delete(name);
    }

    for (const declaration of declarations) {
      const { name } = declaration;

      const existing = this.owner(name);
      if (existing !== undefined && existing !== owner) {
        warnTaken(name, owner, existing);
        continue;
      }

      const problem = tokenProblem(declaration);
      if (problem) {
        console.warn(`[nextpress] mail template "${name}" from "${owner}": ${problem} -- skipped`);
        continue;
      }

      this.mails.set(owner, name, declaration);
    }

    purgeMailTemplates([...names, ...declarations.map((declaration) => declaration.name)]);
  }

  // Purged too: the cache would keep serving a mail its owner no longer declares.
  unregisterAddon(addonKey: string): void {
    const names = this.mails.keysFor(addonKey);
    this.mails.deleteAddon(addonKey);
    purgeMailTemplates(names);
  }

  get(name: string): MailTemplateDeclaration | undefined {
    return this.mails.get(name);
  }

  owner(name: string): string | undefined {
    return this.mails.get(name)?.owner;
  }

  values(): MailTemplateDeclaration[] {
    return this.mails.values();
  }
}
