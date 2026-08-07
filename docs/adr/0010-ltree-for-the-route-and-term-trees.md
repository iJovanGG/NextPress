# ltree for the route and term trees

Routes and terms keep their path from the root in a Postgres `ltree` column, `tree_path`. When a slug changes or a route moves, one query on `tree_path` finds every row under it. The same statement then rewrites their URLs. Without `ltree`, the code must walk the tree level by level to find the affected rows.

## Consequences

- The database needs the `ltree` extension.
- A trigger sets `tree_path` when a row is inserted. A move must rewrite `tree_path` for the rows under it.
