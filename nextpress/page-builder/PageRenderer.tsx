import { Suspense, type ReactNode } from "react";
import ElementErrorBoundary from "NextPress/page-builder/components/ElementErrorBoundary";
import PageComposer from "./PageComposer";
import type { CanvasNode } from "NextPress/documents/tree";
import {
  buildArchiveFilterContext,
  buildFilterContext,
  type ArchiveFilterContext,
  type FilterContext,
} from "NextPress/filters/filterContext";
import { filterOutcome } from "NextPress/filters/filterOutcome";
import {
  getRequestContext,
  type PageRequestContext,
  type TaxonomyRequestContext,
} from "NextPress/request-store/requestStore";
import { pageElement } from "NextPress/page-builder/pageElements";
import {
  resolveSettings,
  sanitizeSettings,
} from "NextPress/page-builder/element-settings/settings";
import { elementAttributes, elementClasses } from "NextPress/page-builder/element-settings/pageCss";
import { backgroundVideoElement } from "NextPress/page-builder/BackgroundVideo";
import { loadInitialData, type LoadDataContext } from "NextPress/page-builder/registry/dataLoader";
import type { PageElementConfig } from "NextPress/page-builder/registry/types";

// The page's own route, passed to every element's loadData. Threaded through
// renderPage rather than held on the instance: a renderer built at module scope
// is shared by every request, so per-request state on it would leak across them.
export interface RenderContext {
  params?: Record<string, string | string[]>;
  searchParams?: Record<string, string | string[]>;
}

function requestFilterContext(
  request: PageRequestContext | TaxonomyRequestContext
): FilterContext | ArchiveFilterContext | undefined {
  if ("taxonomyName" in request) return buildArchiveFilterContext(request);
  return request.page ? buildFilterContext(request) : undefined;
}

// An invalid or throwing filter omits the node, and so does any filter without a request page
// or archive.
function omittedByFilter(
  node: CanvasNode,
  filterContext: FilterContext | ArchiveFilterContext | undefined
): boolean {
  if (!node.filter) return false;
  if (!filterContext) return true;

  const result = filterOutcome(node.filter, filterContext);
  if ("outcome" in result) return result.outcome === "omit";

  console.error(
    `[nextpress] filter on ${node.key} omitted the element: ${node.filter.expression} (${result.error})`
  );
  return true;
}

interface RenderedNode {
  output: ReactNode;
  ids: string[];
}

const OMITTED: RenderedNode = { output: null, ids: [] };

// Renders a saved document: the plain element, no canvas chrome. The builder
// resolves settings inside useBuilderManager; renderNode below does the same
// for the display path (resolveSettings merges defaults and drops fields hidden
// by a condition), so a page looks the same outside the canvas as inside it.
class PageRenderer extends PageComposer {
  protected readonly documentContext = "live";

  // The page and the script tags of the elements that rendered. The scripts
  // come last because only the render knows which elements failed.
  async renderPage(
    blocks: CanvasNode[],
    context: RenderContext = {}
  ): Promise<ReactNode> {
    const request = getRequestContext<PageRequestContext | TaxonomyRequestContext>();
    const filterContext = request && requestFilterContext(request);

    const rendered = await Promise.all(
      blocks.map((node) => this.renderNode(node, context, filterContext))
    );

    const ids = [...new Set(rendered.flatMap((entry) => entry.ids))].sort();
    return (
      <>
        {this.scripts(ids)}
        {rendered.map((entry) => entry.output)}
      </>
    );
  }

  // Runs the element's loadData here on the server, so a page ships its data in
  // the HTML and the browser makes no database-backed request of its own.
  // Whatever it returns is serialised into the page for a client element to
  // hydrate from -- see the loadData comment on AddonPageElement.
  protected override async resolveData(
    config: PageElementConfig,
    props?: Record<string, unknown>
  ): Promise<unknown> {
    const route = (props?.renderContext as RenderContext) ?? {};
    const context: LoadDataContext = {
      settings: (props?.settings as Record<string, unknown>) ?? {},
      params: route.params ?? {},
      searchParams: route.searchParams ?? {},
      documentContext: this.documentContext,
    };

    if (config.loadCoreData) return config.loadCoreData(context);
    if (!config.loadData) return undefined;

    return loadInitialData(config.loadData, context);
  }

  // After resolveData, so a loader still reads the media ids it may need.
  protected override elementProps(
    config: PageElementConfig,
    props: Record<string, unknown>
  ): Record<string, unknown> {
    const settings = props.settings as Record<string, unknown> | undefined;
    if (!settings) return props;
    return { ...props, settings: sanitizeSettings(config.settings ?? [], settings) };
  }

  // `ids` are the element ids that rendered, the node's own and its children's.
  // A node that is omitted or failed has none, so its script is not sent.
  private async renderNode(
    node: CanvasNode,
    context: RenderContext,
    filterContext: FilterContext | ArchiveFilterContext | undefined
  ): Promise<RenderedNode> {
    if (omittedByFilter(node, filterContext)) return OMITTED;

    const definition = pageElement(node.elementId);
    if (!definition) return OMITTED;

    const settings = resolveSettings(definition.settings ?? [], node.settings);
    const className = elementClasses(node);
    const attributes = elementAttributes(node);
    const backgroundVideo = backgroundVideoElement(node);
    const structural = definition.elementType === "structural";

    const renderedChildren = await Promise.all(
      node.children.map((child) => this.renderNode(child, context, filterContext))
    );
    const children = node.children.length
      ? renderedChildren.map((entry) => entry.output)
      : undefined;

    const element = await this.getOrOmit(node, {
      ...node.props,
      settings,
      nodeKey: node.key,
      ...(structural ? { className, attributes, backgroundVideo } : {}),
      renderContext: context,
    }, children);
    if (element === null) return OMITTED;

    // The page CSS targets these classes where the builder puts them. A div
    // around a structural element would break the flex layout, so it takes them.
    const box = structural ? (
      element
    ) : (
      <div {...attributes} className={className}>
        {backgroundVideo}
        {element}
      </div>
    );

    return {
      output: this.isolated(node.key, box),
      ids: [node.elementId, ...renderedChildren.flatMap((entry) => entry.ids)],
    };
  }

  // A loader or an import that throws omits the element. Logged here because
  // the page route never sees the error.
  private async getOrOmit(
    node: CanvasNode,
    props: Record<string, unknown>,
    children: ReactNode
  ): Promise<ReactNode> {
    try {
      return await this.get(node.elementId, props, children, node.key);
    } catch (error) {
      console.error(`[nextpress] element "${node.elementId}" (${node.key}) threw:`, error);
      return null;
    }
  }

  // The box and the element sit inside the boundary, so a render throw leaves
  // no empty box. Suspense lets the server render of a throwing part end at the
  // boundary instead of at the page.
  private isolated(key: string, box: ReactNode): ReactNode {
    return (
      <ElementErrorBoundary key={key} fallback={null}>
        <Suspense fallback={null}>{box}</Suspense>
      </ElementErrorBoundary>
    );
  }
}

export default PageRenderer;
