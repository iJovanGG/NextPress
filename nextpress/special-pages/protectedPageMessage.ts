export function protectedPageMessage(label: string): string {
  return `This page is the ${label} page. Assign another page first.`;
}

export function specialPageTrashWarning(label: string): string {
  return `This page is the ${label} page. The trash clears its special type, and the type shows its default content. A restore does not give the type back.`;
}

export function specialPageUnpublishWarning(label: string): string {
  return `This page is the ${label} page. The unpublish clears its special type, and the type shows its default content. A new publish does not give the type back.`;
}
