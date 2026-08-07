import path from "node:path";
import { pathToFileURL } from "node:url";
import type { ReactNode } from "react";
import NextPressClientElement from "./components/NextPressClientElement";
import AddonStylesheet, { RequiredStylesheetLink } from "NextPress/addon-runtime/slot/AddonStylesheet";
import ChildrenWrapper from "NextPress/page-builder/elements/components/ChildrenWrapper";
import { serializeElement } from "./registry/serializeElement";
import { pageElement, pageElements } from "./pageElements";
import type {
  DocumentContext,
  FilePageElementConfig,
  PageElementComponent,
  PageElementConfig,
  SerializedPageElement,
} from "NextPress/page-builder/registry/types";

// Imports a prebuilt element file from disk and returns the named export.
async function loadComponent(
  filePath: string,
  exportName: string
): Promise<PageElementComponent> {
  const fileUrl = pathToFileURL(path.resolve(filePath)).href;
  // TODO: remove turbopackIgnore once plugins are always imported prebuilt
  const mod = await import(/* turbopackIgnore: true */ fileUrl);
  return mod[exportName];
}

// Resolves registered elements to ReactNodes. Subclassed rather than switched on
// a mode flag: PageBuilder and PageRenderer differ only in how they wrap an
// element and where its data comes from, which is what the protected hooks
// below are.
abstract class PageComposer {
  protected abstract readonly documentContext: DocumentContext;

  // Plain-data elements for the client builder. Defaults to every registered
  // element; pass ids to narrow it.
  serializeElements(ids?: string[]): SerializedPageElement[] {
    return this.entries(ids).map(([id, config]) => serializeElement(id, config));
  }

  // async, never blocking: a parser-blocking script would gate the rest of the
  // document on plugin bundles, so one slow bundle blanks the page below it.
  // A late bundle is NextPressClientElement's problem -- it suspends. The
  // preload starts the fetch before the parser reaches the tag.
  //
  // `ids` narrows this to what a page actually renders. Omit it for the
  // builder, where any element may be dropped in without another server pass.
  scripts(ids?: string[]): ReactNode {
    return this.clientEntries(ids).flatMap(([id, config]) => [
      <link key={`preload-${id}`} rel="preload" as="script" href={config.path} />,
      <script key={id} src={config.path} async data-nextpress-element={id} />,
    ]);
  }

  // The stylesheets of the same elements `scripts(ids)` selects: the required
  // ones first, each URL once, then each element's own.
  stylesheets(ids?: string[]): ReactNode {
    const entries = this.clientEntries(ids);
    const requiredUrls = new Set(entries.flatMap(([, config]) => config.requiredStylesheets ?? []));
    const required = [...requiredUrls].map((url) => <RequiredStylesheetLink key={`required-${url}`} href={url} />);
    const own = entries.flatMap(([id, config]) =>
      config.stylesheet
        ? [<AddonStylesheet key={`stylesheet-${id}`} href={config.stylesheet} />]
        : []
    );
    return [...required, ...own];
  }

  // With ids, a lookup per id rather than a pass over every registered element.
  private entries(ids?: string[]): [string, PageElementConfig][] {
    if (!ids) return pageElements();

    return [...new Set(ids)].flatMap((id) => {
      const config = pageElement(id);
      return config ? [[id, config] as [string, PageElementConfig]] : [];
    });
  }

  private clientEntries(ids?: string[]): [string, FilePageElementConfig][] {
    return this.entries(ids).filter(
      (entry): entry is [string, FilePageElementConfig] =>
        entry[1].strategy === "client"
    );
  }

  // A container's children are wrapped so the element itself never implements
  // dropping -- it just renders {children}.
  protected wrapChildren(
    config: PageElementConfig,
    children: ReactNode
  ): ReactNode {
    return (
      <ChildrenWrapper classes={config.childWrapperClasses}>
        {children}
      </ChildrenWrapper>
    );
  }

  // The rendered element, as this mode presents it. Display returns it as-is;
  // the builder wraps it in selection/drag chrome.
  protected present(
    _id: string,
    _config: PageElementConfig,
    element: ReactNode,
    _key: string
  ): ReactNode {
    return element;
  }

  // An element may substitute a different component in builder mode. Only the
  // builder resolves one, so the base never looks.
  protected async variantComponent(
    _config: PageElementConfig
  ): Promise<PageElementComponent | undefined> {
    return undefined;
  }

  // The props an element gets, after its loader has read the full ones.
  protected elementProps(
    _config: PageElementConfig,
    props: Record<string, unknown>
  ): Record<string, unknown> {
    return props;
  }

  // Server-side data for an element declaring loadData. Only PageRenderer runs
  // it: the builder has no route to load for and fetches on mount instead, so
  // dropping an element and reopening a saved page take one path.
  protected async resolveData(
    _config: PageElementConfig,
    _props?: Record<string, unknown>
  ): Promise<unknown> {
    return undefined;
  }

  // `key` is the React key, unique among siblings: a saved node's own key, since
  // two siblings may share an element id.
  async get(
    id: string,
    props?: Record<string, unknown>,
    children?: ReactNode,
    key: string = id
  ): Promise<ReactNode> {
    const config = pageElement(id);
    if (!config) return null;

    const wrapped = config.hasChildren
      ? this.wrapChildren(config, children)
      : children;

    // renderContext is for resolveData only -- stripped here so it never
    // reaches the element, where it would serialise into the client payload.
    const initialData = await this.resolveData(config, props);
    const { renderContext: _renderContext, ...rest } = props ?? {};

    // Undefined unless this composer resolves data and the element declares a
    // source, so an element without loadData is handed no initialData prop at
    // all rather than an explicit undefined.
    const withData = {
      ...this.elementProps(
        config,
        initialData === undefined ? rest : { ...rest, initialData }
      ),
      documentContext: this.documentContext,
    };

    // A builder variant carries its own editing behaviour (nested drop targets,
    // etc), so it is responsible for its own chrome and needs no shell.
    const variant = await this.variantComponent(config);
    if (variant) {
      const Component = variant;
      return (
        <Component key={key} {...withData}>
          {wrapped}
        </Component>
      );
    }

    let element: ReactNode;

    if (config.strategy === "component") {
      const Component = config.component;
      element = (
        <Component key={key} {...withData}>
          {wrapped}
        </Component>
      );
    } else if (config.strategy === "server") {
      const Component = await loadComponent(config.path, config.exportName);
      element = (
        <Component key={key} {...withData}>
          {wrapped}
        </Component>
      );
    } else {
      element = (
        <NextPressClientElement key={key} src={config.path} props={withData}>
          {wrapped}
        </NextPressClientElement>
      );
    }

    return this.present(id, config, element, key);
  }
}

export { loadComponent };
export default PageComposer;
