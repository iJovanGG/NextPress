import { VIEWPORT_IDS } from "NextPress/page-builder/viewports";
import { imageConfig } from "./config";

export const ROOT = "root";

const alias = { type: "string", description: "The alias of a node in the outline, for example n3." };
// A plain string type: the local model template cannot read a union type.
const parent = {
  type: "string",
  description: `The alias of the parent node, or "${ROOT}" for the page root. Required, unless you set "after" or "before": leave it out then.`,
};
const position = {
  type: "string",
  enum: ["start", "end"],
  description: "Where among the children of the parent. Leave out to go to the end.",
};
const after = {
  type: "string",
  description: "The alias of a sibling. The node goes right after it, into the parent of that sibling. Overrides position.",
};
const before = {
  type: "string",
  description: "The alias of a sibling. The node goes right before it, into the parent of that sibling. Overrides position. Do not use it with after.",
};

const settings = {
  type: "object",
  description:
    'Settings of the new node, on desktop, in the format of set_settings values, for example { "backgroundColor": "#0055ff", "customCss": "this { gap: 8px; }" }. Call describe_element for the type first: the keys differ by type. A bad key does not stop the add.',
};

function tool(name: string, description: string, properties: Record<string, unknown>, required: string[]) {
  return {
    type: "function",
    function: { name, description, parameters: { type: "object", properties, required } },
  };
}

export const ADD_ELEMENT = "add_element";
export const ADD_COLUMNS = "add_columns";
export const MOVE_ELEMENT = "move_element";
export const REMOVE_ELEMENT = "remove_element";
export const DUPLICATE_ELEMENT = "duplicate_element";
export const DESCRIBE_ELEMENT = "describe_element";
export const DESCRIBE_ADVANCED = "describe_advanced";
export const SELECT_ELEMENT = "select_element";
export const INSPECT_ELEMENT_HTML = "inspect_element_html";
export const MEASURE_NODE = "measure_node";
export const APPLIED_CSS = "applied_css";
export const FIND_NODES_BY_KEYWORD = "find_nodes_by_keyword";
export const GET_SETTINGS = "get_settings";
export const SET_SETTINGS = "set_settings";
export const PICK_MEDIA = "pick_media";
export const GENERATE_IMAGE = "generate_image";
export const CAPTURE_CANVAS = "capture_canvas";
export const ASK_AUTHOR = "ask_author";
export const CONFIRM_RESULT = "confirm_result";
export const AUTHOR_CHANGES = "author_changes";

