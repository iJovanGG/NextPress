import type { ComponentType, ReactNode } from "react";
import type { ViewportIcon } from "../viewports";

// Device shapes around the canvas of a narrower viewport, so its edges show.
// Each bezel is as thick on all sides, and the screen corner radius is the
// outer radius less the bezel, so the two curves stay parallel.

export interface DeviceFrameProps {
  children: ReactNode;
  // The width of the viewport, in px.
  width: number;
}

export interface DeviceFrame {
  Frame: ComponentType<DeviceFrameProps>;
  // The space the frame needs for a screen of the viewport width, in px. A
  // height of 0 means the frame fills the free height.
  size: (width: number) => { width: number; height: number };
}

const BEZEL = "bg-gray-900 shadow-theme-xl ring-1 ring-black/20 dark:bg-gray-800 dark:ring-white/10";

// Fills the free height; the canvas scrolls inside it. 12px bezel, 48px outer
// radius, a speaker slot in the top bezel.
function PhoneFrame({ children }: DeviceFrameProps) {
  return (
    <div className={`relative flex min-h-0 max-w-full flex-1 flex-col rounded-[48px] p-3 ${BEZEL}`}>
      <span aria-hidden="true" className="absolute top-1 left-1/2 h-1 w-14 -translate-x-1/2 rounded-full bg-gray-700" />
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[36px]">{children}</div>
    </div>
  );
}

// Fills the free height. 16px bezel, 36px outer radius, a camera dot in the
// top bezel.
function TabletFrame({ children }: DeviceFrameProps) {
  return (
    <div className={`relative flex min-h-0 max-w-full flex-1 flex-col rounded-[36px] p-4 ${BEZEL}`}>
      <span aria-hidden="true" className="absolute top-[5px] left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-gray-600" />
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[20px]">{children}</div>
    </div>
  );
}

// The lid bezel and the base, in px, around the 16:9 screen.
const LID = { side: 12, top: 12, bottom: 16 };
const BASE = { height: 14, overhang: 32 };

// A 16:9 screen in a lid, with a wider base under it.
function NotebookFrame({ children, width }: DeviceFrameProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center">
      <div
        className={`relative flex flex-col rounded-t-[18px] ${BEZEL}`}
        style={{ padding: `${LID.top}px ${LID.side}px ${LID.bottom}px` }}
      >
        <span aria-hidden="true" className="absolute top-[3px] left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-gray-600" />
        <div className="flex flex-col overflow-hidden rounded-md" style={{ width, aspectRatio: "16 / 9" }}>
          {children}
        </div>
      </div>
      <div
        aria-hidden="true"
        className="shrink-0 rounded-b-2xl bg-gray-300 shadow-theme-md ring-1 ring-black/10 dark:bg-gray-700 dark:ring-white/10"
        style={{ height: BASE.height, width: width + 2 * (LID.side + BASE.overhang) }}
      />
    </div>
  );
}

// Desktop has no frame: its canvas fills the free space.
export const DEVICE_FRAMES: Record<ViewportIcon, DeviceFrame | undefined> = {
  monitor: undefined,
  laptop: {
    Frame: NotebookFrame,
    size: (width) => ({
      width: width + 2 * (LID.side + BASE.overhang),
      height: Math.ceil((width * 9) / 16) + LID.top + LID.bottom + BASE.height,
    }),
  },
  tablet: { Frame: TabletFrame, size: (width) => ({ width: width + 32, height: 0 }) },
  phone: { Frame: PhoneFrame, size: (width) => ({ width: width + 24, height: 0 }) },
};
