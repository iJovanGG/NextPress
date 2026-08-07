import { expect, test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import LoginFormElement from "NextPress/page-builder/elements/components/LoginFormElement";

test("the sign-in view shows the card, both fields and the button", () => {
  const markup = renderToStaticMarkup(<LoginFormElement settings={{ title: "Welcome" }} />);

  expect(markup).toContain('class="np-login ');
  expect(markup).toContain("Welcome");
  expect(markup).toContain('type="email"');
  expect(markup).toContain('type="password"');
  expect(markup).toContain('type="submit"');
});

test("the setting texts replace the defaults", () => {
  const markup = renderToStaticMarkup(
    <LoginFormElement settings={{ title: "Welcome back", submitLabel: "Go" }} />
  );

  expect(markup).toContain("Welcome back");
  expect(markup).toContain(">Go<");
});

test("the field labels are fixed", () => {
  const markup = renderToStaticMarkup(<LoginFormElement />);

  expect(markup).toContain(">Email<");
  expect(markup).toContain(">Password<");
  expect(markup).toContain("Forgot password?");
});

test("the description shows under the heading", () => {
  const markup = renderToStaticMarkup(
    <LoginFormElement settings={{ title: "Welcome", description: "Use your work email." }} />
  );

  expect(markup.indexOf("Welcome")).toBeLessThan(markup.indexOf("Use your work email."));
  expect(markup.indexOf("Use your work email.")).toBeLessThan(markup.indexOf('type="email"'));
});

test("no description setting shows no description", () => {
  const markup = renderToStaticMarkup(<LoginFormElement />);

  expect(markup).not.toContain("<p");
});

test("the card has no background, border or shadow, so the page decides", () => {
  const markup = renderToStaticMarkup(<LoginFormElement />);
  const card = markup.match(/class="np-login ([^"]*)"/)![1];

  expect(card).not.toMatch(/(^| )(bg-|border|shadow)/);
});

test("the error box is hidden until a request fails", () => {
  const markup = renderToStaticMarkup(<LoginFormElement />);

  expect(markup).not.toContain("np-form__error");
});

test("each required field label ends with a mark", () => {
  const markup = renderToStaticMarkup(<LoginFormElement />);
  const marked = markup.match(/np-form__required/g) ?? [];

  expect(marked).toHaveLength(2);
});

test("the form has the honeypot input", () => {
  const markup = renderToStaticMarkup(<LoginFormElement />);

  expect(markup).toContain("np-form__honeypot");
});
