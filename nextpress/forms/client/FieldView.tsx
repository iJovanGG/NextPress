import type { ControlConfig } from "NextPress/components/input-controls/types";
import { renderRichText } from "NextPress/page-builder/elements/richTextRenderer";
import { controlDeclaration } from "./fieldControls";
import { fieldHas, type FormField } from "../shared/formTypes";

function BusySpinner() {
  return (
    <svg
      role="progressbar"
      aria-label="Loading"
      className="np-form__spinner"
      viewBox="0 0 24 24"
    >
      <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="4" opacity="0.25" />
      <path d="M22 12a10 10 0 0 0-10-10" fill="none" stroke="currentColor" strokeWidth="4" />
    </svg>
  );
}

// The builder canvas passes `inert`, so a click only selects.
export default function FieldView({
  field,
  id,
  value,
  error,
  onChange,
  inert,
  disabled,
  busy,
}: {
  field: FormField;
  id: string;
  value: unknown;
  error?: string;
  onChange: (value: unknown) => void;
  inert?: boolean;
  disabled?: boolean;
  // A handler of the control runs.
  busy?: boolean;
}) {
  const { component: Control, validate: _validate, emptyValue: _emptyValue, ...declared } = field.control;
  // No default: a control shows its default for an undefined value, so a cleared field would refill.
  const config = { ...controlDeclaration({ ...field, control: declared }), default: undefined, id, value, onChange, disabled } as ControlConfig;
  if (!fieldHas(field.control.type, "label")) return <Control {...config} />;

  return (
    <>
      <label htmlFor={id} className="np-form__label">
        {field.label}
        {field.control.required && <span className="np-form__required"> *</span>}
        {busy && <BusySpinner />}
      </label>
      <div inert={inert}>
        <Control {...config} />
      </div>
      {field.description && field.description.length > 0 && (
        <div className="np-form__description">{renderRichText(field.description)}</div>
      )}
      {error && <p className="np-form__field-error">{error}</p>}
    </>
  );
}
