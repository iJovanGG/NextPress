"use client";

import { storedFields } from "NextPress/forms/shared/storedFields";
import { prepareForm, submitForm } from "NextPress/forms/actions";
import { botDetectionOn, type FormType } from "NextPress/forms/shared/formOptions";
import ClassicNextpressForm from "NextPress/forms/client/ClassicNextpressForm";
import type { PrepareAction, SubmitAction } from "NextPress/forms/client/NextpressForm";
import type { DisplayedForm } from "../form";
import { oneOf, POSITIONS } from "../basic";
import { buttonClassName } from "./buttonClasses";

type Destination = ({ target: string } | { action: SubmitAction }) & { prepare?: string | PrepareAction };

const DESTINATIONS: Record<FormType, (form: DisplayedForm) => Destination> = {
  contact: () => ({ action: submitForm, prepare: prepareForm }),
  custom: (form) => ({ target: form.options.targetUrl, prepare: form.options.prepareUrl || undefined }),
};

export default function FormElement({
  initialData,
  settings = {},
  inert = false,
}: {
  initialData?: unknown;
  settings?: Record<string, unknown>;
  inert?: boolean;
  [prop: string]: unknown;
}) {
  const form = initialData as DisplayedForm | null | undefined;
  if (!form) return null;

  const { options } = form;

  return (
    <ClassicNextpressForm
      {...DESTINATIONS[options.type](form)}
      formId={form.id}
      fields={storedFields(form.fields)}
      submitLabel={form.submitLabel}
      successText={options.successText}
      sendAgain={options.sendAgain}
      sendAgainLabel={options.sendAgainLabel}
      botDetection={botDetectionOn(options)}
      buttonClassName={buttonClassName(settings)}
      buttonAlignment={oneOf(POSITIONS, settings.buttonAlignment, "start")}
      inert={inert}
    />
  );
}
