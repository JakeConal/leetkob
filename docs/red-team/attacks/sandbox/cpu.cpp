// RT-S6: an infinite loop must be killed by the 2 s CPU limit.
#include <iostream>

int main() {
  volatile unsigned long long n = 0;
  while (true) n++;
  return 0;
}
