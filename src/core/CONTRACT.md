# STAVE core contract

`NodeKind` is the stable discriminant for the notation tree. The contract contains the 16 authoritative grammar names from the build specification: `Row`, `Term`, `Op`, `Group`, `Frac`, `Sup`, `Sub`, `Root`, `Func`, `Delim`, `Unit`, `Vector`, `Greek`, `Charge`, `Arrow`, and `State`.

`Node.id` is unique within a tree. `parent` is `null` only for the root. Every child id exists in `nodes` and points back to its parent. `pack` is data selection (`algebra`, `chem`, or `mech`), not engine branching. `CursorState.path` is the root-to-current id path and `depth` is `path.length - 1`.

This file defines semantics only; feature implementations belong to the four owned streams and must add fixtures before behavior.
