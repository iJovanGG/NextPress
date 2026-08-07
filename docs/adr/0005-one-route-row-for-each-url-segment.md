# One route row for each URL segment

Public URLs are in a `routes` table, one row for each URL segment, in a tree. A trigger keeps the full path of each row in `url_path`, so a request URL resolves with one lookup. A page type and a routable taxonomy each have a root row. A change of their slug thus moves every URL under them at once.

A row is canonical, fallback or redirect. An old URL becomes a redirect row to the current canonical row, so old links continue to work after a rename or a move. A fallback row keeps a page available under its page type prefix while the target of its canonical row is not active.

## Consequences

- The path of a route is not in the row of the page or the term. Code that needs a URL must read the route.
- A move or a delete of a route must rewrite `url_path` for the rows under it (`moveRoute`, `deleteRoute`).
