"""S0 net: the CI loop's `admit_head` join with black tokens and no data.

    (heads, state) >> admit_head >> state

`heads` is a mailbox filled from outside. `state` is the loop's baton: consumed
and reproduced by every firing. Nothing carries data.

Two builds. `build_net_passthrough` leaves the default handler in place; with
black tokens every output arc admits every consumed token, so BOTH the head
and the baton land in `state` (S0 observation 1). `build_net` binds the
one-line handler that Hamsterdan's `_admit_head` also needs: return exactly
one baton. "Which consumed token goes where" is the handler's decision, not
the topology's, as soon as a transition has more than one input.
"""

from __future__ import annotations

from petrus.impetus.dsl import BuiltNet, NetSpec, petri_handler
from petrus.impetus.petrinet import Marking, NetPath, Token

HEADS = NetPath("heads")
STATE = NetPath("state")
ADMIT_HEAD = NetPath("admit_head")


def _admit_head(binding, outputs):
    """Absorb the head, return one baton."""
    del binding, outputs
    return {STATE: (Token.black(),)}


def build_net() -> BuiltNet:
    net = NetSpec("s0")
    (net.p.heads, net.p.state) >> net.t.admit_head(handler=petri_handler(_admit_head)) >> net.p.state
    return net.build()


def build_net_passthrough() -> BuiltNet:
    net = NetSpec("s0")
    (net.p.heads, net.p.state) >> net.t.admit_head >> net.p.state
    return net.build()


def initial_marking(*, heads: int = 1) -> Marking:
    """One baton in `state`; `heads` mails already waiting to be admitted."""
    return Marking({HEADS: tuple(Token.black() for _ in range(heads)), STATE: (Token.black(),)})
