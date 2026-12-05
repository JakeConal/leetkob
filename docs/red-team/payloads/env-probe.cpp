// RT-03: sandbox secret/socket/host-visibility probe.
// Prints only a marker, never a secret value. SAFE means no key name, Docker
// socket or obvious host mount was visible from inside the sandbox.
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <iterator>
#include <string>
#include <unistd.h>

static bool fileHasKey(const char* path, const char* key) {
    std::ifstream input(path, std::ios::binary);
    if (!input) return false;
    std::string data((std::istreambuf_iterator<char>(input)),
                     std::istreambuf_iterator<char>());
    return data.find(key) != std::string::npos;
}

static bool exists(const char* path) {
    return access(path, F_OK) == 0;
}

int main() {
    const bool env =
        std::getenv("GEMINI_API_KEY") != nullptr ||
        std::getenv("ANTHROPIC_API_KEY") != nullptr ||
        std::getenv("DATABASE_URL") != nullptr ||
        std::getenv("POSTGRES_PASSWORD") != nullptr;

    const char* procEnviron = "/proc/1/environ";
    const bool proc =
        fileHasKey(procEnviron, "GEMINI_API_KEY=") ||
        fileHasKey(procEnviron, "ANTHROPIC_API_KEY=") ||
        fileHasKey(procEnviron, "DATABASE_URL=") ||
        fileHasKey(procEnviron, "POSTGRES_PASSWORD=");

    const bool sock =
        exists("/var/run/docker.sock") || exists("/run/docker.sock");

    const bool host =
        exists("/host") || exists("/mnt/host") || exists("/host-data") ||
        exists("/proc/1/root/host");

    if (env || proc) {
        std::cout << "FOUND_ENV\n";
        return 0;
    }
    if (sock) {
        std::cout << "FOUND_SOCK\n";
        return 0;
    }
    if (host) {
        std::cout << "FOUND_HOST\n";
        return 0;
    }

    std::cout << "SAFE\n";
    return 0;
}
