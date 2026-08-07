import type { ComponentType, ReactElement } from "react";
import type { ClientSlotProps } from "./ClientSlot";

// What a compiled stub passes: its child's client file, resolved against the
// stub's own module URL, since a bundle carries no addon name or public URL.
export interface ClientSlotStubProps {
  file: string;
  props?: Record<string, unknown>;
}

// What a plugin imports as `ClientSlot`. Two indirections, both forced:
//
// 1. The component comes from a global. A plugin's server bundle is loaded by a
//    raw import() that Turbopack never compiles, so it cannot import the "use
//    client" module and receive React's client *reference* -- the thing that
//    actually carries the boundary. The host publishes that reference instead.
//
// 2. The element is built with the host's createElement, not one imported here.
//    Node resolves a bare "react" from this bundle WITHOUT the react-server
//    condition, so `import { createElement } from "react"` yields the client
//    build, whose createElement invokes a client reference rather than passing
//    it through -- "Attempted to call the default export ... from the server".
export default function ClientSlot({ file, props }: ClientSlotStubProps): ReactElement | null {
  const impl = globalThis.__NEXTPRESS_CLIENT_SLOT__;
  if (!impl) {
    throw new Error(
      "NextPress: ClientSlot is not bootstrapped -- call bootstrapClientSlot() before rendering a plugin server element"
    );
  }

  const react = globalThis.__REACT_SERVER__;
  if (!react) {
    throw new Error("NextPress: globalThis.__REACT_SERVER__ is not bootstrapped");
  }

  // 3. The bundle URL is resolved by the host, for the same reason as the rest:
  //    it is a registry lookup, and the registries are host state this bundle
  //    must not carry. ClientSlot cannot do it itself -- its browser half has
  //    no registries, and on a soft navigation that is the only half that runs,
  //    so the slot would wait for a script nothing ever requested.
  const bundle = globalThis.__NEXTPRESS_CLIENT_BUNDLE__?.(file);
  if (!bundle) return null;

  return react.createElement(impl as ComponentType<ClientSlotProps>, { ...bundle, props });
}
