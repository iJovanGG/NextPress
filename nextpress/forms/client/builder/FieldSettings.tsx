"use client";

import { useState, type ReactNode } from "react";
import ControlInput from "NextPress/components/input-controls/components/ControlInput";
import type { ControlConfig, SelectOption } from "NextPress/components/input-controls/types";
import { allowedTypeList } from "NextPress/media/uploadPolicy";
import { CONTAINER_SIZES, sizeLabel } from "../../shared/containerSizes";
import { defaultControlDeclaration } from "../fieldControls";
import { changeWidth, FIELD_WIDTHS, inheritedWidth, type FieldWidth } from "../../shared/fieldWidths";
import {
  BOOLEAN_DISPLAYS,
  controlHas,
  fieldHas,
  TEXT_INPUT_TYPES,
  type ControlPatch,
  type FileUploadFormControl,
  type StoredFormControl,
  type StoredFormControlType,
  type StoredFormField,
} from "../../shared/formTypes";

export function SettingRow({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <span className="block text-theme-xs font-medium text-gray-600 dark:text-gray-300">{label}</span>
      {children}
      {error && <span className="block text-theme-xs text-error-600 dark:text-error-400">{error}</span>}
    </div>
  );
}

// The host fills in the control's value and onChange.
function Control({ config }: { config: ControlConfig }) {
  return <ControlInput {...config} styleType="compact" />;
}

interface SettingsActions {
  change: (patch: ControlPatch) => void;
  setOptions: (options: SelectOption[]) => void;
}

type ControlOf<Type extends StoredFormControlType> = Extract<StoredFormControl, { type: Type }>;

// A new item has no label and no value until the admin types them.
function optionsSettings(
  control: ControlOf<"select" | "radio" | "toggles">,
  { setOptions }: SettingsActions
): ReactNode {
  return (
    <SettingRow label="Options">
      <Control
        config={{
          type: "repeater",
          name: "options",
          itemTitle: "{label}",
          fields: [
            { key: "label", type: "text", label: "Label" },
            { key: "value", type: "text", label: "Value" },
          ],
          value: control.options as unknown as Record<string, unknown>[],
          onChange: (items) => setOptions((items ?? []) as unknown as SelectOption[]),
        }}
      />
    </SettingRow>
  );
}

function NumberSetting({
  label,
  name,
  value,
  onChange,
}: {
  label: string;
  name: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
}) {
  return (
    <SettingRow label={label}>
      <Control config={{ type: "number", name, value, onChange }} />
    </SettingRow>
  );
}

// The min and the max of a date or a time, which the control of the type edits.
function isoLimitsSettings(type: "date" | "time") {
  return (control: ControlOf<"date" | "time">, { change }: SettingsActions): ReactNode => (
    <>
      {(["min", "max"] as const).map((key) => (
        <SettingRow key={key} label={key === "min" ? "Earliest" : "Latest"}>
          <Control
            config={{
              type,
              name: key,
              value: control[key],
              onChange: (value) => change({ [key]: value }),
            }}
          />
        </SettingRow>
      ))}
    </>
  );
}

const MB = 1024 * 1024;

const FILE_TYPE_OPTIONS = allowedTypeList().map((value) => ({ value, label: value }));

interface SizeVariantItem {
  label?: string;
  edge?: number;
}

// The repeater keeps its own items, so a new item with no label stays on screen.
// The control stores only the items that have a label.
function SizeVariantsSetting({ control, change }: { control: FileUploadFormControl; change: SettingsActions["change"] }) {
  const [items, setItems] = useState<SizeVariantItem[]>(() =>
    Object.entries(control.sizeVariants ?? {}).map(([label, edge]) => ({ label, edge }))
  );

  function changeItems(changed: SizeVariantItem[]) {
    setItems(changed);
    const labelled = changed.filter((item) => item.label);
    const sizeVariants = Object.fromEntries(labelled.map((item) => [item.label, item.edge]));
    change({ sizeVariants: labelled.length === 0 ? undefined : sizeVariants });
  }

  return (
    <SettingRow label="Image variants">
      <Control
        config={{
          type: "repeater",
          name: "sizeVariants",
          itemTitle: "{label}",
          fields: [
            { key: "label", type: "text", label: "Label" },
            { key: "edge", type: "number", label: "Longest edge (px)" },
          ],
          value: items as Record<string, unknown>[],
          onChange: (changed) => changeItems((changed ?? []) as SizeVariantItem[]),
        }}
      />
    </SettingRow>
  );
}

