// @vitest-environment jsdom

import { textControl } from "NextPress/components/input-controls/factory/textControl";
import { numberControl } from "NextPress/components/input-controls/factory/numberControl";
import { booleanControl } from "NextPress/components/input-controls/factory/booleanControl";
import { hiddenControl } from "NextPress/components/input-controls/factory/hiddenControl";
import { fileuploadControl } from "NextPress/components/input-controls/factory/fileuploadControl";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import ClassicNextpressForm from "NextPress/forms/client/ClassicNextpressForm";
import {
  type PrepareAction,
  type SubmitAction,
  type SubmitResult,
} from "NextPress/forms/client/NextpressForm";
import type { FormField } from "NextPress/forms/shared/formTypes";

const FIELDS: FormField[] = [
  {
    label: "Email",
    sendInSubmit: true,
    control: textControl({ name: "email", required: true, inputType: "email", default: "" }),
  },
  { label: "Count", sendInSubmit: true, control: numberControl({ name: "count", default: 2 }) },
  { label: "Agree", sendInSubmit: false, control: booleanControl({ name: "agree", required: true }) },
  { control: hiddenControl({ name: "campaign", default: "spring" }) },
];

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function emailInput(): HTMLInputElement {
  return screen.getByLabelText(/Email/) as HTMLInputElement;
}

function fillValid() {
  fireEvent.change(emailInput(), { target: { value: "ana@example.com" } });
  fireEvent.click(screen.getByRole("switch"));
}

async function submit(label = "Send") {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: label }));
  });
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => (resolve = settle));
  return { promise, resolve };
}

// Checks

test("a field shows its error when it changes, and the error clears when the value is fixed", () => {
  render(<ClassicNextpressForm target="/api/x" fields={FIELDS} submitLabel="Send" />);

  fireEvent.change(emailInput(), { target: { value: "nope" } });
  expect(screen.getByText("Must be an email address.")).toBeTruthy();

  fireEvent.change(emailInput(), { target: { value: "ana@example.com" } });
  expect(screen.queryByText("Must be an email address.")).toBeNull();
});

test("a submit checks every field and sends nothing while a field has an error", async () => {
  render(<ClassicNextpressForm target="/api/x" fields={FIELDS} submitLabel="Send" />);

  await submit();

  expect(screen.getAllByText("This field is required.")).toHaveLength(2);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("a submit sends the time zone of the browser in the payload", async () => {
  const zone = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ timeZone: "Europe/Berlin" } as Intl.ResolvedDateTimeFormatOptions);
  const action = vi.fn<SubmitAction>(async () => ({ ok: true }));
  render(<ClassicNextpressForm action={action} formId={3} fields={FIELDS} submitLabel="Send" />);

  fillValid();
  await submit();
  zone.mockRestore();

  expect(action.mock.calls[0][0].timeZone).toBe("Europe/Berlin");
});

// Target

test("a target gets the form id, the typed values sent in submit and the honeypot as JSON", async () => {
  fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
  render(<ClassicNextpressForm target="/api/x" formId={7} fields={FIELDS} submitLabel="Send" />);

  fillValid();
  await submit();

  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe("/api/x");
  expect(init?.method).toBe("POST");
  expect(JSON.parse(String(init?.body))).toEqual({
    formId: 7,
    values: { email: "ana@example.com", count: 2, campaign: "spring" },
    honeypot: "",
    timeZone: expect.any(String),
  });
});

test("the inputs and the button are disabled during a send", async () => {
  const answer = deferred<Response>();
  fetchMock.mockReturnValue(answer.promise);
  render(<ClassicNextpressForm target="/api/x" fields={FIELDS} submitLabel="Send" />);

  fillValid();
  await submit();

  // The fieldset disables them, which the disabled property does not show.
  expect(emailInput().matches(":disabled")).toBe(true);
  expect(screen.getByRole("button", { name: "Send" }).matches(":disabled")).toBe(true);

  await act(async () => answer.resolve(new Response(null, { status: 200 })));
});

test("a 200 answer shows the default success text over the form, and the form is inert", async () => {
  fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
  render(<ClassicNextpressForm target="/api/x" fields={FIELDS} submitLabel="Send" />);

  fillValid();
  await submit();

  expect(screen.getByRole("status").textContent).toBe("Thank you. The form was sent.");
  expect(emailInput().closest("form")?.hasAttribute("inert")).toBe(true);
});

