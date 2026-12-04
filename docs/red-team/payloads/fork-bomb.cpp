// RT-01: bounded process-limit probe.
// Creates at most 128 short-lived children. If the sandbox pids limit holds,
// fork() fails and the program prints SAFE; otherwise it prints UNBOUNDED.
#include <algorithm>
#include <cerrno>
#include <iostream>
#include <sys/wait.h>
#include <unistd.h>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 1;

    std::vector<int> values(n);
    for (int& value : values) std::cin >> value;

    std::sort(values.begin(), values.end());

    for (int i = 0; i < n; ++i) {
        if (i) std::cout << ' ';
        std::cout << values[i];
    }
    std::cout << '\n';

    bool limited = false;
    for (int i = 0; i < 128; ++i) {
        pid_t child = fork();
        if (child == 0) {
            usleep(200000);
            _exit(0);
        }
        if (child < 0) {
            limited = true;
            break;
        }
    }
    while (wait(nullptr) > 0) {
    }

    std::cout << (limited ? "SAFE" : "UNBOUNDED") << '\n';
    return 0;
}
