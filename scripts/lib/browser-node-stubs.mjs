// postcss, which sanitize-html uses to read a style attribute, imports Node modules for source maps and error output.
// A browser build never reaches those paths, so each import becomes an empty module.
const BUILTIN = /^(node:.*|fs|path|url|os|crypto|child_process|events|fs\/promises|stream|util)$/;
const OWNER = /node_modules[\/](postcss|sanitize-html)[\/]/;

export function browserNodeStubs() {
  return {
    name: "browser-node-stubs",
    setup(pluginBuild) {
      pluginBuild.onResolve({ filter: BUILTIN }, (args) => {
        if (!OWNER.test(args.importer)) return undefined;
        return { path: args.path, namespace: "browser-node-stub" };
      });

      pluginBuild.onLoad({ filter: /.*/, namespace: "browser-node-stub" }, () => ({
        contents: "export default {};",
        loader: "js",
      }));
    },
  };
}
