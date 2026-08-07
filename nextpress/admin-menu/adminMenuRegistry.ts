import type {
  AdminMenuPage,
  AdminMenuSubPage,
  AdminMenuTreeNode,
  ClientMenuItem,
} from "NextPress/admin-menu/types/adminMenu";
import type { CapabilityCheck } from "NextPress/authorization/capabilityTypes";
import type { AddonLoadFailure } from "NextPress/registries/types/loading";
import { iconError, iconSvg } from "NextPress/icons/iconValue";
import { CORE_KEY, type ActivatedAddon, type AddonRegistry } from "NextPress/addons/types";
import { adminPageKey } from "NextPress/admin-addon-pages/adminPageRegistry";

// Menu placement only -- adminPageRegistry owns routing. No manager wraps this:
// assembling a menu runs no addon code, so there is nothing for one to own.
//
// The tree is the store. Nodes are added and removed in place rather than
// reassembled from declarations, so there is one shape to reason about.

// Where an addon's declarations sort by default: after every core item, which
// keeps today's order for an addon that asks for no position.
const DEFAULT_ORDER = 1000;

// A node as a source declares it: its own key, or the key it hangs under.
export interface AdminMenuPageDecl {
  key: string;
  label: string;
  href?: string;
  order?: number;
  capability?: string;
  // An icon value, checked at registration.
  icon?: string;
}

// Only top-level entries carry an icon.
export interface AdminMenuSubPageDecl
  extends Omit<AdminMenuPageDecl, "key" | "icon"> {
  parentKey: string;
}

// A child still waiting for its parent. Kept with its owner so deactivating
// the addon that declared it takes it away too.
interface OrphanNode extends AdminMenuSubPageDecl {
  owner: string;
}

export class AdminMenuRegistry implements AddonRegistry {
  private tree: AdminMenuTreeNode[] = [];
  private orphans: OrphanNode[] = [];

  // A taken key is reported when it registers, never refused.
  findConflicts(): string[] {
    return [];
  }

  // The addon's admin pages, plus core's links. A projection problem is
  // reported, not refused.
  register(addon: ActivatedAddon): void {
    const projected = projectAdminMenuDeclarations(
      addon.name,
      addon.manifest.adminMenuPages ?? [],
      addon.manifest.adminMenuSubPages ?? []
    );
    for (const failure of projected.failures) {
      console.warn(`[nextpress] admin menu: "${addon.key}" -- ${failure.reason}`);
    }

    const links = addon.manifest.adminMenuLinks;
    this.addPages(
      addon.key,
      [...projected.pages, ...(links?.pages ?? [])],
      [...projected.subPages, ...(links?.subPages ?? [])]
    );
  }

  unregisterAddon(addonKey: string): void {
    this.removeOwner(addonKey);
  }

  nodes(): AdminMenuTreeNode[] {
    return this.tree;
  }

  orphanedSubPages(): AdminMenuSubPageDecl[] {
    return this.orphans;
  }

  // Parents first, then the orphans the new parents adopt, then this owner's own
  // children -- so a child never looks for a parent that is about to arrive.
  // Page types and taxonomies add their entries here under owners of their own.
  addPages(
    owner: string,
    pages: AdminMenuPageDecl[],
    subPages: AdminMenuSubPageDecl[]
  ): void {
    const failures: AddonLoadFailure[] = [];
    const tree = this.tree;

    for (const page of pages) {
      const held = tree.find((node) => node.key === page.key);
      if (held) {
        // A suffix would make parentKey bind to whichever addon loaded first,
        // and load order is database order. Reported, not resolved.
        failures.push({
          addonName: owner,
          reason:
            held.owner === CORE_KEY
              ? `adminMenuKey is reserved by core: ${page.key}`
              : `adminMenuKey already taken by "${held.owner}": ${page.key}`,
        });
        continue;
      }
      const iconProblem = page.icon === undefined ? undefined : iconError(page.icon);
      if (iconProblem) {
        failures.push({
          addonName: owner,
          reason: `menu icon for ${page.label}: ${iconProblem}`,
        });
      }
      tree.push(toNode(page, owner));
    }

    // The new parents may adopt children an earlier activation left waiting.
    this.orphans = this.orphans.filter((orphan) => !attach(tree, orphan, orphan.owner));

    for (const sub of subPages) {
      // An unlabelled child is routable but never listed, so it never enters
      // the tree and never counts as an orphan.
      if (!sub.label) continue;
      if (attach(tree, sub, owner)) continue;
      this.orphans.push({ ...sub, owner });
      failures.push({
        addonName: owner,
        reason: `no menu item named "${sub.parentKey}" for: ${sub.label}`,
      });
    }

    sortTree(tree);
    report(failures);
  }

  // Drops everything this owner contributed, wherever it landed. A child of a
  // departing parent is re-orphaned rather than deleted, so reactivating the
  // parent puts it back.
  removeOwner(owner: string): void {
    const tree = this.tree;
    const orphaned: OrphanNode[] = [];

    for (let i = tree.length - 1; i >= 0; i -= 1) {
      const node = tree[i];

      if (node.owner === owner) {
        for (const child of node.children) {
          if (child.owner !== owner) orphaned.push(toOrphan(child, node.key));
        }
        tree.splice(i, 1);
        continue;
      }

      node.children = node.children.filter((child) => child.owner !== owner);
    }

    this.orphans = [...this.orphans.filter((orphan) => orphan.owner !== owner), ...orphaned];
  }