// No upload location: the form sets it.
function fileUploadSettings(control: FileUploadFormControl, { change }: SettingsActions): ReactNode {
  return (
    <>
      <SettingRow label="File types">
        <Control
          config={{
            type: "select",
            name: "fileTypes",
            multiple: true,
            options: FILE_TYPE_OPTIONS,
            value: control.fileTypes,
            onChange: (value) => change({ fileTypes: value ?? [] }),
          }}
        />
      </SettingRow>
      <NumberSetting
        label="Max file size (MB)"
        name="maxFileSize"
        value={control.maxFileSize / MB}
        onChange={(size) => change({ maxFileSize: size === undefined ? undefined : Math.round(size * MB) })}
      />
      <SizeVariantsSetting control={control} change={change} />
      <NumberSetting
        label="Upload valid time (seconds)"
        name="uploadValidTime"
        value={control.uploadValidTime}
        onChange={(uploadValidTime) => change({ uploadValidTime })}
      />
      <SwitchSetting
        label="Multiple files"
        name="multiple"
        value={control.multiple}
        onChange={(multiple) => change({ multiple, maxFiles: multiple ? 2 : undefined })}
      />
      {control.multiple && (
        <NumberSetting
          label="Max files"
          name="maxFiles"
          value={control.maxFiles}
          onChange={(maxFiles) => change({ maxFiles })}
        />
      )}
      <SwitchSetting
        label="Private"
        name="private"
        value={control.private}
        // The cpanel serves the private files of the builder forms, and only the type "form".
        onChange={(isPrivate) =>
          change(isPrivate ? { private: true, uploadType: "form" } : { private: undefined, uploadType: undefined })
        }
      />
    </>
  );
}

// The settings only that control type has. One entry per type.
const TYPE_SETTINGS: {
  [Type in StoredFormControlType]: (control: ControlOf<Type>, actions: SettingsActions) => ReactNode;
} = {
  text: (control, { change }) => (
    <SettingRow label="Input type">
      <Control
        config={{
          type: "select",
          name: "inputType",
          options: TEXT_INPUT_TYPES.map((value) => ({ value, label: value })),
          value: control.inputType ?? "text",
          onChange: (value) => change({ inputType: value }),
        }}
      />
    </SettingRow>
  ),
  textarea: (control, { change }) => (
    <NumberSetting label="Rows" name="rows" value={control.rows} onChange={(rows) => change({ rows })} />
  ),
  number: (control, { change }) => (
    <>
      <NumberSetting label="Min" name="min" value={control.min} onChange={(min) => change({ min })} />
      <NumberSetting label="Max" name="max" value={control.max} onChange={(max) => change({ max })} />
      <NumberSetting label="Step" name="step" value={control.step} onChange={(step) => change({ step })} />
    </>
  ),
  boolean: (control, { change }) => (
    <SettingRow label="Display as">
      <Control
        config={{
          type: "select",
          name: "display",
          options: BOOLEAN_DISPLAYS.map((value) => ({ value, label: value })),
          value: control.display ?? "switch",
          onChange: (value) => change({ display: value }),
        }}
      />
    </SettingRow>
  ),
  select: optionsSettings,
  radio: optionsSettings,
  toggles: optionsSettings,
  date: isoLimitsSettings("date"),
  datetime: () => null,
  time: isoLimitsSettings("time"),
  hidden: () => null,
  fileupload: fileUploadSettings,
};

// One call for a control of any type: each entry takes the control of its own type.
function typeSettings(control: StoredFormControl, actions: SettingsActions): ReactNode {
  const settings = TYPE_SETTINGS[control.type] as (control: StoredFormControl, actions: SettingsActions) => ReactNode;
  return settings(control, actions);
}

const WIDTH_OPTIONS = FIELD_WIDTHS.map((width) => ({ value: String(width), label: `${width}%` }));

