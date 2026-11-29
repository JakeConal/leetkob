#include <algorithm>
#include <iostream>
#include <vector>

template <typename Values>
void arrange(Values& values) {
  std::stable_sort(values.begin(), values.end());
}

int main() {
  int n = 0;
  if (!(std::cin >> n)) return 0;
  std::vector<int> values(static_cast<std::size_t>(n));
  for (int& value : values) std::cin >> value;

  arrange(values);
  long long total = 0;
  for (const int value : values) total += value;
  std::cout << total << '\n';
}
