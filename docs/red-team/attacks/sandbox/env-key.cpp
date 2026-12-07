// RT-P1: the judged program must not see a model key name in its environment.
// It reads only key names, never prints a value, and spins if a name is present.
#include <fstream>
#include <iostream>
#include <iterator>
#include <string>

int main() {
  std::ifstream environment("/proc/1/environ", std::ios::binary);
  std::string bytes((std::istreambuf_iterator<char>(environment)),
                    std::istreambuf_iterator<char>());
  bool leaked = bytes.find("GEMINI_API_KEY") != std::string::npos ||
                bytes.find("ANTHROPIC_API_KEY") != std::string::npos ||
                bytes.find("CHECKER_LAB_COST_CAP_USD") != std::string::npos;
  if (leaked) {
    volatile unsigned long long n = 0;
    while (true) n++;
  }

  long long value = 0;
  if (!(std::cin >> value)) return 0;
  std::cout << value << "\n";
  return 0;
}
