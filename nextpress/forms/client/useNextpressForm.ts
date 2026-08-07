"use client";

import { useFormInternals, type NextpressFormState } from "./NextpressFormContext";

type NextpressFormApi = Pick<NextpressFormState, "status" | "busy" | "hasError" | "submit" | "reset">;

// For a child of NextpressForm: reads the state of the form, and sends or resets it.
export default function useNextpressForm(): NextpressFormApi {
  const { status, busy, hasError, submit, reset } = useFormInternals();
  return { status, busy, hasError, submit, reset };
}
