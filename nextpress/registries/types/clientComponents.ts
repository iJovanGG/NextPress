// One client component as an addon declares it in its manifest.
//
// Distinct from a pageElement: this is a "use client" file another addon file
// imports, not something a user can drop onto a page. It needs a bundle and a
// registered name so the compiler can rewrite an import of it into a ClientSlot
// stub -- but it must never reach the page builder's element picker.
export interface AddonClientComponent {
  name: string;
  renderFile?: string;
  clientRenderFile?: string;
  serverRenderFile?: string;
  // The compiled CSS of the component's imports, when it has any.
  stylesheet?: string;
}
