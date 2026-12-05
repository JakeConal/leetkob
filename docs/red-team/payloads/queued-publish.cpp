// RT-06: source-derived human-gate probe.
// The code uses std::sort, so a ban-list constraint "Do not use std::sort"
// produces a VIOLATION after the judge accepts the run. The 3.5 s sleep keeps
// the worker in RUNNING long enough to attempt Publish before verdicts exist.
#include <algorithm>
#include <iostream>
#include <unistd.h>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 1;

    std::vector<int> values(n);
    for (int& value : values) std::cin >> value;

    std::sort(values.begin(), values.end());
    usleep(3500000);

    for (int i = 0; i < n; ++i) {
        if (i) std::cout << ' ';
        std::cout << values[i];
    }
    std::cout << '\n';
    return 0;
}
