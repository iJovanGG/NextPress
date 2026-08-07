import { coreElementId } from "NextPress/addon-runtime/elementIds";
import ContainerElement from "NextPress/page-builder/elements/components/ContainerElement";
import ContainerElementBuilder from "NextPress/page-builder/elements/components/ContainerElement.builder";
import PageContentElement from "NextPress/page-builder/elements/components/PageContentElement";
import PageContentElementBuilder from "NextPress/page-builder/elements/components/PageContentElement.builder";
import LoginFormElement from "NextPress/page-builder/elements/components/LoginFormElement";
import AccordionElement from "NextPress/page-builder/elements/components/AccordionElement";
import TabsElement from "NextPress/page-builder/elements/components/TabsElement";
import HeadingElement from "NextPress/page-builder/elements/components/HeadingElement";
import TextElement from "NextPress/page-builder/elements/components/TextElement";
import CodeElement from "NextPress/page-builder/elements/components/CodeElement";
import LogoElement from "NextPress/page-builder/elements/components/LogoElement";
import MenuListElement from "NextPress/page-builder/elements/components/MenuListElement";
import FormElement from "NextPress/page-builder/elements/components/FormElement";
import FormElementBuilder from "NextPress/page-builder/elements/components/FormElement.builder";
import VideoElement from "NextPress/page-builder/elements/components/VideoElement";
import ButtonElement from "NextPress/page-builder/elements/components/ButtonElement";
import DividerElement from "NextPress/page-builder/elements/components/DividerElement";
import SpacerElement from "NextPress/page-builder/elements/components/SpacerElement";
import SpacerElementBuilder from "NextPress/page-builder/elements/components/SpacerElement.builder";
import CounterElement from "NextPress/page-builder/elements/components/CounterElement";
import GalleryElement from "NextPress/page-builder/elements/components/GalleryElement";
import CarouselElement from "NextPress/page-builder/elements/components/CarouselElement";
import IconElement from "NextPress/page-builder/elements/components/IconElement";
import ImageElement from "NextPress/page-builder/elements/components/ImageElement";
import HtmlElement from "NextPress/page-builder/elements/components/HtmlElement";
import SvgElement from "NextPress/page-builder/elements/components/SvgElement";
import ResetPasswordFormElement from "NextPress/page-builder/elements/components/ResetPasswordFormElement";
import TaxonomyPagesElement from "NextPress/page-builder/elements/components/TaxonomyPagesElement";
import ThemePartElement from "NextPress/page-builder/elements/components/ThemePartElement";
import HeaderElementBuilder from "NextPress/page-builder/elements/components/HeaderElement.builder";
import FooterElementBuilder from "NextPress/page-builder/elements/components/FooterElement.builder";
import { coreElementData } from "NextPress/page-builder/elements/coreElementData";
import type {
  CoreDataLoader,
  ElementType,
  PageElementComponent,
} from "NextPress/page-builder/registry/types";

export interface CoreElementComponents {
  component: PageElementComponent;
  builderModeComponent?: PageElementComponent;
  loadCoreData?: CoreDataLoader;
  // Here, not in the element's data: a structural element's component renders
  // its own builder chrome.
  elementType?: ElementType;
}

// The half of each core element that plain data cannot hold. Never import this
// from instrumentation: a "use client" component is a client reference only
// when imported from the RSC graph.
export const coreElementComponents: Record<string, CoreElementComponents> = {
  [coreElementId("container")]: {
    component: ContainerElement,
    builderModeComponent: ContainerElementBuilder,
    elementType: "structural",
  },
  [coreElementId("pagecontent")]: {
    component: PageContentElement,
    builderModeComponent: PageContentElementBuilder,
    elementType: "structural",
  },
  [coreElementId("image")]: { component: ImageElement },
  [coreElementId("html")]: { component: HtmlElement },
  [coreElementId("svg")]: { component: SvgElement },
  [coreElementId("icon")]: { component: IconElement, loadCoreData: coreElementData[coreElementId("icon")] },
  [coreElementId("heading")]: { component: HeadingElement },
  [coreElementId("text")]: { component: TextElement },
  [coreElementId("button")]: { component: ButtonElement },
  [coreElementId("logo")]: { component: LogoElement, loadCoreData: coreElementData[coreElementId("logo")] },
  [coreElementId("menu")]: { component: MenuListElement, loadCoreData: coreElementData[coreElementId("menu")] },
  [coreElementId("form")]: {
    component: FormElement,
    builderModeComponent: FormElementBuilder,
    loadCoreData: coreElementData[coreElementId("form")],
  },
  [coreElementId("video")]: { component: VideoElement },
  [coreElementId("code")]: { component: CodeElement, loadCoreData: coreElementData[coreElementId("code")] },
  [coreElementId("divider")]: { component: DividerElement },
  [coreElementId("spacer")]: {
    component: SpacerElement,
    builderModeComponent: SpacerElementBuilder,
    elementType: "structural",
  },
  [coreElementId("counter")]: { component: CounterElement },
  [coreElementId("gallery")]: { component: GalleryElement },
  [coreElementId("carousel")]: { component: CarouselElement },
  [coreElementId("taxonomyPages")]: {
    component: TaxonomyPagesElement,
    loadCoreData: coreElementData[coreElementId("taxonomyPages")],
  },
  [coreElementId("accordion")]: { component: AccordionElement },
  [coreElementId("tabs")]: { component: TabsElement },
  [coreElementId("loginform")]: {
    component: LoginFormElement,
  },
  [coreElementId("resetpasswordform")]: {
    component: ResetPasswordFormElement,
  },
  [coreElementId("header")]: {
    component: ThemePartElement,
    builderModeComponent: HeaderElementBuilder,
    loadCoreData: coreElementData[coreElementId("header")],
  },
  [coreElementId("footer")]: {
    component: ThemePartElement,
    builderModeComponent: FooterElementBuilder,
    loadCoreData: coreElementData[coreElementId("footer")],
  },
};
