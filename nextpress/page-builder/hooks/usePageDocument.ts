"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { loadPage, savePage } from "../actions";
import type { SaveTemplateInput, TemplateActionResult } from "../templateActions";
import type { PageStatus } from "NextPress/db/schema/pages";
import { CORE_PAGE_TYPE, type PageMeta } from "NextPress/registries/types/pageTypes";
import { URL_PARENT_OPTION } from "NextPress/page-types/commonPageOptions";
import { extractRegions } from "NextPress/documents/regions";
import type { TermOption } from "NextPress/db/queries/terms";
import type { CanvasNode } from "NextPress/documents/tree";
import type { StyleMap } from "NextPress/documents/styleMap";
import type { BuilderManager } from "./useBuilderManager";

export type SaveStatus = "idle" | "loading" | "saving" | "saved" | "error";

const SAVED_SHOWN_MS = 3000;

// The page's terms, keyed by taxonomy name.
export type PageTerms = Record<string, TermOption[]>;

// The url of the term the page hangs under, when it is one of `terms`.
export function urlParentPath(meta: PageMeta, terms: PageTerms): string | undefined {
  const termId = meta[URL_PARENT_OPTION];
  if (typeof termId !== "number") return undefined;
  return Object.values(terms)
    .flat()
    .find((term) => term.value === String(termId))?.urlPath;
}

function termIds(terms: PageTerms): Record<string, number[]> {
  return Object.fromEntries(
    Object.entries(terms).map(([name, chosen]) => [
      name,
      chosen.map((term) => Number(term.value)),
    ])
  );
}

// The page's content as one string, so unsaved changes are a compare. The
// chosen status is left out: it only says what the Save button does.
function fingerprint(doc: {
  tree: CanvasNode[];
  styles: StyleMap;
  title: string;
  slug: string;
  meta: PageMeta;
  terms: PageTerms;
  createRedirectRoute: boolean;
  specialTypeChoice?: string;
}): string {
  return JSON.stringify([
    doc.tree,
    doc.styles,
    doc.title,
    doc.slug,
    doc.meta,
    termIds(doc.terms),
    doc.createRedirectRoute,
    doc.specialTypeChoice,
  ]);
}

// What the route resolves for a new page.
export interface NewPageStart {
  pageType: string;
  authorId: string;
  templateName?: string;
  hasLayout?: boolean;
  hasRegion?: boolean;
  layoutLabel?: string;
  // Whether the user may publish a page of this type. Only then does the page start as Publish.
  canPublish?: boolean;
}

