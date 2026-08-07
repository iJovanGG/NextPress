"use client";

import ThemePartElementBuilder from "./ThemePartElement.builder";

export default function FooterElementBuilder(props: { [prop: string]: unknown }) {
  return <ThemePartElementBuilder {...props} label="Footer" />;
}
