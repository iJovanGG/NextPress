"use client";

import { useEffect, useEffectEvent, useState } from "react";
import ControlInput from "NextPress/components/input-controls/components/ControlInput";
import type { ControlConfig } from "NextPress/components/input-controls/types";
import type {
  SelectSettingField,
  SettingField,
  SettingOption,
} from "NextPress/page-builder/element-settings/settingsTypes";

export type SettingOptionsLoader = (
  args: Record<string, unknown>
) => Promise<SettingOption[]>;

function useRemoteOptions(
  field: SelectSettingField,
  args: Record<string, unknown>,
  load: SettingOptionsLoader
) {
  const isRemote = typeof field.options === "string";
  const argsKey = JSON.stringify(args);
  // Which request a result answers: a result for an older one means the list
  // is still loading.
  const requestKey = JSON.stringify([field.key, field.options, argsKey]);
  const [result, setResult] = useState<{
    requestKey: string;
    options: SettingOption[];
  }>();
  // The loader is a new closure on every render, so it must not restart the
  // effect.
  const runLoad = useEffectEvent(load);

  useEffect(() => {
    if (!isRemote) return;

    // Selecting another element mid-flight would otherwise let a stale response
    // overwrite the newer one.
    let stale = false;

    runLoad(JSON.parse(argsKey))
      .catch(() => [])
      .then((options) => {
        if (!stale) setResult({ requestKey, options });
      });

    return () => {
      stale = true;
    };
  }, [isRemote, argsKey, requestKey]);

  if (!isRemote) {
    return { options: field.options as SettingOption[], loading: false };
  }

  const loaded = result?.requestKey === requestKey;
  return { options: loaded ? result.options : [], loading: !loaded };
}

function RemoteSelect({
  field,
  value,
  inherited,
  dependencyValues,
  loadOptions,
  onChange,
}: {
  field: SelectSettingField;
  value: unknown;
  inherited?: unknown;
  dependencyValues: Record<string, unknown>;
  loadOptions: SettingOptionsLoader;
  onChange: (value: unknown) => void;
}) {
  const { options, loading } = useRemoteOptions(field, dependencyValues, loadOptions);
  // React reads `key` itself, so it must not be spread into the control.
  const { key, ...declared } = field;

  return (
    <ControlInput
      {...declared}
      name={key}
      styleType="compact"
      options={options}
      disabled={loading || field.disabled}
      placeholder={loading ? "Loading…" : field.placeholder}
      value={value as string | string[] | undefined}
      inherited={inherited as string | string[] | undefined}
      onChange={onChange}
    />
  );
}

// Turns a declared setting into a control config: the key becomes the
// control's name, and a select's options source is loaded here.
export default function SettingControl({
  field,
  value,
  inherited,
  dependencyValues,
  loadOptions,
  onChange,
}: {
  field: SettingField;
  value: unknown;
  // What the field inherits, shown as placeholders.
  inherited?: unknown;
  dependencyValues: Record<string, unknown>;
  loadOptions: SettingOptionsLoader;
  onChange: (value: unknown) => void;
}) {
  if (field.type === "select") {
    return (
      <RemoteSelect
        field={field}
        value={value}
        inherited={inherited}
        dependencyValues={dependencyValues}
        loadOptions={loadOptions}
        onChange={onChange}
      />
    );
  }

  // The field's own type decides the value type; the panel holds values as
  // unknown, so the config is built once here.
  const { key, ...declared } = field;
  const config = {
    ...declared,
    name: key,
    styleType: "compact",
    value,
    inherited,
    onChange,
  } as ControlConfig;

  return <ControlInput {...config} />;
}