// Page-level state (title, slug, status); BuilderManager owns the tree. The
// settings modal edits this locally -- nothing reaches the database until Save,
// so tree and metadata are written by one action. Identified by `id`, which is
// undefined until the first save creates the record.
export function usePageDocument(
  builder: BuilderManager,
  pageId: number | undefined,
  // A new page's type and author, resolved by the route. Seeded rather than
  // fetched: there is no record to load.
  newPage?: NewPageStart,
  // Set when the builder edits a template instead of a page: nothing is loaded
  // here, and Save calls `save`.
  template?: {
    pageType: string;
    templateName?: string;
    save: (input: SaveTemplateInput) => Promise<TemplateActionResult>;
  }
) {
  const [id, setId] = useState<number | undefined>(pageId);
  const [status, setStatus] = useState<SaveStatus>(
    pageId === undefined ? "idle" : "loading"
  );
  const [error, setError] = useState<string>();
  // The status the next save writes, chosen on the Save button.
  const [pageStatus, setPageStatus] = useState<PageStatus>(newPage?.canPublish ? "published" : "draft");
  // The stored record's status. Undefined until the first save creates the record.
  const [savedStatus, setSavedStatus] = useState<PageStatus>();
  // The label of the page's registered special type, when it has one.
  const [specialLabel, setSpecialLabel] = useState<string>();
  // The fixed url of that type, when it has one.
  const [fixedUrl, setFixedUrl] = useState<string>();
  // Whether that type has no registered default: the page must keep it.
  const [keepsSpecialType, setKeepsSpecialType] = useState(false);
  const [hasLayout, setHasLayout] = useState(newPage?.hasLayout ?? false);
  // True until the load says otherwise, so a stored page shows no warning meanwhile.
  const [hasRegion, setHasRegion] = useState(newPage?.hasRegion ?? true);
  // What the author calls the layout, as the server resolved it.
  const [layoutLabel, setLayoutLabel] = useState(newPage?.layoutLabel);
  const [hasStoredContent, setHasStoredContent] = useState(false);
  // The page type of the layout that renders the page, as the server resolved it.
  const [templateName, setTemplateName] = useState(newPage?.templateName ?? template?.templateName);
  // The registered special type the stored record holds.
  const [specialType, setSpecialType] = useState<string>();
  // The type chosen in the page settings, "" for none. Undefined while it is the stored one.
  const [specialTypeChoice, setSpecialTypeChoice] = useState<string>();
  // The page type's option values, by option key.
  const [meta, setMetaValues] = useState<PageMeta>({});
  const [terms, setTerms] = useState<PageTerms>({});
  // The url parent of the stored record, for the "View page" link.
  const [savedUrlParentPath, setSavedUrlParentPath] = useState<string>();
  // Fixed for the life of the record: seeded for a new page, loaded for a stored
  // one. The modal passes it to option controls as their owning id.
  const [pageType, setPageType] = useState(newPage?.pageType ?? template?.pageType ?? CORE_PAGE_TYPE);
  // Hoisted out of the save callback's dependencies: an optional chain there is
  // not a stable expression the compiler can track.
  const newPageType = newPage?.pageType;
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [authorId, setAuthorId] = useState(newPage?.authorId ?? "");
  const [createdAt, setCreatedAt] = useState(() => new Date());
  // What the stored record uses; diverges from `slug` while a rename is pending.
  const [savedSlug, setSavedSlug] = useState("");
  // Whether the pending rename should leave the old URL redirecting to the
  // new one
  const [createRedirectRoute, setCreateRedirectRoute] = useState(true);

  const { replaceTree } = builder;

  const currentPrint = useMemo(
    () =>
      fingerprint({
        tree: builder.tree,
        styles: builder.styles,
        title,
        slug,
        meta,
        terms,
        createRedirectRoute,
        specialTypeChoice,
      }),
    [builder.tree, builder.styles, title, slug, meta, terms, createRedirectRoute, specialTypeChoice]
  );

  // The fingerprint of the last load or save. A requested baseline is taken
  // on the next render, once a batched tree replacement has landed.
  const [baseline, setBaseline] = useState<string>();
  const [cleanRequested, setCleanRequested] = useState(true);
  if (cleanRequested) {
    setCleanRequested(false);
    setBaseline(currentPrint);
  }
  const dirty = baseline !== undefined && currentPrint !== baseline;

  // For a tree seeded outside this hook, such as a new page's template.
  const markClean = useCallback(() => setCleanRequested(true), []);

  // An undefined id has never been saved, so there is nothing to fetch.
  useEffect(() => {
    if (pageId === undefined) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- resets the status for a new page.
      setStatus("idle");
      return;
    }

    let cancelled = false;

    loadPage(pageId)
      .then((page) => {
        if (cancelled) return;

        if (!page) {
          setStatus("error");
          setError("That page no longer exists.");
          return;
        }

        replaceTree(page.tree, page.styleSettings, page.dormantContent);
        setId(page.id);
        setTitle(page.title);
        setSlug(page.slug);
        setSavedSlug(page.slug);
        // A trashed page would offer "Trash" again, which does nothing.
        setPageStatus(page.status === "trash" ? "draft" : page.status);
        setSavedStatus(page.status);
        setSpecialLabel(page.specialLabel);
        setFixedUrl(page.fixedUrl);
        setKeepsSpecialType(page.keepsSpecialType === true);
        setMetaValues(page.meta);
        setTerms(page.terms);
        setSavedUrlParentPath(urlParentPath(page.meta, page.terms));
        setPageType(page.pageType);
        setAuthorId(page.authorId);
        setCreatedAt(page.createdAt);
        setHasLayout(page.hasLayout);
        setHasRegion(page.hasRegion);
        setLayoutLabel(page.layoutLabel);
        setHasStoredContent(page.hasStoredContent);
        setTemplateName(page.templateName);
        setSpecialType(page.specialType);
        setStatus("idle");
        setCleanRequested(true);
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });

    return () => {
      cancelled = true;
    };
  }, [pageId, replaceTree]);

  const save = useCallback(
    async (nextStatus?: PageStatus) => {
      const target = nextStatus ?? pageStatus;
      // Captured now: an edit made while the save runs must stay unsaved.
      const sentTree = builder.tree;
      const sentStyles = builder.styles;
      builder.endMerge();
      setStatus("saving");
      setError(undefined);

      try {
        const result = await savePage({
          id,
          // Only the regions are stored; the layout around them supplies the rest.
          content: extractRegions(sentTree),
          // The server keeps only the entries of the nodes in `content`.
          styleSettings: sentStyles,
          title,
          slug,
          status: target,
          // Create only; the action ignores it once a record exists.
          pageType: newPageType,
          meta,
          terms: termIds(terms),
          createRedirectRoute,
          ...(specialTypeChoice !== undefined && { specialType: specialTypeChoice }),
        });

        if (!result.ok) {
          setError(result.error);
          setStatus("error");
          return result;
        }

        setId(result.page.id);
        setSlug(result.page.slug);
        setSavedSlug(result.page.slug);
        setSavedUrlParentPath(urlParentPath(meta, terms));
        setTitle(result.page.title);
        setPageStatus(result.page.status);
        setSavedStatus(result.page.status);
        setAuthorId(result.page.authorId);
        setCreatedAt(result.page.createdAt);
        setSpecialType(result.page.specialType);
        setSpecialLabel(result.page.specialLabel);
        setFixedUrl(result.page.fixedUrl);
        setKeepsSpecialType(result.page.keepsSpecialType === true);
        // What was sent, with the values the server settled.
        setBaseline(
          fingerprint({
            tree: sentTree,
            styles: sentStyles,
            title: result.page.title,
            slug: result.page.slug,
            meta,
            terms,
            createRedirectRoute,
          })
        );
        // A refused type stays chosen, so the page stays unsaved and the next save tries it again.
        if (result.specialTypeError !== undefined) {
          setError(result.specialTypeError);
          setStatus("error");
          return result;
        }
        setSpecialTypeChoice(undefined);
        setStatus("saved");
        return result;
      } catch {
        setStatus("error");
        return { ok: false as const, error: "Could not save the page." };
      }
    },
    [builder, id, slug, title, pageStatus, meta, terms, newPageType, createRedirectRoute, specialTypeChoice]
  );

  const templatePageType = template?.pageType;
  const saveTemplate = template?.save;
  const saveTemplateDocument = useCallback(async () => {
    if (templatePageType === undefined || saveTemplate === undefined) {
      return { ok: false as const, error: "No template is open." };
    }

    const sentTree = builder.tree;
    const sentStyles = builder.styles;
    builder.endMerge();
    setStatus("saving");
    setError(undefined);

    try {
      const result = await saveTemplate({
        pageType: templatePageType,
        content: sentTree,
        styleSettings: sentStyles,
      });

      if (!result.ok) {
        setError(result.error);
        setStatus("error");
        return result;
      }

      setBaseline(
        fingerprint({
          tree: sentTree,
          styles: sentStyles,
          title,
          slug,
          meta,
          terms,
          createRedirectRoute,
        })
      );
      setStatus("saved");
      return result;
    } catch {
      setStatus("error");
      return { ok: false as const, error: "Could not save the template." };
    }
  }, [builder, templatePageType, saveTemplate, title, slug, meta, terms, createRedirectRoute]);

  // Records what the next Save will write; does not write itself.
  const setMeta = useCallback(
    (next: {
      title: string;
      slug: string;
      meta?: PageMeta;
      terms?: PageTerms;
      createRedirectRoute?: boolean;
      // "" for none. A choice of the stored type is no change.
      specialType?: string;
    }) => {
      setTitle(next.title);
      setSlug(next.slug);
      if (next.meta !== undefined) setMetaValues(next.meta);
      if (next.terms !== undefined) setTerms(next.terms);
      if (next.createRedirectRoute !== undefined)
        setCreateRedirectRoute(next.createRedirectRoute);
      if (next.specialType !== undefined) {
        setSpecialTypeChoice(next.specialType === (specialType ?? "") ? undefined : next.specialType);
      }
      // A pending edit invalidates an earlier "Saved" badge.
      setStatus((current) => (current === "saved" ? "idle" : current));
      setError(undefined);
    },
    [specialType]
  );

  // "Saved" confirms a save, so it does not stay on screen.
  useEffect(() => {
    if (status !== "saved") return;
    const timer = setTimeout(
      () => setStatus((shown) => (shown === "saved" ? "idle" : shown)),
      SAVED_SHOWN_MS
    );
    return () => clearTimeout(timer);
  }, [status]);

  // Clears a failure from the screen. The next failed save sets it again.
  const dismissError = useCallback(() => {
    setError(undefined);
    setStatus((current) => (current === "error" ? "idle" : current));
  }, []);

  const chooseStatus = useCallback((next: PageStatus) => {
    setPageStatus(next);
    setStatus((current) => (current === "saved" ? "idle" : current));
  }, []);

  return {
    id,
    status,
    error,
    pageStatus,
    savedStatus,
    specialLabel,
    fixedUrl,
    keepsSpecialType,
    dirty,
    meta,
    terms,
    pageType,
    hasLayout,
    hasRegion,
    layoutLabel,
    hasStoredContent,
    templateName,
    specialType,
    chosenSpecialType: specialTypeChoice ?? specialType ?? "",
    dormantRegions: Object.keys(builder.dormant),
    title,
    slug,
    savedSlug,
    savedUrlParentPath,
    createRedirectRoute,
    authorId,
    createdAt,
    save: template ? saveTemplateDocument : save,
    setMeta,
    dismissError,
    chooseStatus,
    markClean,
  };
}

export type PageDocument = ReturnType<typeof usePageDocument>;