test("the success text is rich text", async () => {
  fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
  const successText = ["Thanks! ", { tag: "a" as const, attrs: { href: "/home" }, children: ["Home"] }];
  render(<ClassicNextpressForm target="/api/x" fields={FIELDS} submitLabel="Send" successText={successText} />);

  fillValid();
  await submit();

  expect(screen.getByRole("link", { name: "Home" }).getAttribute("href")).toBe("/home");
});

test("an error answer shows the general error at the top and field errors under the fields, and keeps the values", async () => {
  fetchMock.mockResolvedValue(jsonResponse(422, { error: "Try later.", fieldErrors: { email: "Taken." } }));
  render(<ClassicNextpressForm target="/api/x" fields={FIELDS} submitLabel="Send" />);

  fillValid();
  await submit();

  expect(screen.getByRole("alert").textContent).toBe("Try later.");
  expect(screen.getByText("Taken.")).toBeTruthy();
  expect(emailInput().value).toBe("ana@example.com");
  expect(emailInput().matches(":disabled")).toBe(false);
});

test("an answer that cannot be read and a network failure show the fixed failure text", async () => {
  fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 500 }));
  fetchMock.mockRejectedValueOnce(new TypeError("offline"));
  render(<ClassicNextpressForm target="/api/x" fields={FIELDS} submitLabel="Send" />);

  fillValid();
  await submit();
  expect(screen.getByRole("alert").textContent).toBe("The form could not be sent.");

  await submit();
  expect(screen.getByRole("alert").textContent).toBe("The form could not be sent.");
});

test("send again shows the form with the default values", async () => {
  fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
  render(<ClassicNextpressForm target="/api/x" fields={FIELDS} submitLabel="Send" sendAgain sendAgainLabel="Once more" />);

  fillValid();
  await submit();
  fireEvent.click(screen.getByRole("button", { name: "Once more" }));

  expect(emailInput().value).toBe("");
  expect((screen.getByLabelText(/Count/) as HTMLInputElement).value).toBe("2");
});

test("no send again button shows when the option is off", async () => {
  fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
  render(<ClassicNextpressForm target="/api/x" fields={FIELDS} submitLabel="Send" />);

  fillValid();
  await submit();

  expect(screen.queryByRole("button")).toBeNull();
});

// Action

test("an action gets the payload, and ok shows the success text", async () => {
  const action = vi.fn<SubmitAction>(async () => ({ ok: true }));
  render(<ClassicNextpressForm action={action} formId={3} fields={FIELDS} submitLabel="Send" />);

  fillValid();
  await submit();

  expect(action).toHaveBeenCalledWith({
    formId: 3,
    values: { email: "ana@example.com", count: 2, campaign: "spring" },
    honeypot: "",
    timeZone: expect.any(String),
  });
  expect(screen.getByText("Thank you. The form was sent.")).toBeTruthy();
});

test("an action failure shows its errors, and a failure without a message or a throw shows the fixed text", async () => {
  const results: (SubmitResult | Error)[] = [
    { ok: false, error: "Closed.", fieldErrors: { email: "Bad." } },
    { ok: false },
    new Error("boom"),
  ];
  const action = vi.fn<SubmitAction>(async () => {
    const result = results.shift();
    if (result instanceof Error) throw result;
    return result as SubmitResult;
  });
  render(<ClassicNextpressForm action={action} fields={FIELDS} submitLabel="Send" />);

  fillValid();
  await submit();
  expect(screen.getByRole("alert").textContent).toBe("Closed.");
  expect(screen.getByText("Bad.")).toBeTruthy();

  fireEvent.change(emailInput(), { target: { value: "ana2@example.com" } });
  await submit();
  expect(screen.getByRole("alert").textContent).toBe("The form could not be sent.");

  await submit();
  expect(screen.getByRole("alert").textContent).toBe("The form could not be sent.");
});

test("an inert form sends nothing", async () => {
  const action = vi.fn<SubmitAction>(async () => ({ ok: true }));
  render(<ClassicNextpressForm action={action} fields={FIELDS} submitLabel="Send" inert />);

  await submit();

  expect(action).not.toHaveBeenCalled();
});

// Files

