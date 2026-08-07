import { cpanelTheme } from "NextPress/cpanel-components/theme/cpanelTheme";
import type { PageRequestContext, TaxonomyRequestContext } from "NextPress/request-store/requestStore";
import { BAR_BODY_CLASS, BAR_ID } from "./barDom";
import { cpanelBarFor } from "./barModel";
import CpanelBarScript from "./CpanelBarScript";
import CpanelBarView from "./CpanelBarView";
import { fitCpanelBar } from "./fitCpanelBar";

// The bar on a live page. Renders nothing for a visitor who may not see it.
export default async function CpanelBar({ context }: { context: PageRequestContext | TaxonomyRequestContext }) {
  const [bar, theme] = await Promise.all([cpanelBarFor(context), cpanelTheme()]);
  if (!bar) return null;

  // Runs while the browser parses, right after the bar, so the page shows the
  // right classes and the right layout at the first paint.
  const script = `(function(){
    var body = document.body;
    body.classList.add(${JSON.stringify(BAR_BODY_CLASS)});
    ${theme ? `body.classList.add(${JSON.stringify(theme)});` : ""}
    var bar = document.getElementById(${JSON.stringify(BAR_ID)});
    if (bar) (${fitCpanelBar.toString()})(bar);
  })()`;

  return (
    <>
      <CpanelBarView user={bar.user} items={bar.items} initialTheme={theme} />
      <CpanelBarScript code={script} />
    </>
  );
}
