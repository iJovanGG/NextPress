import { pageOptionsFor } from "NextPress/page-types/pageOptionValues";
import { CORE_PAGE_TYPE } from "NextPress/registries/types/pageTypes";
import { collectElementIds } from "NextPress/documents/regions";
import type { RequestPage } from "NextPress/request-store/requestStore";
import type { SpecialPageDefault } from "NextPress/special-pages/loadSpecialPageDefault";
import { composePage } from "NextPress/templates/composePage";
import RenderedPage, { pageRequestFields } from "./RenderedPage";

// No record holds default content, so it has no id, author or creation date.
function defaultRequestPage(name: string, label: string): Omit<RequestPage, "templateName"> {
  return {
    title: label,
    slug: name,
    authorId: "",
    pageType: CORE_PAGE_TYPE,
    status: "published",
    createdAt: new Date(0),
    specialType: name,
    options: pageOptionsFor(CORE_PAGE_TYPE, {}),
  };
}

// A special type's default content, rendered as a core page.
export default function DefaultSpecialPage({
  name,
  path,
  defaultContent,
  searchParams,
}: {
  name: string;
  path: string;
  defaultContent: SpecialPageDefault;
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const { label, content, css } = defaultContent;
  const pageStylesheet = css && (
    <style href={`nextpress-special-${name}`} precedence="nextpress-page">
      {css}
    </style>
  );
  const body = { pageType: CORE_PAGE_TYPE, content, elements: collectElementIds(content) };

  return (
    <RenderedPage
      page={{ compose: () => composePage(body), pageStylesheet }}
      requestFields={pageRequestFields(defaultRequestPage(name, label))}
      path={path}
      params={{}}
      searchParams={searchParams}
    />
  );
}