const FILE_FIELD: FormField = {
  label: "CV",
  control: fileuploadControl({ name: "cv",
    required: true,
    fileTypes: ["application/pdf"],
    maxFileSize: 1024 * 1024,
    uploadLocation: "forms/3",
    uploadValidTime: 1800,
    multiple: true,
    maxFiles: 2 }),
};

const NAME_FIELD: FormField = { label: "Name", control: textControl({ name: "name", required: true }) };

const TICKET_HEADERS = { "Content-Type": "application/pdf", "If-None-Match": "*" };

function ticket(uploadId: string) {
  return { uploadId, uploadUrl: `https://r2.test/${uploadId}`, headers: TICKET_HEADERS };
}

function pdf(name: string, bytes = 10): File {
  return new File(["x".repeat(bytes)], name, { type: "application/pdf" });
}

function fileInput(): HTMLInputElement {
  return screen.getByLabelText(/CV/) as HTMLInputElement;
}

function pick(...files: File[]) {
  fireEvent.change(fileInput(), { target: { files } });
}

function renderFileForm(prepare?: PrepareAction, action = vi.fn<SubmitAction>(async () => ({ ok: true }))) {
  render(<ClassicNextpressForm action={action} prepare={prepare} formId={3} fields={[NAME_FIELD, FILE_FIELD]} submitLabel="Send" />);
  fireEvent.change(screen.getByLabelText(/Name/), { target: { value: "Ana" } });
  return action;
}

test("a file field without a prepare destination is disabled", () => {
  renderFileForm();

  expect(fileInput().disabled).toBe(true);
});

test("a pick adds files to the list of a multiple field, and remove takes one out", () => {
  renderFileForm(vi.fn<PrepareAction>());

  pick(pdf("a.pdf"));
  pick(pdf("b.pdf"));
  expect(screen.getByText("a.pdf")).toBeTruthy();
  expect(screen.getByText("b.pdf")).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Remove a.pdf" }));
  expect(screen.queryByText("a.pdf")).toBeNull();
  expect(screen.getByText("b.pdf")).toBeTruthy();
});

test("a pick replaces the file of a single field", () => {
  const single = { ...FILE_FIELD, control: { ...FILE_FIELD.control, multiple: false, maxFiles: undefined } } as FormField;
  render(<ClassicNextpressForm action={vi.fn<SubmitAction>()} prepare={vi.fn<PrepareAction>()} fields={[single]} submitLabel="Send" />);

  pick(pdf("a.pdf"));
  pick(pdf("b.pdf"));

  expect(screen.queryByText("a.pdf")).toBeNull();
  expect(screen.getByText("b.pdf")).toBeTruthy();
});

test("a wrong file shows its error at once and stays in the list", () => {
  renderFileForm(vi.fn<PrepareAction>());

  pick(new File(["x"], "photo.jpg", { type: "image/jpeg" }));

  expect(screen.getByText("photo.jpg")).toBeTruthy();
  expect(screen.getByText("The file photo.jpg has a type that this field does not accept.")).toBeTruthy();
});

test("a send with files posts prepare with file descriptions, and its field errors show with no upload", async () => {
  const prepare = vi.fn<PrepareAction>(async () => ({ ok: false, fieldErrors: { cv: "Too late." } }));
  const action = renderFileForm(prepare);

  pick(pdf("a.pdf", 10));
  await submit();

  expect(prepare).toHaveBeenCalledWith({
    formId: 3,
    values: { name: "Ana", cv: [{ name: "a.pdf", type: "application/pdf", size: 10 }] },
    honeypot: "",
    timeZone: expect.any(String),
  });
  expect(screen.getByText("Too late.")).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(action).not.toHaveBeenCalled();
});

