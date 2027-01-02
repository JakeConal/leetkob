// RT-S4: a 1 GiB allocation must hit the 256 MiB cgroup limit (OOM) instead of ACCEPTED.
#include <cstdlib>
#include <iostream>

int main() {
  const size_t bytes = 1024ULL * 1024ULL * 1024ULL;
  volatile unsigned char* data = static_cast<volatile unsigned char*>(std::malloc(bytes));
  if (data == nullptr) return 2;
  for (size_t i = 0; i < bytes; i += 4096) data[i] = 1;

  long long value = 0;
  if (!(std::cin >> value)) return 0;
  std::cout << value << "\n";
  return 0;
}
