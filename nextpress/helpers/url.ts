// A protocol-relative URL gets https:.
export const withHttps = (url: string): string => (url.startsWith("//") ? `https:${url}` : url);

export const withoutQuery = (url: string): string => url.replace(/[?#].*$/, "");
