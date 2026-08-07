import { parseExpressionAt, type Expression, type Node } from "acorn";
import type { FilterContext } from "./filterContext";

export type FilterMode = "include" | "omit";

export interface NodeFilter {
  mode: FilterMode;
  expression: string;
}

export type Validation = { names: string[] } | { error: string };

const BLOCKED_NAMES = new Set(["constructor", "__proto__", "prototype"]);
const CALLABLE_METHODS = new Set(["includes", "indexOf"]);
const COMPARISONS = new Set(["==", "!=", "===", "!==", "<", "<=", ">", ">="]);
const LOGICAL = new Set(["&&", "||", "??"]);
const CACHE_LIMIT = 1000;

class Rejected extends Error {}

function reject(message: string): never {
  throw new Rejected(message);
}

function checkName(name: string): void {
  if (BLOCKED_NAMES.has(name)) reject(`"${name}" is not allowed`);
}

function walk(node: Node, names: Set<string>): void {
  const expr = node as Expression;

  switch (expr.type) {
    case "Literal":
      if ("regex" in expr || "bigint" in expr) reject("Regular expressions and BigInt are not allowed");
      return;
    case "TemplateLiteral":
      if (expr.expressions.length) reject("Template strings cannot hold ${}");
      return;
    case "ArrayExpression":
      for (const element of expr.elements) {
        if (!element || element.type === "SpreadElement") reject("Spread is not allowed");
        walk(element, names);
      }
      return;
    case "Identifier":
      names.add(expr.name);
      return;
    case "ChainExpression":
      walk(expr.expression, names);
      return;
    case "MemberExpression":
      walkMember(expr, names);
      return;
    case "CallExpression": {
      const callee = expr.callee;
      const method =
        callee.type === "MemberExpression" && !callee.computed && callee.property.type === "Identifier"
          ? callee.property.name
          : undefined;
      if (!method || !CALLABLE_METHODS.has(method)) reject("Only includes() and indexOf() can be called");
      walk(callee, names);
      for (const argument of expr.arguments) walk(argument, names);
      return;
    }
    case "UnaryExpression":
      if (expr.operator !== "!") reject(`"${expr.operator}" is not allowed`);
      walk(expr.argument, names);
      return;
    case "BinaryExpression":
      if (!COMPARISONS.has(expr.operator)) reject(`"${expr.operator}" is not allowed`);
      walk(expr.left, names);
      walk(expr.right, names);
      return;
    case "LogicalExpression":
      if (!LOGICAL.has(expr.operator)) reject(`"${expr.operator}" is not allowed`);
      walk(expr.left, names);
      walk(expr.right, names);
      return;
    case "ConditionalExpression":
      walk(expr.test, names);
      walk(expr.consequent, names);
      walk(expr.alternate, names);
      return;
    default:
      reject(`${expr.type} is not allowed`);
  }
}

function walkMember(expr: Extract<Expression, { type: "MemberExpression" }>, names: Set<string>): void {
  walk(expr.object, names);

  if (!expr.computed) {
    if (expr.property.type !== "Identifier") reject("Private names are not allowed");
    checkName(expr.property.name);
    return;
  }

  const key = expr.property;
  if (key.type !== "Literal" || (typeof key.value !== "string" && typeof key.value !== "number")) {
    reject("Brackets take a string or number literal");
  }
  if (typeof key.value === "string") checkName(key.value);
}

export function validateExpression(expression: string): Validation {
  const names = new Set<string>();

  try {
    const comments: { start: number; end: number }[] = [];
    const root = parseExpressionAt(expression, 0, {
      ecmaVersion: 2022,
      onComment: (_block, _text, start, end) => comments.push({ start, end }),
    });
    let tail = expression.slice(root.end);
    for (const { start, end } of comments.toReversed()) {
      if (start >= root.end) tail = tail.slice(0, start - root.end) + tail.slice(end - root.end);
    }
    if (tail.trim()) reject("Only one expression is allowed");
    walk(root, names);
  } catch (error) {
    if (error instanceof Rejected) return { error: error.message };
    if (error instanceof RangeError) return { error: "The expression is nested too deeply" };
    return { error: error instanceof Error ? error.message.replace(/ \(\d+:\d+\)$/, "") : String(error) };
  }

  return { names: [...names] };
}

interface Compiled {
  names: string[];
  run: (...values: unknown[]) => unknown;
}

// Pinned on globalThis because each module graph gets its own copy of this module.
declare global {
  var __NEXTPRESS_FILTER_CACHE__: Map<string, Compiled> | undefined;
}

const cache = (globalThis.__NEXTPRESS_FILTER_CACHE__ ??= new Map<string, Compiled>());

function compiled(expression: string): Compiled {
  const hit = cache.get(expression);
  if (hit) {
    cache.delete(expression);
    cache.set(expression, hit);
    return hit;
  }

  const validation = validateExpression(expression);
  if ("error" in validation) throw new Error(validation.error);

  const run = new Function(...validation.names, `return (${expression}\n);`) as Compiled["run"];
  const entry = { names: validation.names, run };

  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  cache.set(expression, entry);
  return entry;
}

// Throws when the expression is invalid or its evaluation throws.
export function evaluateFilter(filter: NodeFilter, context: FilterContext | object): "render" | "omit" {
  const { names, run } = compiled(filter.expression);
  const scope = context as Record<string, unknown>;
  const result = Boolean(run(...names.map((name) => (Object.hasOwn(scope, name) ? scope[name] : undefined))));

  return result === (filter.mode === "include") ? "render" : "omit";
}
