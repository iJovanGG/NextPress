"use client";

import type { ReactNode } from "react";
import ControlInput from "NextPress/components/input-controls/components/ControlInput";
import type { ControlConfig } from "NextPress/components/input-controls/types";
import { botDetectionOn, isEmailField, rateLimitOf, type FormOptions, type FormType } from "../../shared/formOptions";
import type { StoredFormField } from "../../shared/formTypes";
import { SettingRow, SwitchSetting } from "./FieldSettings";

const TYPE_OPTIONS: { value: FormType; label: string }[] = [
  { value: "contact", label: "Contact" },
  { value: "custom", label: "Custom" },
];

const BOT_DETECTION_OFF_WARNING =
  "Bot detection is off for this site. Set TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY to turn it on.";

export interface FormSettingsValues {
  title: string;
  name: string;
  submitLabel: string;
  options: FormOptions;
}

type ChangeOptions = (patch: Partial<FormOptions>) => void;

function Control({ config }: { config: ControlConfig }) {
  return <ControlInput {...config} styleType="compact" />;
}

function TextSetting({
  label,
  name,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  name: string;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  return (
    <SettingRow label={label}>
      <Control config={{ type: "text", name, value, placeholder, onChange: (text) => onChange(text ?? "") }} />
    </SettingRow>
  );
}

function ContactSettings({
  options,
  fields,
  onOptions,
}: {
  options: FormOptions;
  fields: readonly StoredFormField[];
  onOptions: ChangeOptions;
}) {
  const emailFields = fields.filter(isEmailField).map((field) => ({ value: field.control.name, label: field.label || field.control.name }));

  return (
    <>
      <TextSetting
        label="Send to"
        name="sendTo"
        value={options.sendTo}
        placeholder="one@example.com, two@example.com"
        onChange={(sendTo) => onOptions({ sendTo })}
      />
      <SwitchSetting
        label="Send email confirmation"
        name="sendConfirmation"
        value={options.sendConfirmation}
        onChange={(sendConfirmation) => onOptions({ sendConfirmation })}
      />
      {options.sendConfirmation && (
        <SettingRow label="Email field of the visitor">
          <Control
            config={{
              type: "select",
              name: "confirmationField",
              placeholder: emailFields.length > 0 ? "Select a field" : "The form has no email field",
              options: emailFields,
              value: options.confirmationField || undefined,
              onChange: (value) => onOptions({ confirmationField: typeof value === "string" ? value : "" }),
            }}
          />
        </SettingRow>
      )}
    </>
  );
}

function CustomSettings({ options, onOptions }: { options: FormOptions; onOptions: ChangeOptions }) {
  return (
    <>
      <TextSetting
        label="Target URL"
        name="targetUrl"
        value={options.targetUrl}
        placeholder="/api/something"
        onChange={(targetUrl) => onOptions({ targetUrl })}
      />
      <TextSetting
        label="Prepare URL"
        name="prepareUrl"
        value={options.prepareUrl ?? ""}
        placeholder="/api/something/prepare"
        onChange={(prepareUrl) => onOptions({ prepareUrl })}
      />
    </>
  );
}

function WholeNumberSetting({
  label,
  name,
  value,
  disabled,
  onChange,
}: {
  label: string;
  name: string;
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  // A blank input changes nothing, so the stored value is always a whole number of 1 or more.
  function change(typed: number | undefined) {
    if (typed !== undefined) onChange(Math.max(1, Math.round(typed)));
  }

  return (
    <SettingRow label={label}>
      <Control config={{ type: "number", name, value, min: 1, step: 1, disabled, onChange: change }} />
    </SettingRow>
  );
}

function RateLimitSettings({ options, onOptions }: { options: FormOptions; onOptions: ChangeOptions }) {
  const rateLimit = rateLimitOf(options);

  return (
    <div className="space-y-2">
      <SwitchSetting
        label="Rate limit"
        name="rateLimit"
        value={rateLimit.enabled}
        onChange={(enabled) => onOptions({ rateLimit: { ...rateLimit, enabled } })}
      />
      <WholeNumberSetting
        label="Submissions"
        name="rateLimitCount"
        value={rateLimit.count}
        disabled={!rateLimit.enabled}
        onChange={(count) => onOptions({ rateLimit: { ...rateLimit, count } })}
      />
      <WholeNumberSetting
        label="Minutes"
        name="rateLimitMinutes"
        value={rateLimit.minutes}
        disabled={!rateLimit.enabled}
        onChange={(minutes) => onOptions({ rateLimit: { ...rateLimit, minutes } })}
      />
    </div>
  );
}

const TYPE_SETTINGS: Record<
  FormType,
  (props: { options: FormOptions; fields: readonly StoredFormField[]; onOptions: ChangeOptions }) => ReactNode
> = {
  contact: ContactSettings,
  custom: CustomSettings,
};

export default function FormSettings({
  values,
  fields,
  onChange,
  onOptions,
  botDetectionAvailable,
}: {
  values: FormSettingsValues;
  fields: readonly StoredFormField[];
  onChange: (patch: Partial<Omit<FormSettingsValues, "options">>) => void;
  onOptions: ChangeOptions;
  // Both Turnstile keys are set on the server. Without them, the switch has no effect yet.
  botDetectionAvailable: boolean;
}) {
  const { options } = values;
  const TypeSettings = TYPE_SETTINGS[options.type];

  return (
    <div className="space-y-4 p-4">
      <TextSetting label="Title" name="title" value={values.title} onChange={(title) => onChange({ title })} />
      <TextSetting label="Name" name="formName" value={values.name} onChange={(name) => onChange({ name })} />
      <TextSetting
        label="Submit button label"
        name="submitLabel"
        value={values.submitLabel}
        onChange={(submitLabel) => onChange({ submitLabel })}
      />

      <SettingRow label="Type">
        <Control
          config={{
            type: "select",
            name: "formType",
            options: TYPE_OPTIONS,
            value: options.type,
            onChange: (type) => onOptions({ type: type === "custom" ? "custom" : "contact" }),
          }}
        />
      </SettingRow>

      <TypeSettings options={options} fields={fields} onOptions={onOptions} />

      <div className="space-y-1">
        <SwitchSetting
          label="Bot detection"
          name="botDetection"
          value={botDetectionOn(options)}
          onChange={(botDetection) => onOptions({ botDetection })}
        />
        {!botDetectionAvailable && (
          <p className="text-theme-xs text-gray-500 dark:text-gray-400">{BOT_DETECTION_OFF_WARNING}</p>
        )}
      </div>

      <RateLimitSettings options={options} onOptions={onOptions} />

      <SettingRow label="Success text">
        <Control
          config={{
            type: "richtext",
            name: "successText",
            value: options.successText,
            onChange: (successText) => onOptions({ successText: successText ?? [] }),
          }}
        />
      </SettingRow>

      <SwitchSetting
        label="Allow multiple submissions"
        name="sendAgain"
        value={options.sendAgain}
        onChange={(sendAgain) => onOptions({ sendAgain })}
      />
      {options.sendAgain && (
        <TextSetting
          label="Send again button label"
          name="sendAgainLabel"
          value={options.sendAgainLabel}
          onChange={(sendAgainLabel) => onOptions({ sendAgainLabel })}
        />
      )}
    </div>
  );
}