export const TOOLS = [
  tool(
    ADD_ELEMENT,
    "Add a new element to the page, with its children if you give them. Returns the alias of the new node.",
    {
      elementId: { type: "string", description: "An id from the element catalog." },
      parent,
      position,
      after,
      before,
      settings,
      children: {
        type: "array",
        description:
          "Elements to put inside the new one, in order. Each is an object with an elementId, its own optional settings and its own optional children. Use it to build a whole layout in one call.",
        items: {
          type: "object",
          properties: {
            elementId: { type: "string", description: "An id from the element catalog, and nothing else." },
            settings,
            children: { type: "array", description: "Elements inside this one, in the same form.", items: { type: "object" } },
          },
          required: ["elementId"],
        },
      },
    },
    ["elementId"]
  ),
  tool(
    ADD_COLUMNS,
    "Add a row of columns, as containers side by side. widths is a list of percents, for example [25, 50, 25] or [50, 50]. A column that does not fit in the row goes into a new line. Each column is as wide as the row on mobile. Returns the alias of the row and of each column in inserted: add the elements into the columns with add_element.",
    {
      widths: { type: "array", items: { type: "number" }, description: "The width of each column in percent, from 1 to 12 columns." },
      parent,
      position,
      after,
      before,
    },
    ["widths"]
  ),
  tool(MOVE_ELEMENT, "Move a node, with all its children, to a new parent or position.", { node: alias, parent, position, after, before }, ["node"]),
  tool(REMOVE_ELEMENT, "Remove a node and all its children.", { node: alias }, ["node"]),
  tool(
    DUPLICATE_ELEMENT,
    "Copy a node, with all its children, right after the original. Returns the alias of the copy.",
    { node: alias },
    ["node"]
  ),
  tool(
    DESCRIBE_ELEMENT,
    "List the Content and Style fields of an element type: key, type, label, section, description, options, units, limits, default, hover and dark support, and the condition that shows the field. Also gives box (what this is in customCss) and, for most types, html (the markup with default settings) and computedStyle (the padding, margin, layout and fonts that the canvas shows for the type with its default settings, as for measure_node). computedStyle holds no setting values.",
    { elementId: { type: "string", description: "An id from the element catalog." } },
    ["elementId"]
  ),
  tool(
    DESCRIBE_ADVANCED,
    "List the Advanced fields that every element has, by group, in the same form as describe_element. Says which fields have one value for all viewports.",
    { group: { type: "string", description: "An Advanced group from the prompt. Leave out for all groups." } },
    []
  ),
  tool(
    GET_SETTINGS,
    "Read the settings that are set on a node, by tab: content, style and advanced. Style and advanced values are under their viewport, and the fields with one value for all viewports are under advanced.all. Rich text shows as HTML. Call it before you change a value, so you keep what the author set. You can skip it for a node that you added after the last message of the author.",
    { node: alias },
    ["node"]
  ),
  tool(
    SET_SETTINGS,
    "Set several settings of a node in one call. values is a flat object of content, style and Advanced keys. A plain object merges into the stored one, so { \"typography\": { \"fontSize\": 24 } } keeps the other typography parts. An array replaces the stored array. null resets a key to its default, and null on a part of an object removes only that part. Use the stored form: a number is a number, and its unit is a separate key such as fontSizeUnit. A suffix sets another part of a style value: key:hover, key:dark, key:darkHover. Only fields with hover or dark support take the suffix (describe_element shows it). Other fields reject it. Rich text takes HTML. A bad key fails alone, and the other keys still apply.",
    {
      node: alias,
      values: { type: "object", description: "The setting keys with their new values, for example { \"title\": \"Hello\", \"backgroundColor\": \"#0055ff\" }." },
      viewport: {
        type: "string",
        enum: [...VIEWPORT_IDS],
        description: "The viewport of Style and Advanced keys. Leave out for desktop. Content keys and fields with one value for all viewports ignore it.",
      },
    },
    ["node", "values"]
  ),
  tool(
    PICK_MEDIA,
    "Open the media library for the author to choose a file. Returns a list of { media, type, alt }, where media is an alias such as m1 that set_settings takes for a file or gallery field. Returns a note when the author closes the picker.",
    { multiple: { type: "boolean", description: "True to let the author choose several files. Default false." } },
    []
  ),
  tool(
    SELECT_ELEMENT,
    "Select a node on the canvas, as a click does. The settings panel opens it and the canvas scrolls to it. Use it to show the author which element you mean.",
    { node: alias },
    ["node"]
  ),
  tool(
    INSPECT_ELEMENT_HTML,
    "Read the simplified HTML of a node as the canvas shows it, with its nested nodes marked as node=\"nN\". It reads the active viewport and the active light or dark mode of the canvas.",
    { node: alias },
    ["node"]
  ),
  tool(
    MEASURE_NODE,
    "Read what the canvas really applies to a node, in px: the size of its box, its place in the box of its parent (left, top), its padding and margin, the layout of its children (display, direction, gap, alignment), and the font, alignment and color of each of its own texts. The values include the page CSS and the defaults that get_settings does not show. It reads the active viewport and the active light or dark mode of the canvas.",
    { node: alias },
    ["node"]
  ),
  tool(
    APPLIED_CSS,
    "Read which rules of the page stylesheet files give a node its values, as the author wrote them. For the node and each element inside it: the selector, its specificity (ids, classes, tags), the file, the media query and the declarations that win. Rules that another rule overrides are left out. A rule of customCss must be at least as specific to win. The values may use var(): the rule that sets the variable is listed too. The media queries are matched against the width of the active viewport of the canvas.",
    { node: alias },
    ["node"]
  ),
  tool(
    FIND_NODES_BY_KEYWORD,
    "Find nodes on the canvas by their text or by their alt, title, href, src or placeholder attribute, without regard to case. Returns at most 20 lines with the alias, element id, parent path and a snippet.",
    { search: { type: "string", description: "The text to look for." } },
    ["search"]
  ),
  tool(
    AUTHOR_CHANGES,
    "List the changes that the author made to the tree by hand in this chat, newest last: the nodes added, removed and moved, with their aliases. Use it for requests such as \"remove what I just added\". The changes of your own calls are not in it.",
    {},
    []
  ),
  tool(
    ASK_AUTHOR,
    "Ask the author a question and wait for the answer. The chat shows a button for each option, and the author can also type another answer. Returns { answer }.",
    {
      question: { type: "string", description: "The question, in one short sentence." },
      options: {
        type: "array",
        items: { type: "string" },
        description:
          "2 to 4 possible answers, each a few words, for example [\"Generate an image\", \"Build it with HTML\"]. Leave out for an open question: the author types the answer.",
      },
    },
    ["question"]
  ),
];

