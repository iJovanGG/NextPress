import NormalButton from "./NormalButton";
import type { Metadata } from "next";
import { renderSpecialPage, specialPageMetadata } from "NextPress/routing/specialPublicPage";
import PageRenderer from "NextPress/page-builder/PageRenderer";
import { elementId } from "NextPress/addon-runtime/elementIds";
import { getMenu } from "NextPress/menus/getMenu";
import Menu from "NextPress/menus/Menu";
import { PRIMARY_MENU } from "NextPress/menus/menuNames";

const renderer = new PageRenderer();

// Renders nothing while the testplugin addon is inactive.
const TEST_PLUGIN = elementId("testplugin", "testplugin");

export async function generateMetadata(): Promise<Metadata> {
  return specialPageMetadata("home");
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const special = await renderSpecialPage("home", await searchParams);
  if (special) return special;

  const testplugin = await renderer.get(TEST_PLUGIN);

  return (
    <div className="flex flex-col flex-1 items-center justify-center bg-zinc-50 font-sans dark:bg-black">
      <Menu items={await getMenu(PRIMARY_MENU)} />
      {renderer.stylesheets([TEST_PLUGIN])}
      {renderer.scripts([TEST_PLUGIN])}
      <main className="flex flex-1 w-full max-w-3xl flex-col items-center justify-center gap-4 py-32 px-16 bg-white dark:bg-black">
        <NormalButton label="Normal button clicked" />
        {testplugin}
      </main>
    </div>
  );
}