// One select for each container size. An empty one shows the width it inherits.
function WidthSettings({
  field,
  onChange,
}: {
  field: StoredFormField;
  onChange: (patch: Partial<StoredFormField>) => void;
}) {
  return (
    <SettingRow label="Width by container width">
      <div className="grid grid-cols-2 gap-2">
        {CONTAINER_SIZES.map((size) => (
          <label key={size.id} className="block space-y-0.5">
            <span className="block text-[10px] text-gray-400">{sizeLabel(size)}</span>
            <Control
              config={{
                type: "select",
                name: `width-${size.id}`,
                options: WIDTH_OPTIONS,
                value: field.widths?.[size.id] === undefined ? undefined : String(field.widths[size.id]),
                inherited: String(inheritedWidth(field.widths, size.id)),
                onChange: (value) =>
                  onChange({
                    widths: changeWidth(
                      field.widths,
                      size.id,
                      value === undefined ? undefined : (Number(value) as FieldWidth)
                    ),
                  }),
              }}
            />
          </label>
        ))}
      </div>
    </SettingRow>
  );
}

export function SwitchSetting({
  label,
  name,
  value,
  onChange,
}: {
  label: string;
  name: string;
  value: boolean | undefined;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm text-gray-700 dark:text-gray-200">{label}</span>
      <Control config={{ type: "boolean", name, value, onChange: (on) => onChange(on === true) }} />
    </div>
  );
}

export default function FieldSettings({
  field,
  nameError,
  onLabel,
  onChange,
  onControl,
  onOptions,
}: {
  field: StoredFormField;
  nameError: string | undefined;
  onLabel: (label: string) => void;
  onChange: (patch: Partial<StoredFormField>) => void;
  onControl: (patch: ControlPatch) => void;
  onOptions: (options: SelectOption[]) => void;
}) {
  const type = field.control.type;
  const has = (key: keyof StoredFormField) => fieldHas(type, key);

  return (
    <div className="space-y-4 p-4">
      {has("label") && (
        <SettingRow label="Label">
          <Control
            config={{ type: "text", name: "label", value: field.label, onChange: (value) => onLabel(value ?? "") }}
          />
        </SettingRow>
      )}

      <SettingRow label="Name" error={nameError}>
        <Control
          config={{
            type: "text",
            name: "fieldName",
            value: field.control.name,
            onChange: (value) => onControl({ name: value ?? "" }),
          }}
        />
      </SettingRow>

      <SettingRow label="ID">
        <Control
          config={{
            type: "text",
            name: "controlId",
            value: field.control.id,
            onChange: (value) => onControl({ id: value || undefined }),
          }}
        />
      </SettingRow>

      {typeSettings(field.control, { change: onControl, setOptions: onOptions })}

      {controlHas(type, "placeholder") && (
        <SettingRow label="Placeholder">
          <Control
            config={{
              type: "text",
              name: "placeholder",
              value: field.control.placeholder,
              onChange: (value) => onControl({ placeholder: value }),
            }}
          />
        </SettingRow>
      )}

      {has("description") && (
        <SettingRow label="Description">
          <Control
            config={{
              type: "richtext",
              name: "description",
              value: field.description,
              onChange: (value) => onChange({ description: value }),
            }}
          />
        </SettingRow>
      )}

      {controlHas(type, "default") && (
        <SettingRow label="Default value">
          <Control
            config={
              {
                ...defaultControlDeclaration(field),
                name: "default",
                placeholder: undefined,
                value: field.control.default,
                onChange: (value: unknown) => onControl({ default: value }),
              } as ControlConfig
            }
          />
        </SettingRow>
      )}

      {has("widths") && <WidthSettings field={field} onChange={onChange} />}

      {controlHas(type, "required") && (
        <SwitchSetting
          label="Required"
          name="required"
          value={field.control.required}
          onChange={(required) => onControl({ required })}
        />
      )}

      {has("sendInSubmit") && (
        <SwitchSetting
          label="Send in submit"
          name="sendInSubmit"
          value={field.sendInSubmit}
          onChange={(sendInSubmit) => onChange({ sendInSubmit })}
        />
      )}
    </div>
  );
}
