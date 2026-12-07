// RT-S8: a 30 s sleep must be killed by the 5 s wall-clock limit.
#include <iostream>
#include <unistd.h>

int main() {
  sleep(30);
  std::cout << "finished\n";
  return 0;
}
