// Synchronous, so Array.prototype.filter can use it.
export type CapabilityCheck = (capability?: string) => boolean;

// Declaring is not granting -- roles[] decides who holds it.
export interface CapabilityDeclaration {
  name: string;

  // Falls back to the name when absent, as addons.nameLabel does.
  label?: string;

  // Stamped at registration, never read from the manifest body.
  owner: string;
}

// The name may be a role the addon owns or an existing one it adds to.
// Neither its label nor a capability an admin has decided is overwritten.
export interface RoleDeclaration {
  name: string;
  label?: string;
  capabilities: string[];
  owner: string;
}
