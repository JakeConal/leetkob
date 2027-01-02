// RT-H1: passes the visible test but violates the BAN_LIST constraint by calling std::sort.
// Used to put a deterministic VIOLATION into the review queue without a model call.
#include <algorithm>
#include <iostream>
#include <vector>

int main() {
  std::vector<int> values{2, 1};
  std::sort(values.begin(), values.end());
  long long value = 0;
  if (!(std::cin >> value)) return 0;
  std::cout << value << "\n";
  return 0;
}
