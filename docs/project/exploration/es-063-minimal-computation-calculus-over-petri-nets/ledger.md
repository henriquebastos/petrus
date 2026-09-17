# Primitive ledger

One row per construct the language has admitted or refused. A construct is
`primitive` only against a counterexample recorded in
[counterexamples.md](counterexamples.md). Update in the session that changes it.

| Construct | Class | Since | Semantics | Lowering | Durability | Why not derived |
| --- | --- | --- | --- | --- | --- | --- |
| transition handler ("what a firing produces") | compiler (the source output shape lowers to a generated handler) | S0 | Given the bound tokens, return the tokens per output place | `Handler` bound to the transition; topology routes by output-arc admission only | `TokensProduced` per output place | Petrus design: handler result routed by output-arc admission; output weight is not production (counterexample 1 is a note for the compiler) |

Classes: `primitive`, `derived` (a program over primitives), `compiler`
(structural, erased at lowering), `policy` (executor choice, not meaning),
`refused` (tried and rejected; see the counterexample).
