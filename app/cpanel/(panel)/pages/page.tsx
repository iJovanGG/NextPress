import { redirect } from "next/navigation";
import { CORE_PAGE_TYPE } from "NextPress/registries/types/pageTypes";

// Every list is a type's list, so the bare route is the core type's. One code
// path serves all of them.
export default function PagesPage() {
  redirect(`/cpanel/pages/${CORE_PAGE_TYPE}`);
}
