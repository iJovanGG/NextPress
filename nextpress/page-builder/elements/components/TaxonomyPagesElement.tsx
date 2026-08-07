import Link from "next/link";
import { NextpressMedia } from "NextPress/media/NextpressMedia";
import type { DocumentContext } from "NextPress/page-builder/registry/types";
import {
  pageHref,
  pagerEntries,
  type PageCard,
  type PagerEntry,
  type TaxonomyPagesData,
} from "../taxonomyPagesView";

const DATE_FORMAT = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

function PlaceholderImage() {
  return (
    <div className="flex h-full w-full items-center justify-center bg-secondary/10 text-secondary/40">
      <svg viewBox="0 0 24 24" className="h-12 w-12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <circle cx="9" cy="10" r="1.5" />
        <path d="m4 18 5-5 4 4 3-3 4 4" />
      </svg>
    </div>
  );
}

function CardImage({ card }: { card: PageCard }) {
  if (!card.image) return <PlaceholderImage />;

  return (
    // Plain <img>: media is served through the CDN already, as for the Image element.
    <img
      src={new NextpressMedia(card.image).url("large")}
      alt={card.image.alt ?? ""}
      loading="lazy"
      className="h-full w-full object-cover"
    />
  );
}

function CardTitle({ card }: { card: PageCard }) {
  if (card.urlPath === null) return <h3>{card.title}</h3>;

  return (
    <h3>
      <Link href={`/${card.urlPath}`} className="text-primary">
        {card.title}
      </Link>
    </h3>
  );
}

function Card({ card }: { card: PageCard }) {
  return (
    <li className="overflow-hidden rounded-lg border border-secondary/20 bg-card dark:bg-card-dark">
      <div className="aspect-video">
        <CardImage card={card} />
      </div>
      <div className="flex flex-col gap-1 p-4">
        <CardTitle card={card} />
        {card.publishedAt && (
          <time dateTime={card.publishedAt} className="text-sm text-secondary">
            {DATE_FORMAT.format(new Date(card.publishedAt))}
          </time>
        )}
      </div>
    </li>
  );
}

const PAGER_ITEM = "min-w-8 rounded px-2 py-1 text-center";

function pagerLabel(entry: Exclude<PagerEntry, { kind: "gap" }>): string {
  if (entry.kind === "previous") return "Previous";
  if (entry.kind === "next") return "Next";
  return String(entry.page);
}

function PagerItem({ entry, data }: { entry: PagerEntry; data: TaxonomyPagesData }) {
  if (entry.kind === "gap") return <li className={`${PAGER_ITEM} text-secondary`}>…</li>;

  if (entry.kind === "page" && entry.current) {
    return (
      <li aria-current="page" className={`${PAGER_ITEM} bg-primary text-background`}>
        {entry.page}
      </li>
    );
  }

  return (
    <li>
      <Link href={pageHref(data.basePath, data.query, entry.page)} className={`${PAGER_ITEM} block text-primary`}>
        {pagerLabel(entry)}
      </Link>
    </li>
  );
}

function Pager({ data }: { data: TaxonomyPagesData }) {
  const entries = pagerEntries(data.page, data.lastPage);
  if (entries.length === 0) return null;

  return (
    <nav aria-label="Pages">
      <ul className="flex flex-wrap items-center justify-center gap-1">
        {entries.map((entry, index) => (
          <PagerItem key={index} entry={entry} data={data} />
        ))}
      </ul>
    </nav>
  );
}

// No hooks and no builder twin: the canvas and the live page render this same
// component, and documentContext decides what it shows outside an archive.
export default function TaxonomyPagesElement({
  initialData,
  documentContext,
}: {
  initialData?: unknown;
  documentContext?: DocumentContext;
  [prop: string]: unknown;
}) {
  const data = initialData as TaxonomyPagesData | null | undefined;

  if (!data) {
    if (documentContext !== "builder") return null;
    return (
      <div className="rounded border border-dashed border-secondary/40 p-4 text-sm text-secondary">
        Shows pages only on a taxonomy archive.
      </div>
    );
  }

  if (data.cards.length === 0) return <p className="text-secondary">No pages</p>;

  return (
    <div className="flex flex-col gap-8">
      <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {data.cards.map((card) => (
          <Card key={card.id} card={card} />
        ))}
      </ul>
      <Pager data={data} />
    </div>
  );
}