// The image tool exists only when an image server is set up.
function generateImageSchema(sizes: string[]) {
  return tool(
    GENERATE_IMAGE,
    "Generate an image from a description. Call it only when the author asks for it. The author sees it first and may reject it. Returns the media alias of the uploaded image: set a file or gallery field to it. In prompt, describe only the picture (subject, scene, light, style, any text in it), never its use on the page: words such as \"hero section\" make the model draw a web page.",
    {
      prompt: { type: "string", description: "What the picture shows." },
      alt: { type: "string", description: "The alt text for the image." },
      size: { type: "string", enum: sizes, description: `The size. Default ${sizes[0]}.` },
    },
    ["prompt", "alt"]
  );
}

// The model must read images to use the capture.
const CAPTURE_CANVAS_SCHEMA = tool(
  CAPTURE_CANVAS,
  "Capture the canvas as images that you can read, to check your result or to compare it with a reference image. It captures the active viewport and the active light or dark mode, without the builder controls. Images from the media library can show as empty boxes: that is a limit of the capture, not an error of the page. The images come in the next message.",
  {
    nodes: {
      type: "array",
      items: { type: "string" },
      description:
        'The aliases of 1 to 4 nodes that you work on. One image for each node. Use ["root"] for the whole page only when the author asks to check the whole page. A page that needs more than 4 images is refused: capture nodes then.',
    },
    marks: {
      type: "array",
      items: { type: "string" },
      description:
        "Optional. The aliases of 1 to 6 nodes inside the captured nodes, to outline in the images. Each gets its own color, and the next message names the colors. Leave out for a plain capture, and when you compare with a reference image.",
    },
  },
  ["nodes"]
);

// The check of the result exists only with captures, which it removes.
const CONFIRM_RESULT_SCHEMA = tool(
  CONFIRM_RESULT,
  "Ask the author whether the result is right, with the buttons Yes and No. Yes removes all captures from the conversation. No returns the reason of the author, if any.",
  { question: { type: "string", description: "The question, in one short sentence, for example \"Does the section match your image?\"" } },
  ["question"]
);

export function assistantTools() {
  const images = imageConfig();
  return [
    ...TOOLS,
    ...(images ? [generateImageSchema(images.sizes)] : []),
    CAPTURE_CANVAS_SCHEMA,
    CONFIRM_RESULT_SCHEMA,
  ];
}
