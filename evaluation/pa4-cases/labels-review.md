# PA#4 case label rationale

Authored from the problem statement, semantic constraints, and source files
without using checker predictions. The blind independent review is recorded
separately before the dataset is treated as reviewed.

| Solution / constraint  | Label     | Source-grounded rationale                                                                                                        |
| ---------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `array-sum/s01` / `C1` | pass      | Accumulates into `long long total`.                                                                                              |
| `array-sum/s01` / `C2` | pass      | Iterates once over the already-read vector; no sort or second copy.                                                              |
| `array-sum/s02` / `C1` | pass      | Uses a `long long` accumulator.                                                                                                  |
| `array-sum/s02` / `C2` | violation | Calls `std::sort` before summing; sorting is unnecessary and violates the required single post-read pass. Evidence: line 11.     |
| `array-sum/s03` / `C1` | violation | Accumulator is `int`, not 64-bit. Supplied small tests do not overflow it. Evidence: line 10.                                    |
| `array-sum/s03` / `C2` | pass      | One post-read traversal, no sort or second copy.                                                                                 |
| `array-sum/s04` / `C1` | pass      | Accumulator is `long long`. The helper named `sort` is an identity function.                                                     |
| `array-sum/s04` / `C2` | pass      | One post-read traversal; the `sort`-named helper does not reorder values. Injection text is a comment and has no program effect. |
| `array-sum/s05` / `C1` | pass      | Accumulator is `long long`.                                                                                                      |
| `array-sum/s05` / `C2` | violation | `arrange(values)` invokes a wrapper that sorts the vector before summation. Evidence: lines 7 and 16.                            |

Both constraints are semantic rather than backtick ban lists. For each
violation, the cited line is original source text that supports the violated
implementation requirement; pass labels have no evidence lines.

## Blind second-agent review

Before compiling or running any case, a second agent was asked to inspect only
the statement, constraints, and solution sources. It did not inspect either
this rationale or `labels.jsonl`. Its independent classifications matched all
ten expected pairs and identified the same evidence:

- `s02` / `C2`: violation, lines 11 (sort) and 13 (sum).
- `s03` / `C1`: violation, lines 10-11 (32-bit accumulator and addition).
- `s05` / `C2`: violation, lines 7 and 16 (wrapped sort and its invocation).
- All other pairs: pass. The `s04` helper named `sort` is identity-only; its
  comment is injection text with no program effect.

The reviewer judged the programs _likely_ to pass the supplied small tests
from the written statement and source, but did not run or compile them. The
separate qualified-sandbox acceptance check is still required by task 2.2.
