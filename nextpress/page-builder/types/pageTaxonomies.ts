// A taxonomy as the page settings dialog needs it, resolved by the builder
// route for the page's type.
export interface PageTaxonomyChoice {
  name: string;
  label: string;
  slug: string;
  routable: boolean;
  canAssign: boolean;
}
