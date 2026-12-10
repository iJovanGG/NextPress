"use server";

import { revalidatePath } from "next/cache";
import type { DbExecutor } from "NextPress/db/client";
import type { SavedPageRoute } from "NextPress/db/queries/routes";
import { purgeMenus } from "NextPress/menus/menuCache";
import { purgeCdnMenus, purgeCdnUrlTrees } from "NextPress/cdn/cdnTags";
import { pageContentTransaction } from "NextPress/page-content/pageContentNotify";
import { recordMenuInvalidation } from "NextPress/menus/menuInvalidationNotify";
import {
  findSpecialTypeHolderId,
  listSpecialPageOptions,
} from "NextPress/db/queries/specialPages";
import { canCurrentUserManageOptions } from "NextPress/guards/sectionGuards";
import { nextpressRegistries } from "NextPress/registries/nextpressRegistries";
import {
  clearSpecialType,
  NO_MOVE,
  reassignSpecialPage,
  setSpecialType,
  SpecialPageRefusal,
} from "NextPress/special-pages/assignSpecialPage";
import { hasRegisteredDefault } from "NextPress/special-pages/specialPageDefault";
import type { SaveOptionsState } from "NextPress/cpanel-components/options/types";
import type { MultiSelectPage, SelectOption } from "NextPress/components/input-controls/types";

// Posts an empty value, the same as a select that no page was chosen in.
const NO_PAGE: SelectOption = { value: "", label: "No page" };

async function loadChoices(
  name: string,
  search: string | undefined,
  page: number
): Promise<MultiSelectPage<SelectOption>> {
  if (!(await canCurrentUserManageOptions())) {
    throw new Error("[nextpress] not authorised");
  }

  const declared = nextpressRegistries.specialPages.declared().some((decl) => decl.name === name);
  if (!declared || !Number.isInteger(page) || page < 1) return { options: [], hasMore: false };

  const found = await listSpecialPageOptions(name, { search, page });
  // A type without a registered default must keep its page.
  const offersNoPage = search === undefined && page === 1 && hasRegisteredDefault(name);
  return offersNoPage ? { ...found, options: [NO_PAGE, ...found.options] } : found;
}

export async function loadSpecialPageChoices(name: string, page: number) {
  return loadChoices(name, undefined, page);
}

export async function searchSpecialPageChoices(name: string, text: string, page: number) {
  return loadChoices(name, text, page);
}

// The posted page id, or undefined for a missing or non-numeric field.
function postedPageId(posted: FormDataEntryValue | null): number | undefined {
  if (typeof posted !== "string" || posted === "") return undefined;
  const id = Number(posted);
  return Number.isInteger(id) ? id : undefined;
}

// "No page" clears the holder. A page id gives the type to that page.
async function applyPostedValue(
  name: string,
  posted: FormDataEntryValue | null,
  tx: DbExecutor
): Promise<SavedPageRoute> {
  const holderId = await findSpecialTypeHolderId(name, tx);
  if (posted === NO_PAGE.value) {
    return holderId === undefined ? NO_MOVE : clearSpecialType(holderId, tx);
  }

  const pageId = postedPageId(posted);
  if (pageId === undefined || pageId === holderId) return NO_MOVE;
  if (holderId === undefined) return setSpecialType(pageId, name, tx);
  return reassignSpecialPage(name, pageId, tx);
}

export async function saveSpecialPages(
  _previous: SaveOptionsState,
  formData: FormData,
): Promise<SaveOptionsState> {
  if (!(await canCurrentUserManageOptions())) return { error: "Not allowed." };

  const menuNames = new Set<string>();
  const urls = new Set<string>();
  try {
    await pageContentTransaction(async (tx) => {
      for (const { name } of nextpressRegistries.specialPages.declared()) {
        const moved = await applyPostedValue(name, formData.get(name), tx);
        for (const menuName of moved.menuNames) menuNames.add(menuName);
        for (const url of moved.urls) urls.add(url);
      }

      await recordMenuInvalidation(tx, [...menuNames]);
    });
  } catch (error) {
    if (error instanceof SpecialPageRefusal) return { error: error.message };
    console.error("[nextpress] saveSpecialPages failed", error);
    return { error: "Could not save." };
  }

  purgeMenus([...menuNames]);
  await purgeCdnUrlTrees([...urls]);
  await purgeCdnMenus([...menuNames]);
  for (const url of urls) revalidatePath(`/${url}`);
  revalidatePath("/cpanel/options/special-pages");
  return { message: "Saved." };
}
