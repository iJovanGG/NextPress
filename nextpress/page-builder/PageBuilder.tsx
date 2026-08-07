import type { ReactNode } from "react";
import PageComposer, { loadComponent } from "./PageComposer";
import BuilderShell from "NextPress/page-builder/components/BuilderShell";
import ChildrenWrapperBuilder from "NextPress/page-builder/elements/components/ChildrenWrapper.builder";
import type {
  PageElementComponent,
  PageElementConfig,
} from "NextPress/page-builder/registry/types";

// Renders elements for the admin canvas: drop targets around children, and
// selection chrome around anything that cannot supply its own.
class PageBuilder extends PageComposer {
  protected readonly documentContext = "builder";

  // The builder wrapper is the drop target and enforces childrenType.
  protected override wrapChildren(
    config: PageElementConfig,
    children: ReactNode
  ): ReactNode {
    return (
      <ChildrenWrapperBuilder
        accepts={config.childrenType ?? "*"}
        excludes={config.childrenExclude}
        classes={config.childWrapperClasses}
      >
        {children}
      </ChildrenWrapperBuilder>
    );
  }

  // A separate build of the same element carrying editing behaviour, which is
  // how a layout element stays JS-free on a displayed page.
  protected override async variantComponent(
    config: PageElementConfig
  ): Promise<PageElementComponent | undefined> {
    if (config.builderModeComponent) return config.builderModeComponent;
    if (config.strategy !== "component" && config.builderModePath) {
      return loadComponent(config.builderModePath, config.exportName);
    }
    return undefined;
  }

  // No builder variant: the element cannot supply its own editing behaviour (a
  // server-rendered one has no hooks at all), so the shell provides it.
  // `element` crosses into this client component as already-rendered server
  // output, so the element itself never becomes client code.
  protected override present(
    id: string,
    config: PageElementConfig,
    element: ReactNode,
    key: string
  ): ReactNode {
    return (
      <BuilderShell key={key} elementId={id} label={config.label ?? id}>
        {element}
      </BuilderShell>
    );
  }
}

export default PageBuilder;
