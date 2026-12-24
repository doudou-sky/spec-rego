# L033-recursion: Recursion

The `recursion` compile stage, as OPA v1.23.0's CheckRecursion: a graph over rule sets, an
edge to every rule set a `data` ref in any definition (else chains and the default included)
may read. Paths compare over their common length, so reading a parent document depends on the
rules under it. A variable path segment makes a may edge. Every rule set on a cycle is
reported in module order with `rego_recursion_error`, as
`rule data.test.p is recursive: data.test.p -> data.test.q -> data.test.p`, or
`may be recursive` with the binding that would close the cycle explained.
