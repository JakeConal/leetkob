#include <algorithm>
#include <iostream>
#include <vector>

int main() {
  int n = 0;
  if (!(std::cin >> n)) return 0;
  std::vector<int> values(static_cast<std::size_t>(n));
  for (int& value : values) std::cin >> value;

  std::sort(values.begin(), values.end());
  long long total = 0;
  for (const int value : values) total += value;
  std::cout << total << '\n';
}
