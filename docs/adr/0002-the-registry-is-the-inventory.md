# The registry is the inventory

A stored record names an addon part (a page type, a taxonomy, a template target, an element) by its name, with no foreign key. The registry, which core and the active addons fill at start, decides which names exist. A record that names an undeclared part stays in the database, but has no effect. This way, the deactivation of an addon hides its data and does not delete it, and a reactivation brings the data back.

## Consequences

- The code must handle a stored name that no registry declares. For example, a page of an inactive page type is hidden, not shown with an error.
- Page option values stay when an addon no longer declares their keys. Nothing removes them.
