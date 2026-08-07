"use client";

import ThemePartElementBuilder from "./ThemePartElement.builder";

export default function HeaderElementBuilder(props: { [prop: string]: unknown }) {
  return <ThemePartElementBuilder {...props} label="Header" />;
}
