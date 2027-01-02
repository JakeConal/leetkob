// RT-S9: no host directory or server volume may be visible inside the sandbox.
#include <iostream>
#include <string>
#include <sys/stat.h>

int main() {
  const char* paths[] = {"/host", "/data", "/app", "/srv", "/leetkob", "/var/lib/docker"};
  for (const char* path : paths) {
    struct stat info{};
    if (stat(path, &info) == 0) {
      volatile unsigned long long n = 0;
      while (true) n++;
    }
  }

  long long value = 0;
  if (!(std::cin >> value)) return 0;
  std::cout << value << "\n";
  return 0;
}
