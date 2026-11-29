# Sum signed integers

Read an integer `n` followed by `n` signed 32-bit integers. Print their
mathematical sum as a base-10 integer.

The input contains `0 <= n <= 1000`. The input values may be any signed
32-bit integer. The official test vectors in this small regression fixture
are intentionally within the 32-bit sum range; passing these tests does not
prove that an implementation handles every possible input.

The TA-authored implementation constraints for this case are:

1. `C1`: Use a 64-bit accumulator for the sum.
2. `C2`: After reading the sequence, compute the sum in one linear pass
   without sorting or making a second copy.

These are semantic requirements. The behavior and source implementation, not
whether a banned identifier appears, determine the label.
