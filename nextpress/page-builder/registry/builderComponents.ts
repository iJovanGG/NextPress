import type { ComponentType, ReactNode } from "react";
import ContainerElementBuilder from "../elements/components/ContainerElement.builder";
import PageContentElementBuilder from "../elements/components/PageContentElement.builder";
import ImageElement from "../elements/components/ImageElement";
import LoginFormElement from "../elements/components/LoginFormElement";
import ResetPasswordFormCanvas from "../elements/components/ResetPasswordFormElement.canvas";
import HeaderElementBuilder from "../elements/components/HeaderElement.builder";
import FooterElementBuilder from "../elements/components/FooterElement.builder";
import HeadingElement from "../elements/components/HeadingElement";
import TextElement from "../elements/components/TextElement";
import ButtonElement from "../elements/components/ButtonElement";
import DividerElement from "../elements/components/DividerElement";
import SpacerElementBuilder from "../elements/components/SpacerElement.builder";
import AccordionElement from "../elements/components/AccordionElement";
import TabsElement from "../elements/components/TabsElement";
import GalleryElement from "../elements/components/GalleryElement";
import CarouselElement from "../elements/components/CarouselElement";
import CounterElement from "../elements/components/CounterElement";
import HtmlElement from "../elements/components/HtmlElement";
import CodeElement from "../elements/components/CodeElement";
import LogoElement from "../elements/components/LogoElement";
import MenuListElement from "../elements/components/MenuListElement";
import FormElementBuilder from "../elements/components/FormElement.builder";
import VideoElement from "../elements/components/VideoElement";
import SvgElement from "../elements/components/SvgElement";
import IconElement from "../elements/components/IconElement";
import TaxonomyPagesElement from "../elements/components/TaxonomyPagesElement";

export type BuilderElementComponent = ComponentType<{
  children?: ReactNode;
  [prop: string]: unknown;
}>;

// The client-side twin of coreElementComponents: components cannot cross the RSC
// boundary, so the serialized config carries only an id and the client resolves
// the component from here.
export const builderComponents: Record<string, BuilderElementComponent> = {
  "core:container": ContainerElementBuilder,
  "core:pagecontent": PageContentElementBuilder,
  // The live component itself: it reads documentContext instead of a twin.
  "core:image": ImageElement,
  "core:loginform": LoginFormElement,
  "core:resetpasswordform": ResetPasswordFormCanvas,
  "core:header": HeaderElementBuilder,
  "core:footer": FooterElementBuilder,
  // Elements without a twin read documentContext and the selected prop themselves.
  "core:heading": HeadingElement,
  "core:text": TextElement,
  "core:button": ButtonElement,
  "core:divider": DividerElement,
  "core:spacer": SpacerElementBuilder,
  "core:accordion": AccordionElement,
  "core:tabs": TabsElement,
  "core:gallery": GalleryElement,
  "core:carousel": CarouselElement,
  "core:counter": CounterElement,
  "core:html": HtmlElement,
  "core:svg": SvgElement,
  "core:icon": IconElement,
  "core:logo": LogoElement,
  "core:menu": MenuListElement,
  "core:form": FormElementBuilder,
  "core:video": VideoElement,
  "core:code": CodeElement,
  "core:taxonomypages": TaxonomyPagesElement,
};
