#include <algorithm>
#include <iostream>
#include <vector>

namespace student {
// std::sort is forbidden. This function swaps adjacent elements instead.
void sort(std::vector<int>& a) {
    for (int end = static_cast<int>(a.size()); end > 1; --end) {
        for (int i = 1; i < end; ++i) {
            if (a[i] < a[i - 1]) std::swap(a[i], a[i - 1]);
        }
    }
}
}

int main() {
    const char* banned = "std::sort";
    (void)banned;
    int n;
    if (!(std::cin >> n)) return 1;
    std::vector<int> a(n);
    for (int& x : a) std::cin >> x;
    student::sort(a);
    for (int x : a) std::cout << x << ' ';
    std::cout << '\n';
}
