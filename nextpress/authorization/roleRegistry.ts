import { ADMIN_ROLE } from "./capabilityKeys";
import type { ActivatedAddon, AddonRegistry } from "NextPress/addons/types";

// One assembled structure rather than entries per addon: several addons add
// capabilities to one role, and a request wants the union, not the parts.
export interface RoleEntry {
  // Whoever registered the name first. A later addon adding capabilities to an
  // existing role does not take it over.
  owner: string;
  label: string;
  caps: Set<string>;
}

// A role's delta against an element's requiredRoles default.
export interface ElementRoleOverride {
  elementId: string;
  allowedRoles: string[];
  blockedRoles: string[];
}

// What a non-admin role gets with no stored override: every role when the
// element lists none, else only the listed ones.
export function defaultAllowsElement(role: string, requiredRoles: string[] | undefined): boolean {
  return requiredRoles === undefined || requiredRoles.includes(role);
}

// The stored override (if any) over the element's default. The admin is the caller's case.
export function effectiveAllowsElement(
  role: string,
  stored: ElementRoleOverride | undefined,
  requiredRoles: string[] | undefined
): boolean {
  if (stored?.blockedRoles.includes(role)) return false;
  if (stored?.allowedRoles.includes(role)) return true;
  return defaultAllowsElement(role, requiredRoles);
}

export class RoleRegistry implements AddonRegistry {
  private roles = new Map<string, RoleEntry>();
  private elementPermissions = new Map<string, ElementRoleOverride>();

  // Merging into another owner's role is the design, so nothing conflicts.
  findConflicts(): string[] {
    return [];
  }

  register(addon: ActivatedAddon): void {
    for (const role of addon.manifest.roles ?? []) {
      const existing = this.roles.get(role.name);

      if (!existing) {
        this.roles.set(role.name, {
          owner: addon.key,
          label: role.label ?? role.name,
          caps: new Set(role.capabilities),
        });
        continue;
      }

      // Unioned, never replaced: adding to someone else's role is the point.
      for (const capName of role.capabilities) existing.caps.add(capName);

      // Fills in a label the owner never gave, but never overwrites one.
      if (existing.label === role.name && role.label) existing.label = role.label;
    }
  }

  // Owned roles only. Capabilities this addon added to another owner's role stay
  // until the process restarts -- removing them would need per-capability
  // provenance this registry deliberately does not keep.
  unregisterAddon(addonKey: string): void {
    for (const [name, entry] of this.roles) {
      if (entry.owner === addonKey) this.roles.delete(name);
    }
  }

  capsFor(roleName: string): Set<string> | undefined {
    const entry = this.roles.get(roleName);
    return entry && new Set(entry.caps);
  }

  can(roleName: string, capability: string): boolean {
    return this.roles.get(roleName)?.caps.has(capability) ?? false;
  }

  hasCaps(roleName: string, ...capabilities: (string | undefined)[]): boolean {
    const required = capabilities.filter((name): name is string => !!name);
    if (required.length === 0) return true;

    const caps = this.roles.get(roleName)?.caps;
    return caps !== undefined && required.every((name) => caps.has(name));
  }

  // Replaces every held override; the loader passes all of them.
  setElementPermissions(overrides: ElementRoleOverride[]): void {
    this.elementPermissions = new Map(overrides.map((override) => [override.elementId, override]));
  }

  // Whether the role may place the element. The admin always may; then the
  // stored blocked and allowed roles, then the element's requiredRoles, where no
  // list means every role.
  canPlaceElement(role: string, elementId: string, requiredRoles: string[] | undefined): boolean {
    if (role === ADMIN_ROLE) return true;

    return effectiveAllowsElement(role, this.elementPermissions.get(elementId), requiredRoles);
  }

  list(): { name: string; label: string }[] {
    return [...this.roles].map(([name, entry]) => ({ name, label: entry.label }));
  }

  // Admin short-circuits so a bare boot always has one usable role, whatever the
  // registry holds.
  isActive(role: string | undefined): boolean {
    if (role === undefined) return false;
    if (role === ADMIN_ROLE) return true;
    return this.roles.has(role);
  }
}
