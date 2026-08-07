import { expect, test } from "vitest";
import { mailTokens, renderMail, undeclaredTokens } from "NextPress/mail/renderMail";

const TEMPLATE = {
  mailFields: ["email", "link"],
  subject: "Hi {{email}}",
  content: {
    html: '<p>{{email}}</p><a href="{{link}}">go</a>',
    text: "Hi {{email}}, open {{link}}",
  },
};

test("fills every field in subject, html and text", () => {
  const mail = renderMail(TEMPLATE, { email: "a@b.c", link: "https://x.test/r" });

  expect(mail).toEqual({
    subject: "Hi a@b.c",
    html: '<p>a@b.c</p><a href="https://x.test/r">go</a>',
    text: "Hi a@b.c, open https://x.test/r",
  });
});

test("a value is escaped in html, so it cannot add markup", () => {
  const mail = renderMail(TEMPLATE, {
    email: '<b>"x"</b>',
    link: "https://x.test/?a=1&b=2",
  });

  expect(mail.html).toBe(
    '<p>&lt;b&gt;&quot;x&quot;&lt;/b&gt;</p><a href="https://x.test/?a=1&amp;b=2">go</a>'
  );
});

test("subject and text get the value as it is", () => {
  const mail = renderMail(TEMPLATE, { email: "<b>", link: "a&b" });

  expect(mail.subject).toBe("Hi <b>");
  expect(mail.text).toBe("Hi <b>, open a&b");
});

test("a declared field with no param throws", () => {
  expect(() => renderMail(TEMPLATE, { email: "a@b.c" })).toThrow(
    "Mail params missing: link"
  );
});

test("a param no field declares throws, so a typo fails loudly", () => {
  expect(() =>
    renderMail(TEMPLATE, { email: "a@b.c", link: "x", lnk: "y" })
  ).toThrow("Mail params not declared: lnk");
});

test("a value holding a token is not filled again", () => {
  const mail = renderMail(TEMPLATE, { email: "{{link}}", link: "x" });

  expect(mail.subject).toBe("Hi {{link}}");
});

test("a token the template does not declare renders as empty", () => {
  const mail = renderMail(
    {
      mailFields: ["email"],
      subject: "Hi {{email}}{{gone}}",
      content: { html: "<p>{{gone}}x</p>", text: "{{gone}}y" },
    },
    { email: "a@b.c" }
  );

  expect(mail).toEqual({ subject: "Hi a@b.c", html: "<p>x</p>", text: "y" });
});

test("tokens are listed once each, across texts", () => {
  expect(mailTokens("{{a}} {{b}}", "{{a}} {{ c }} {c}")).toEqual(["a", "b"]);
});

test("undeclared tokens are the ones not in mailFields", () => {
  expect(undeclaredTokens(["a"], "{{a}} {{b}}", "{{c}}")).toEqual(["b", "c"]);
});
