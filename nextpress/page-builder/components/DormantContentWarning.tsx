import { WarningAlert } from "NextPress/cpanel-components/AdminAlert";
import { LinkAdminButton, SecondaryAdminButton } from "NextPress/cpanel-components/AdminButton";

interface DormantContentWarningProps {
  // The regions that the layout lacks and that still hold content.
  regions: string[];
  // Whether the layout has a region, and whether the page type has a layout.
  hasRegion: boolean;
  hasLayout: boolean;
  // What the author calls the layout. Absent when no layout renders.
  layoutLabel: string | undefined;
  // Whether the stored content has at least one node.
  hasContent: boolean;
  onMove: () => void;
  onDismiss: () => void;
}

const STAYS_STORED = "Its stored content does not show and stays stored.";

function noRegionText({ hasLayout, layoutLabel, hasContent }: DormantContentWarningProps): string {
  if (!hasLayout) return hasContent ? `The page has no layout. ${STAYS_STORED}` : "The page has no region for content.";

  const sentence = `The page uses the ${layoutLabel} layout. That layout has no region that can accept content.`;
  return hasContent ? `${sentence} ${STAYS_STORED}` : sentence;
}

export default function DormantContentWarning(props: DormantContentWarningProps) {
  const { regions, hasRegion, onMove, onDismiss } = props;

  if (!hasRegion) {
    return (
      <WarningAlert className="m-2" title="No region for content">
        <p>{noRegionText(props)}</p>
        <DismissRow onDismiss={onDismiss} />
      </WarningAlert>
    );
  }

  if (regions.length === 0) return null;

  return (
    <WarningAlert className="m-2" title="Content in a region the layout no longer has">
      <p>{regions.join(", ")} does not show on the page. Save deletes it.</p>
      <DismissRow onDismiss={onDismiss} onMove={onMove} />
    </WarningAlert>
  );
}

function DismissRow({ onDismiss, onMove }: { onDismiss: () => void; onMove?: () => void }) {
  return (
    <div className="mt-2 flex gap-3">
      {onMove && (
        <SecondaryAdminButton size="sm" onClick={onMove}>
          Move content
        </SecondaryAdminButton>
      )}
      <LinkAdminButton size="sm" onClick={onDismiss}>
        Dismiss
      </LinkAdminButton>
    </div>
  );
}
