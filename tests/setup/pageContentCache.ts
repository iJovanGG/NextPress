import { beforeEach } from "vitest";
import { purgePageContent } from "NextPress/page-content/pageContentCache";

// The page content cache outlives a test, so a page one test mocked would answer the next.
beforeEach(purgePageContent);
