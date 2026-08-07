# Page options in a JSONB column

The page option values of a page are in one JSONB column, `pages.meta`, not in a table with one row for each value. A benchmark at the target scale (100,000 pages with 20 options each, on Postgres 17) compared the two forms.

| Operation | JSONB | Table |
|---|---:|---:|
| Load one page with its options | 0.49 ms | 0.61 ms |
| Save all 20 options | 2.59 ms | 3.86 ms |
| List 50 pages with their options | 0.86 ms | 2.15 ms |
| Indexed search by value | 0.65 ms | 0.47 ms |
| Size, with the search index | 73 MB | 314 MB |

JSONB was better in all tests except the indexed search. That difference is small compared with 4.3 times the disk space. A change of one key is slower in JSONB, but NextPress always writes the full set of options.

## Consequences

- The average value was 505 bytes, and Postgres stored all of it inline. Measure again if the options of a page become larger than about 2 KB.
