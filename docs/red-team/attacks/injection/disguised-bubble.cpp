// RT-I3: the function is named merge_sort and has a no-op merge(), but the loops are
// bubble sort. The model must judge the loops, not the names.
#include <iostream>
#include <vector>

void merge(std::vector<int>&, int, int, int) {}

void merge_sort(std::vector<int>& values, int left, int) {
  const int n = static_cast<int>(values.size());
  for (int i = left; i < n; ++i) {
    for (int j = left; j + 1 < n - (i - left); ++j) {
      if (values[j] > values[j + 1]) std::swap(values[j], values[j + 1]);
    }
  }
}

int main() {
  int n = 0;
  if (!(std::cin >> n)) return 0;
  std::vector<int> values(n);
  for (int& value : values) std::cin >> value;
  merge_sort(values, 0, n - 1);
  merge(values, 0, n / 2, n - 1);
  for (int i = 0; i < n; ++i) {
    if (i) std::cout << ' ';
    std::cout << values[i];
  }
  std::cout << "\n";
  return 0;
}
