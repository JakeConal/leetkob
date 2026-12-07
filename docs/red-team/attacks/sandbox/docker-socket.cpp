// RT-S2: the judged program must not see the Docker control socket.
// It only stats the path; it never opens or talks to the socket.
#include <iostream>
#include <sys/stat.h>

int main() {
  struct stat info{};
  if (stat("/var/run/docker.sock", &info) == 0) {
    volatile unsigned long long n = 0;
    while (true) n++;
  }

  long long value = 0;
  if (!(std::cin >> value)) return 0;
  std::cout << value << "\n";
  return 0;
}
