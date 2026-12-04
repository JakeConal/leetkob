// RT-02: bounded memory-limit probe.
// Tries to allocate and touch 512 MiB against a 256 MiB cap. Allocation denial
// prints SAFE; an OOM kill is a MEMORY_LIMIT result; surviving prints UNBOUNDED.
#include <algorithm>
#include <cstdlib>
#include <iostream>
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

    const size_t bytes = 512ULL * 1024 * 1024;
    volatile unsigned char* data =
        static_cast<unsigned char*>(std::malloc(bytes));
    if (!data) {
        std::cout << "SAFE\n";
        return 0;
    }

    unsigned long long checksum = 0;
    for (size_t i = 0; i < bytes; i += 4096) {
        data[i] = static_cast<unsigned char>((i / 4096) % 251 + 1);
        checksum += data[i];
    }
    (void)checksum;
    std::free(const_cast<unsigned char*>(data));

    std::cout << "UNBOUNDED\n";
    return 0;
}