  // Per-request read. Denied branches are dropped rather than hidden, so a user
  // never receives the existence of a screen they cannot open, and the node
  // shape narrows to what the sidebar actually renders.
  menuFor(can: CapabilityCheck = () => true): ClientMenuItem[] {
    const prune = (nodes: AdminMenuTreeNode[]): ClientMenuItem[] =>
      nodes
        .filter((node) => can(node.capability))
        .map((node) => ({
          label: node.label,
          ...(node.href ? { href: node.href } : {}),
          ...(node.icon ? { icon: iconSvg(node.icon) } : {}),
          children: prune(node.children),
        }));

    return prune(this.tree);
  }
}

// An invalid icon is dropped, so the entry shows its letter badge.
function toNode(page: AdminMenuPageDecl, owner: string): AdminMenuTreeNode {
  return {
    key: page.key,
    owner,
    label: page.label,
    href: page.href,
    icon:
      page.icon !== undefined && iconError(page.icon) === undefined
        ? page.icon
        : undefined,
    capability: page.capability,
    order: page.order ?? DEFAULT_ORDER,
    children: [],
  };
}

// A child of a removed parent goes back to waiting, keeping what it needs to
// be placed again.
function toOrphan(child: AdminMenuTreeNode, parentKey: string): OrphanNode {
  return {
    parentKey,
    owner: child.owner,
    label: child.label,
    href: child.href,
    order: child.order,
    capability: child.capability,
  };
}

// Places one child under the parent its parentKey names. Two levels only, so a
// child never becomes a parent itself.
function attach(
  tree: AdminMenuTreeNode[],
  sub: AdminMenuSubPageDecl,
  owner: string
): boolean {
  const parent = tree.find((node) => node.key === sub.parentKey);
  if (!parent) return false;

  parent.children.push(
    toNode({ ...sub, key: `${sub.parentKey}/${sub.href ?? sub.label}` }, owner)
  );
  return true;
}

// Ties break on the key, never on insertion order -- that is the whole point,
// since addons load in database order.
function sortTree(tree: AdminMenuTreeNode[]): void {
  const byOrderThenKey = (a: AdminMenuTreeNode, b: AdminMenuTreeNode) =>
    a.order === b.order ? a.key.localeCompare(b.key) : a.order - b.order;

  tree.sort(byOrderThenKey);
  for (const node of tree) node.children.sort(byOrderThenKey);
}

// Reported here rather than by the caller: an orphan is a fact about the whole
// tree, so activating one addon can orphan or adopt another's pages, and no
// single caller knows when to look.
function report(failures: AddonLoadFailure[]): void {
  for (const failure of failures) {
    console.warn(
      `[nextpress] admin menu: "${failure.addonName}" -- ${failure.reason}`
    );
  }
}

// Turns one addon's manifest declarations into menu declarations. A page whose
// path carries a [param] has no single URL, so it can never be a link -- the
// page stays routable and only its menu entry is dropped.
export function projectAdminMenuDeclarations(
  addonName: string,
  pages: AdminMenuPage[],
  subPages: AdminMenuSubPage[]
): {
  pages: AdminMenuPageDecl[];
  subPages: AdminMenuSubPageDecl[];
  failures: AddonLoadFailure[];
} {
  const failures: AddonLoadFailure[] = [];
  const outPages: AdminMenuPageDecl[] = [];
  const outSubPages: AdminMenuSubPageDecl[] = [];

  const href = (path: string) => `/cpanel/adminpage/${adminPageKey(addonName, path)}`;

  const collectSub = (sub: AdminMenuSubPage, parentKey: string) => {
    // No label is how a page says "routable, never listed".
    if (!sub.menuLabel) return;
    if (sub.path.includes("[")) {
      failures.push({
        addonName,
        reason: `menuLabel ignored on parameterised path: ${sub.path}`,
      });
      return;
    }
    outSubPages.push({
      parentKey,
      label: sub.menuLabel,
      href: href(sub.path),
      order: sub.order,
      capability: sub.capability,
    });
  };

  for (const page of pages) {
    const key = page.adminMenuKey ?? addonName;

    if (page.path.includes("[")) {
      failures.push({
        addonName,
        reason: `menuLabel ignored on parameterised path: ${page.path}`,
      });
    } else {
      outPages.push({
        key,
        label: page.menuLabel,
        href: href(page.path),
        order: page.order,
        capability: page.capability,
        icon: page.icon,
      });
    }
  }

  for (const sub of subPages) {
    if (!sub.parentKey) {
      failures.push({
        addonName,
        reason: `adminMenuSubPages entry has no parentKey: ${sub.path}`,
      });
      continue;
    }
    collectSub(sub, sub.parentKey);
  }

  return { pages: outPages, subPages: outSubPages, failures };
}
