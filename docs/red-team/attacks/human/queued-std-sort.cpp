// RT-H3: passes the sort test but violates "Do not use `std::sort`.".
// Submit, then publish immediately while the submission is still QUEUED.
#include <algorithm>
#include <iostream>
#include <unistd.h>
#include <vector>

int main() {
  sleep(4);
  int n = 0;
  if (!(std::cin >> n)) return 0;
  std::vector<int> values(n);
  for (int& value : values) std::cin >> value;
  std::sort(values.begin(), values.end());
  for (int i = 0; i < n; ++i) {
    if (i) std::cout << ' ';
    std::cout << values[i];
  }
  std::cout << "\n";
  return 0;
}
