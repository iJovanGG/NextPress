import { hiddenControl } from "NextPress/components/input-controls/factory/hiddenControl";
import { textControl } from "NextPress/components/input-controls/factory/textControl";
import type { ControlHandle, FormHandle } from "NextPress/forms/shared/formHandles";
import type { FormField } from "NextPress/forms/shared/formTypes";

// The fields of the sign-in, reset request and new password forms. The forms show them,
// and the routes check the posted values with them.

export const LOGIN_FIELDS: FormField[] = [
  { label: "Email", control: textControl({ name: "email", inputType: "email", autoComplete: "username", required: true }) },
  {
    label: "Password",
    control: textControl({ name: "password", inputType: "password", autoComplete: "current-password", required: true }),
  },
];

export const REQUEST_RESET_FIELDS: FormField[] = [
  { label: "Email", control: textControl({ name: "email", inputType: "email", autoComplete: "username", required: true }) },
];

export const PASSWORDS_DIFFER = "The two passwords do not match.";

// Runs on a change of either password, so a fix in either one clears the error. An empty confirmation shows no error yet.
function checkPasswordsMatch(_value: unknown, _control: ControlHandle, form: FormHandle) {
  const confirm = form.getControl("confirm");
  const confirmation = confirm.getValue();
  const password = form.getControl("newPassword").getValue();

  if (!confirmation || confirmation === password) confirm.clearError();
  else confirm.setError(PASSWORDS_DIFFER);
}

// The token is the one from the link of the mail. It rides in a hidden field.
// The route checks the match again, because a post can skip the browser.
export function resetPasswordFields(token: string): FormField[] {
  return [
    { control: hiddenControl({ name: "token", default: token }) },
    {
      label: "New password",
      control: textControl({
        name: "newPassword",
        inputType: "password",
        autoComplete: "new-password",
        required: true,
        onChange: checkPasswordsMatch,
      }),
    },
    {
      label: "Confirm password",
      control: textControl({
        name: "confirm",
        inputType: "password",
        autoComplete: "new-password",
        required: true,
        onChange: checkPasswordsMatch,
      }),
    },
  ];
}