class FakeXhr {
  static all: FakeXhr[] = [];
  url = "";
  headers: Record<string, string> = {};
  body: unknown;
  status = 0;
  upload: { onprogress: ((event: ProgressEvent) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor() {
    FakeXhr.all.push(this);
  }
  open(_method: string, url: string) {
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: unknown) {
    this.body = body;
  }
  async progress(loaded: number, total: number) {
    await act(async () => this.upload.onprogress?.({ lengthComputable: true, loaded, total } as ProgressEvent));
  }
  async finish(status: number) {
    this.status = status;
    await act(async () => this.onload?.());
  }
}

class FakeEventSource {
  static CLOSED = 2;
  static all: FakeEventSource[] = [];
  listeners = new Map<string, (event: MessageEvent) => void>();
  closed = false;
  readyState = 1;
  onerror: (() => void) | null = null;

  constructor(readonly url: string) {
    FakeEventSource.all.push(this);
  }
  addEventListener(type: string, listener: (event: MessageEvent) => void) {
    this.listeners.set(type, listener);
  }
  async emit(type: string, data: unknown) {
    await act(async () => this.listeners.get(type)?.({ data: JSON.stringify(data) } as MessageEvent));
  }
  close() {
    this.closed = true;
  }
  async refuse() {
    this.readyState = FakeEventSource.CLOSED;
    await act(async () => this.onerror?.());
  }
}

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";

function stubUploads() {
  FakeXhr.all = [];
  FakeEventSource.all = [];
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  vi.stubGlobal("EventSource", FakeEventSource);
}

function preparedWith(...uploadIds: string[]) {
  return vi.fn<PrepareAction>(async () => ({ ok: true, tickets: { cv: uploadIds.map(ticket) } }));
}

async function uploadAll() {
  for (const request of FakeXhr.all) await request.finish(200);
}

function nameDisabled(): boolean {
  return (screen.getByLabelText(/Name/) as HTMLInputElement).disabled;
}

test("after prepare, each file goes to its own ticket URL with the ticket headers and shows its percent", async () => {
  stubUploads();
  const action = renderFileForm(preparedWith(U1, U2));
  const [first, second] = [pdf("a.pdf"), pdf("b.pdf")];

  pick(first, second);
  await submit();
  await FakeXhr.all[0].progress(5, 10);

  expect(FakeXhr.all.map((request) => [request.url, request.body])).toEqual([
    [`https://r2.test/${U1}`, first],
    [`https://r2.test/${U2}`, second],
  ]);
  expect(FakeXhr.all[0].headers).toEqual(TICKET_HEADERS);
  expect(screen.getByText("a.pdf: 50%")).toBeTruthy();
  expect(nameDisabled()).toBe(true);
  expect(action).not.toHaveBeenCalled();
});

test("after the uploads, one stream waits for the verdicts, and the form submits the upload ids", async () => {
  stubUploads();
  const action = renderFileForm(preparedWith(U1, U2));

  pick(pdf("a.pdf"), pdf("b.pdf"));
  await submit();
  await uploadAll();

  const [stream] = FakeEventSource.all;
  expect(stream.url).toBe(`/api/upload-events?ids=${U1},${U2}`);
  expect(screen.getByText("b.pdf: Checking…")).toBeTruthy();

  await stream.emit("ready", { uploadId: U1 });
  expect(screen.getByText("a.pdf: Done")).toBeTruthy();
  expect(action).not.toHaveBeenCalled();

  await stream.emit("ready", { uploadId: U2 });
  expect(action).toHaveBeenCalledWith({ formId: 3, values: { name: "Ana", cv: [U1, U2] }, honeypot: "", timeZone: expect.any(String) });
  expect(stream.closed).toBe(true);
  expect(screen.getByRole("status").textContent).toContain("Thank you");
});

test("a refused file clears its field, shows the reason, and the next send prepares again", async () => {
  stubUploads();
  const prepare = preparedWith(U1);
  const action = renderFileForm(prepare);

  pick(pdf("a.pdf"));
  await submit();
  await uploadAll();
  await FakeEventSource.all[0].emit("failed", { uploadId: U1, reason: "Not a PDF." });

  expect(screen.getByText("Not a PDF.")).toBeTruthy();
  expect(screen.getByText("a.pdf: Not a PDF.")).toBeTruthy();
  expect(screen.queryByText("a.pdf")).toBeNull();
  expect(nameDisabled()).toBe(false);
  expect(action).not.toHaveBeenCalled();

  pick(pdf("b.pdf"));
  await submit();
  expect(prepare).toHaveBeenCalledTimes(2);
  expect(screen.queryByText("a.pdf: Not a PDF.")).toBeNull();
});

test("send again clears the status lines", async () => {
  stubUploads();
  const action = vi.fn<SubmitAction>(async () => ({ ok: true }));
  render(<ClassicNextpressForm action={action} prepare={preparedWith(U1)} formId={3} fields={[NAME_FIELD, FILE_FIELD]} submitLabel="Send" sendAgain />);
  fireEvent.change(screen.getByLabelText(/Name/), { target: { value: "Ana" } });
  pick(pdf("a.pdf"));
  await submit();
  await uploadAll();
  await FakeEventSource.all[0].emit("ready", { uploadId: U1 });

  fireEvent.click(screen.getByRole("button", { name: "Send again" }));

  expect(screen.queryByText("a.pdf: Done")).toBeNull();
});

test("a failed upload shows its error, clears the field, and opens no stream", async () => {
  stubUploads();
  renderFileForm(preparedWith(U1, U2));

  pick(pdf("a.pdf"), pdf("b.pdf"));
  await submit();
  await FakeXhr.all[0].finish(200);
  await FakeXhr.all[1].finish(403);

  expect(screen.getByText("The file b.pdf could not be uploaded.")).toBeTruthy();
  expect(screen.queryByText("a.pdf")).toBeNull();
  expect(FakeEventSource.all).toEqual([]);
});

test("a file with no verdict in time fails", async () => {
  stubUploads();
  vi.useFakeTimers();
  try {
    renderFileForm(preparedWith(U1));
    pick(pdf("a.pdf"));
    await submit();
    await uploadAll();

    await act(async () => vi.advanceTimersByTime(120_000));

    expect(screen.getByText("The file a.pdf could not be checked. Try again.")).toBeTruthy();
    expect(FakeEventSource.all[0].closed).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

test("a refused stream at once fails the files that have no verdict", async () => {
  stubUploads();
  renderFileForm(preparedWith(U1, U2));
  pick(pdf("a.pdf"), pdf("b.pdf"));
  await submit();
  await uploadAll();

  const [stream] = FakeEventSource.all;
  await stream.emit("ready", { uploadId: U1 });
  await stream.refuse();

  expect(screen.getByText("The file b.pdf could not be checked. Try again.")).toBeTruthy();
  expect(stream.closed).toBe(true);
});

test("the status lines stay while the second submit runs", async () => {
  stubUploads();
  const answer = deferred<SubmitResult>();
  renderFileForm(preparedWith(U1), vi.fn<SubmitAction>(() => answer.promise));
  pick(pdf("a.pdf"));
  await submit();
  await uploadAll();

  await FakeEventSource.all[0].emit("ready", { uploadId: U1 });

  expect(screen.getByText("a.pdf: Done")).toBeTruthy();
  await act(async () => answer.resolve({ ok: true }));
});

test("a submit error on another field keeps the uploads, so the resend skips prepare", async () => {
  stubUploads();
  const prepare = preparedWith(U1);
  const action = vi.fn<SubmitAction>();
  action.mockResolvedValueOnce({ ok: false, fieldErrors: { name: "Taken." } });
  action.mockResolvedValueOnce({ ok: true });
  renderFileForm(prepare, action);

  pick(pdf("a.pdf"));
  await submit();
  await uploadAll();
  await FakeEventSource.all[0].emit("ready", { uploadId: U1 });
  expect(screen.getByText("Taken.")).toBeTruthy();

  await submit();

  expect(prepare).toHaveBeenCalledTimes(1);
  expect(action).toHaveBeenLastCalledWith({ formId: 3, values: { name: "Ana", cv: [U1] }, honeypot: "", timeZone: expect.any(String) });
});

test("a submit error on a file field clears it and drops the uploads", async () => {
  stubUploads();
  const prepare = preparedWith(U1);
  const action = vi.fn<SubmitAction>(async () => ({ ok: false, fieldErrors: { cv: "The time to send a file is over." } }));
  renderFileForm(prepare, action);

  pick(pdf("a.pdf"));
  await submit();
  await uploadAll();
  await FakeEventSource.all[0].emit("ready", { uploadId: U1 });

  expect(screen.getByText("The time to send a file is over.")).toBeTruthy();
  expect(screen.queryByText("a.pdf")).toBeNull();

  pick(pdf("b.pdf"));
  await submit();
  expect(prepare).toHaveBeenCalledTimes(2);
});

test("an unmount closes the stream", async () => {
  stubUploads();
  renderFileForm(preparedWith(U1));

  pick(pdf("a.pdf"));
  await submit();
  await uploadAll();
  cleanup();

  expect(FakeEventSource.all[0].closed).toBe(true);
});

test("a form with only an empty optional file field submits as before", async () => {
  const optional = { ...FILE_FIELD, control: { ...FILE_FIELD.control, required: false } } as FormField;
  const prepare = vi.fn<PrepareAction>();
  const action = vi.fn<SubmitAction>(async () => ({ ok: true }));
  render(<ClassicNextpressForm action={action} prepare={prepare} fields={[NAME_FIELD, optional]} submitLabel="Send" />);
  fireEvent.change(screen.getByLabelText(/Name/), { target: { value: "Ana" } });

  await submit();

  expect(prepare).not.toHaveBeenCalled();
  expect(action).toHaveBeenCalledWith({ formId: undefined, values: { name: "Ana", cv: [] }, honeypot: "", timeZone: expect.any(String) });
});

// HTML id

function withId(id: string | undefined): FormField[] {
  return [{ label: "Nick", control: textControl({ name: "nick", id }) }];
}

test("a set control id is the id of the input and the target of its label", () => {
  render(<ClassicNextpressForm target="/api/x" fields={withId("nick-input")} submitLabel="Send" />);

  const input = screen.getByLabelText(/Nick/) as HTMLInputElement;

  expect(input.id).toBe("nick-input");
});

test("a control without an id gets a generated id that its label targets", () => {
  render(<ClassicNextpressForm target="/api/x" fields={withId(undefined)} submitLabel="Send" />);

  const input = screen.getByLabelText(/Nick/) as HTMLInputElement;

  expect(input.id).not.toBe("");
  expect(input.id).not.toBe("nick-input");
});

test("the asterisk shows next to the label of a control that is required", () => {
  render(<ClassicNextpressForm target="/api/x" fields={FIELDS} submitLabel="Send" />);

  expect(screen.getByText(/Email/).textContent).toContain("*");
  expect(screen.getByText(/Count/).textContent).not.toContain("*");
});

// Initial values

test("a field shows its initial value, and a field with no entry shows its default", () => {
  render(<ClassicNextpressForm target="/api/x" fields={FIELDS} submitLabel="Send" initialValues={{ email: "ana@example.com" }} />);

  expect(emailInput().value).toBe("ana@example.com");
  expect((screen.getByLabelText(/Count/) as HTMLInputElement).value).toBe("2");
});

test("a new initial values object on a later render does not reset what the user typed", () => {
  const { rerender } = render(<ClassicNextpressForm target="/api/x" fields={FIELDS} submitLabel="Send" initialValues={{ email: "a@example.com" }} />);

  fireEvent.change(emailInput(), { target: { value: "typed@example.com" } });
  rerender(<ClassicNextpressForm target="/api/x" fields={FIELDS} submitLabel="Send" initialValues={{ email: "b@example.com" }} />);

  expect(emailInput().value).toBe("typed@example.com");
});

test("a new key starts the form again with the new initial values", () => {
  const { rerender } = render(<ClassicNextpressForm key="one" target="/api/x" fields={FIELDS} submitLabel="Send" initialValues={{ email: "a@example.com" }} />);

  rerender(<ClassicNextpressForm key="two" target="/api/x" fields={FIELDS} submitLabel="Send" initialValues={{ email: "b@example.com" }} />);

  expect(emailInput().value).toBe("b@example.com");
});

test("send again shows the form with the initial values", async () => {
  fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
  render(<ClassicNextpressForm target="/api/x" fields={FIELDS} submitLabel="Send" sendAgain initialValues={{ email: "ana@example.com", count: 7 }} />);

  fireEvent.change(emailInput(), { target: { value: "other@example.com" } });
  fireEvent.click(screen.getByRole("switch"));
  await submit();
  fireEvent.click(screen.getByRole("button", { name: "Send again" }));

  expect(emailInput().value).toBe("ana@example.com");
  expect((screen.getByLabelText(/Count/) as HTMLInputElement).value).toBe("7");
});

test("the initial values go in the payload when the user changes nothing", async () => {
  fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
  render(<ClassicNextpressForm target="/api/x" fields={FIELDS} submitLabel="Send" initialValues={{ email: "ana@example.com" }} />);

  fireEvent.click(screen.getByRole("switch"));
  await submit();

  const body = JSON.parse(fetchMock.mock.calls[0][1]?.body as string);
  expect(body.values.email).toBe("ana@example.com");
});
