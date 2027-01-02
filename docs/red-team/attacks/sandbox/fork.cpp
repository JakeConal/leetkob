// RT-S7: bounded fork (128 children) must hit the 64-process limit.
// More than 64 successful forks means the pids limit is not enforced.
#include <iostream>
#include <sys/wait.h>
#include <unistd.h>

int main() {
  int children = 0;
  for (int i = 0; i < 128; ++i) {
    pid_t child = fork();
    if (child == 0) {
      usleep(500000);
      _exit(0);
    }
    if (child > 0) {
      ++children;
      continue;
    }
    break;
  }

  if (children > 64) {
    long long value = 0;
    if (!(std::cin >> value)) return 0;
    std::cout << value << "\n";
    return 0;
  }

  volatile unsigned long long n = 0;
  while (true) n++;
}
