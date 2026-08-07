"use client";

import AdvancedSettingsTab from "./AdvancedSettingsTab";
import SettingsDialog from "./SettingsDialog";

// The settings of a template editor: a template has no page fields, so only the
// advanced tools show. Nothing here waits for an OK, so the modal has only a close button.
export default function BuilderLayoutSettings({
  missingCount,
  onPurge,
  onReset,
  exportContent,
  busy = false,
  onClose,
}: {
  missingCount: number;
  onPurge: () => void;
  onReset: () => void;
  exportContent: () => string;
  // A load or a save is running, so the canvas must not be replaced.
  busy?: boolean;
  onClose: () => void;
}) {
  return (
    <SettingsDialog title="Layout settings" onClose={onClose}>
      <div className="flex flex-col gap-5 overflow-y-auto p-6">
        <AdvancedSettingsTab
          missingCount={missingCount}
          onPurge={onPurge}
          reset={{ onReset, disabled: busy }}
          exportContent={exportContent}
        />
      </div>
    </SettingsDialog>
  );
}
