// What an admin page declaration carries into the routing registry, whether it
// was declared as an adminMenuPage or an adminMenuSubPage. Menu-only fields are
// gone by this point: nesting and placement never affect matching.
export interface RoutablePage {
  // "blog/list/edit/[id]": the addon name, then the declared path.
  key: string;
  path: string;
  addonName: string;
  // The addon key that registered it.
  owner: string;
  title?: string;
  capability?: string;
  clientRenderFile?: string;
  serverRenderFile?: string;
  // The compiled CSS of the page's imports, when it has any.
  stylesheet?: string;
  serverOnly?: boolean;
}

// What an addon admin page component receives.
export interface AdminPageProps {
  params: Record<string, string>;
  searchParams: Record<string, string | string[] | undefined>;
}

// A path match: the page plus the values its [param] segments captured.
export interface PageMatch {
  page: RoutablePage;
  params: Record<string, string>;
}
