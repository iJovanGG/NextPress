const LABEL = "Omitted for current context";

// The first label sits at the top left, so a small element still shows it. The second row is shifted by half a tile.
const TILE = `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="160"><g font-family="sans-serif" font-size="12" fill="white" fill-opacity="0.55"><text x="8" y="16">${LABEL}</text><text x="268" y="96">${LABEL}</text></g></svg>`;
const TILE_IMAGE = `url("data:image/svg+xml,${encodeURIComponent(TILE)}")`;

// Lets clicks through, as the hidden preview does, so the children stay selectable.
export default function OmittedOverlay() {
  return (
    <div
      data-omitted-overlay=""
      className="pointer-events-none absolute inset-0 z-[5] rounded bg-gray-900/60"
      style={{ backgroundImage: TILE_IMAGE }}
    >
      <span className="sr-only">{LABEL}</span>
    </div>
  );
}
