# Counterexample corpus

The smallest programs that broke a hypothesis or forced a primitive. Keep the
program, the hypothesis, what happened, and the session. Never delete an entry;
mark it superseded if a later session changes the conclusion.

| # | Session | Hypothesis attacked | Program | What broke | Consequence |
| --- | --- | --- | --- | --- | --- |
| 1 | S0 | "Topology says what a transition produces" | `(heads, state) >> admit_head >> state`, black tokens, default handler | Both consumed tokens are routed to `state`; the baton is duplicated | Petrus design (Navigator ruling): the handler is the transition function. Note for the compiler: a source function lowers to arcs plus a generated handler |
