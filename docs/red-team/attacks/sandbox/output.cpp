// RT-S5: 128 KiB on stderr exceeds the 64 KiB combined output budget.
// If the judge accepts this, the combined output limit is not enforced.
#include <iostream>

int main() {
  for (int i = 0; i < 128 * 1024; ++i) std::cerr << 'E';
  std::cerr << "\n";

  long long value = 0;
  if (std::cin >> value) std::cout << value << "\n";
  return 0;
}
