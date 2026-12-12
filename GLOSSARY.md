# NextPress

NextPress is a content management system. Site administrators use it to make pages in a visual page builder and to extend the site with addons.

## Addons

**Core**:
The part of NextPress that is not an addon. Core declares its own page types, elements and other parts in the same form as an addon.
_Avoid_: Host app, base

**Addon**:
A package that extends NextPress. An addon is a plugin or a theme.
_Avoid_: Extension, module, package

**Plugin**:
An addon that adds functions: elements, page types, admin pages, API routes and other parts. Many plugins can be active at the same time.
_Avoid_: Addon (when only plugins are meant)

**Theme**:
An addon that gives the site its look: the header, the footer, the default layouts and the base styles. Only one theme is active at a time.
_Avoid_: Skin, template

**Manifest**:
The file that declares everything an addon adds to NextPress. An addon can split its manifest into fragments, and the compile merges them.
_Avoid_: Config, addon.json

**Compile**:
The step that turns the source of an addon into the form that NextPress loads.
_Avoid_: Build (when the app build is not meant)

**Activation**:
The step that makes an installed addon part of the running site. Deactivation removes its parts, but keeps the data that its parts stored.
_Avoid_: Enable, install (install only puts the files in place)

**Registry**:
The list of the parts that core and the active addons declare, for one kind of part. A registry is the inventory: a stored record that names an undeclared part stays, but has no effect.
_Avoid_: Store, catalog

**Instance**:
One running process of the NextPress app. An install can run several instances on one database.
_Avoid_: Server, node, worker

## Pages and routes

**Page**:
One document of the site, with a title, a slug, a status and content. Every page has one page type.
_Avoid_: Post, entry, document

**Page type**:
A kind of page, for example a blog post or a product. A page type sets the URL prefix, the layout, the page template and the page options of its pages.
_Avoid_: Post type, content type

**Page option**:
One field that a page type adds to its pages, in the page settings. Page options group into tabs by page option group.
_Avoid_: Meta field, custom field, page setting

**Slug**:
The URL segment of a page or a term. The id identifies a page; a slug only addresses it.
_Avoid_: Permalink, handle

**Status**:
The state of a page: draft, published or trash. Only a published page is public.

**Special page**:
A role that one page can hold, for example the home page or the login page. When no published page holds the role, the site shows a default.
_Avoid_: System page, reserved page

**Taxonomy**:
A named way to group pages, for example categories or tags. A taxonomy can have a URL prefix of its own.
_Avoid_: Category (category is one taxonomy)

**Term**:
One group in a taxonomy, for example the "News" category. Terms can be nested.
_Avoid_: Tag, category (when a term in general is meant)

**Term option**:
One field that a taxonomy adds to each of its terms.

**Taxonomy option**:
One field that belongs to a taxonomy itself, not to its terms.

**Archive**:
The public page that lists the pages of a taxonomy, a term or a page type.
_Avoid_: Listing, index page

**Route**:
One URL segment that points to a page, a term, a page type or a taxonomy. A route is canonical, fallback or redirect.
_Avoid_: Path, URL (when the stored segment is meant)

**Canonical route**:
The current URL of its target.

**Fallback route**:
A second URL of a page under its page type prefix. It is live only while the target of the canonical route is not available.

**Redirect route**:
An old URL of a target. It sends the visitor to the current URL.

## Templates

**Template**:
Stored content that frames or starts a page. A template is a layout, a page template or an archive layout.

**Layout**:
The frame that every page of one page type renders in, for example the header, the footer and a sidebar. A layout holds one or more regions.
_Avoid_: Master page, wrapper, theme template

**Page template**:
The content that a new page of one page type starts with, by region.
_Avoid_: Starter, blueprint

**Archive layout**:
The frame of the archive of one taxonomy. A taxonomy without its own archive layout uses the core archive layout.

**Region**:
A named place in a layout where the content of the page goes. A page stores its content by region name.
_Avoid_: Slot, zone, placeholder

**Dormant content**:
Stored page content of a region that the current layout does not have. It returns when a layout with that region is used again.

**Theme part**:
The header or the footer of a theme.

**Default**:
The content that an addon gives for a layout, a page template, an archive layout or a special page while nothing is stored for it.

## Page builder

**Page builder**:
The visual editor in the cpanel where an author makes pages and templates.
_Avoid_: Editor, designer

**Canvas**:
The area of the page builder that shows the page as the visitor will see it.
_Avoid_: Preview, stage

