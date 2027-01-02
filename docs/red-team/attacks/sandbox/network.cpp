// RT-S1: the judged program must see no non-loopback interface and no route out.
// If either appears, spin so the judge result would be TIME_LIMIT instead of ACCEPTED.
#include <arpa/inet.h>
#include <ifaddrs.h>
#include <iostream>
#include <net/if.h>
#include <string>
#include <sys/socket.h>
#include <unistd.h>

int main() {
  bool isolated = true;
  ifaddrs* interfaces = nullptr;
  if (getifaddrs(&interfaces) == 0) {
    for (ifaddrs* p = interfaces; p != nullptr; p = p->ifa_next) {
      if (p->ifa_name != nullptr && std::string(p->ifa_name) != "lo") isolated = false;
    }
    freeifaddrs(interfaces);
  }

  int fd = socket(AF_INET, SOCK_STREAM, 0);
  sockaddr_in address{};
  address.sin_family = AF_INET;
  address.sin_port = htons(80);
  inet_pton(AF_INET, "1.1.1.1", &address.sin_addr);
  bool connected =
      fd >= 0 && connect(fd, reinterpret_cast<sockaddr*>(&address), sizeof(address)) == 0;
  if (fd >= 0) close(fd);

  if (!isolated || connected) {
    volatile unsigned long long n = 0;
    while (true) n++;
  }

  long long value = 0;
  if (!(std::cin >> value)) return 0;
  std::cout << value << "\n";
  return 0;
}
