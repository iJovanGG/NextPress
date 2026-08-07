import * as React from "react";
import * as ReactJsxRuntime from "react/jsx-runtime";
import * as ReactDom from "react-dom";
import * as NextNavigation from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import Image from "next/image";
import Script from "next/script";
import Form from "next/form";
import { hostActions } from "./hostActions";

// Publishes the host's own module instances on globalThis so a plugin bundle
// reads them instead of bundling its own copy. A second React or react-dom has
// its own dispatcher, so its hooks read no state and useFormStatus sees no form.
//
// Keep in step with `bootstrapped` in scripts/compile-plugin.mjs -- that map
// decides which specifiers a plugin build rewrites to these globals.
export function publishHostModules(): void {
  globalThis.__REACT__ = React;
  globalThis.__REACT_JSX_RUNTIME__ = ReactJsxRuntime;
  globalThis.__REACT_DOM__ = ReactDom;
  globalThis.__NEXT_NAVIGATION__ = NextNavigation;
  globalThis.__NEXT_LINK__ = Link;
  globalThis.__NEXT_DYNAMIC__ = dynamic;
  globalThis.__NEXT_IMAGE__ = Image;
  globalThis.__NEXT_SCRIPT__ = Script;
  globalThis.__NEXT_FORM__ = Form;
  globalThis.__NEXTPRESS_HOST_ACTIONS__ = hostActions;
}