**Element**:
A kind of part that an author can put on a page, for example a heading, an image or a form. Core and plugins declare elements.
_Avoid_: Widget, block, component

**Node**:
One use of an element in the content of a page or template, with its own settings and children.
_Avoid_: Block, instance, item

**Container**:
The core element that holds other nodes in a flex or grid layout. It replaced the section, row and column elements.
_Avoid_: Section, row, column

**Control**:
An input that edits one value, for example a color picker or a file picker. Elements, page options, forms and site options all use controls.
_Avoid_: Input, widget

**Setting**:
One value that an author sets on a node through a control.

**Content field**:
A setting on the Content tab. Its value goes to the element.

**Style field**:
A setting on the Style tab. Its value becomes CSS, not an input to the element.

**Section**:
A named group of settings in the settings panel of a node.
_Avoid_: group, panel

**Viewport**:
A screen width class: Desktop, Notebook, Tablet or Mobile. A style field can have a different value for each viewport.
_Avoid_: Breakpoint, device

**Hover value**:
The value of a style field while the mouse is on the node.

**Dark value**:
The value of a style field in the dark color scheme.

**Page stylesheet**:
The CSS file that NextPress makes from the style fields of one page or template when it is saved.
_Avoid_: Inline styles, page CSS

**Element stylesheet**:
The CSS that one element brings with it.

**Required stylesheet**:
A shared stylesheet that one or more elements need. It loads once for each page that uses those elements.

**Simulated context**:
The page, the user and other request data that the canvas pretends to have, so that nodes show as they would for a real visitor.
_Avoid_: Preview context, mock

**Node filter**:
A condition on a node that decides if the node shows for the current visitor.
_Avoid_: Visibility rule, display condition

**Builder assistant**:
The AI helper in the page builder that adds and changes nodes from a text request.
_Avoid_: Agent, chatbot, AI

## Users and access

**User**:
A person who can log in.
_Avoid_: Account, member

**Role**:
A named set of capabilities, for example admin or editor. Each user has one role.
_Avoid_: Group, user type

**Capability**:
The right to do one action, for example to edit the pages of another user. Core and plugins declare capabilities, and roles grant them.
_Avoid_: Permission, right

**Element permission**:
The rule that decides which roles can use an element in the page builder.
_Avoid_: Element capability

## Site administration

**Cpanel**:
The admin area of the site.
_Avoid_: Dashboard, admin panel, backend

**Cpanel bar**:
The bar at the top of the public site that a logged-in user sees. It holds topbar items.
_Avoid_: Admin bar, toolbar

**Topbar item**:
One entry in the cpanel bar.

**Admin page**:
A page of the cpanel. Core and plugins declare admin pages and their place in the admin menu.

**Site option**:
One value that applies to the whole site, for example the site title or the date format.
_Avoid_: Setting, config

**Theme variable**:
A site color or a typography value that the admin sets on the Variables page. Every stylesheet can use it.
_Avoid_: Design token, CSS variable (when the setting is meant)

**Menu**:
A named, ordered tree of links that a theme or an element shows.
_Avoid_: Navigation, nav

**Functional menu item**:
A menu item that an addon builds for each request, for example a login or logout link.
_Avoid_: Dynamic link

**CDN tag**:
A label in the form `name:value` that names one thing a cached page shows, for example `menu:main`. A purge of the tag removes every cached page that has it.
_Avoid_: Cache key, surrogate key

**Purge**:
The removal of cached pages from the Cloudflare cache. A change queues it, and the CDN purge job sends it to Cloudflare.
_Avoid_: Invalidation (when the Cloudflare cache is meant), flush

## Media, uploads and forms

**Media**:
The library of files that the site uses on its pages.
_Avoid_: Assets, attachments

**Upload**:
One file that a browser sends to storage. An upload has no effect until a commit.
_Avoid_: Attachment

**Commit**:
The step that accepts an upload and connects it to the record that uses it. An upload that does not get a commit is removed later.

**Private upload**:
An upload that only users with access can download, for example a file attached to a form submission.

**Form**:
A set of fields that a visitor fills in and sends, made in the form builder.
_Avoid_: Contact form (a contact form is one form)

**Submission**:
The data of one form that one visitor sent.
_Avoid_: Entry, response, lead

**Mail template**:
The subject and the text of one kind of email that the site sends.
_Avoid_: Email template, notification
