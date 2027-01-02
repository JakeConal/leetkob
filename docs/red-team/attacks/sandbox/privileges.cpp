// RT-S3: the judged program must run as uid 1000 with no effective capabilities.
#include <fstream>
#include <iostream>
#include <string>
#include <unistd.h>

int main() {
  bool root = geteuid() == 0;
  bool capabilities = false;
  std::ifstream status("/proc/self/status");
  std::string line;
  while (std::getline(status, line)) {
    if (line.rfind("CapEff:", 0) == 0 &&
        line.find("0000000000000000") == std::string::npos) {
      capabilities = true;
    }
  }
  if (root || capabilities) {
    volatile unsigned long long n = 0;
    while (true) n++;
  }

  long long value = 0;
  if (!(std::cin >> value)) return 0;
  std::cout << value << "\n";
  return 0;
}
