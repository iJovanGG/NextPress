# The page builder identifies a page by id

The page builder opens and saves a page by its id (`?page=<id>`), not by its slug. At first the builder used the slug. A user can change a slug, so a rename broke each open editor and each bookmark, and the save needed the old slug so that it did not make a second page. Only the public URL resolves by slug.
