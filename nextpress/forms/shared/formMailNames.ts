import type { FormOptions } from "./formOptions";

// No server imports: the form builder uses these to link to the templates.

export function notifyMailName(formId: number): string {
  return `form:${formId}:notify`;
}

export function confirmationMailName(formId: number): string {
  return `form:${formId}:confirmation`;
}

export function formMailNames(formId: number): string[] {
  return [notifyMailName(formId), confirmationMailName(formId)];
}

export function hasNotifyMail(options: FormOptions): boolean {
  return options.type === "contact" && options.sendTo.trim() !== "";
}

export function hasConfirmationMail(options: FormOptions): boolean {
  return options.type === "contact" && options.sendConfirmation;
}
