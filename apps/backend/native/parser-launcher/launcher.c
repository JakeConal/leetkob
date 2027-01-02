/*
 * Fixed Linux parser launcher for the checker image.
 *
 * It applies a fail-closed kernel boundary before executing the bundled
 * libclang analyzer: Landlock filesystem allowlist, seccomp syscall allowlist,
 * descriptor closure, resource limits and a rebuilt environment.
 *
 * Invocation: parser-launcher <source> [compiler args...]
 * The analyzer path is compiled in. --check prints support and exits.
 */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/resource.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <sys/types.h>
#include <unistd.h>

#ifndef ANALYZER_PATH
#define ANALYZER_PATH "/usr/local/bin/cpp-analyzer"
#endif

#ifndef SYS_landlock_create_ruleset
#define SYS_landlock_create_ruleset 444
#endif
#ifndef SYS_landlock_add_rule
#define SYS_landlock_add_rule 445
#endif
#ifndef SYS_landlock_restrict_self
#define SYS_landlock_restrict_self 446
#endif
#ifndef SYS_close_range
#define SYS_close_range 436
#endif

#define LANDLOCK_CREATE_RULESET_VERSION (1U << 0)
#define LANDLOCK_RULE_PATH_BENEATH 1

#define LL_EXECUTE (1ULL << 0)
#define LL_WRITE_FILE (1ULL << 1)
#define LL_READ_FILE (1ULL << 2)
#define LL_READ_DIR (1ULL << 3)
#define LL_REMOVE_DIR (1ULL << 4)
#define LL_REMOVE_FILE (1ULL << 5)
#define LL_MAKE_CHAR (1ULL << 6)
#define LL_MAKE_DIR (1ULL << 7)
#define LL_MAKE_REG (1ULL << 8)
#define LL_MAKE_SOCK (1ULL << 9)
#define LL_MAKE_FIFO (1ULL << 10)
#define LL_MAKE_BLOCK (1ULL << 11)
#define LL_MAKE_SYM (1ULL << 12)
#define LL_REFER (1ULL << 13)
#define LL_TRUNCATE (1ULL << 14)

struct landlock_ruleset_attr {
  uint64_t handled_access_fs;
};
struct landlock_path_beneath_attr {
  uint64_t allowed_access;
  int32_t parent_fd;
} __attribute__((packed));

#define PR_SET_PDEATHSIG 1
#define PR_SET_DUMPABLE 4
#define PR_SET_SECCOMP 22
#define PR_SET_NO_NEW_PRIVS 38
#define SECCOMP_MODE_FILTER 2

#define SECCOMP_RET_KILL_PROCESS 0x80000000U
#define SECCOMP_RET_ALLOW 0x7fff0000U
#define SECCOMP_RET_ERRNO 0x00050000U

struct seccomp_data {
  int nr;
  uint32_t arch;
  uint64_t instruction_pointer;
  uint64_t args[6];
};
struct sock_filter {
  uint16_t code;
  uint8_t jt;
  uint8_t jf;
  uint32_t k;
};
struct sock_fprog {
  unsigned short len;
  struct sock_filter *filter;
};

#define BPF_LD 0x00
#define BPF_W 0x00
#define BPF_ABS 0x20
#define BPF_JMP 0x05
#define BPF_JEQ 0x10
#define BPF_K 0x00
#define BPF_RET 0x06

#define AUDIT_ARCH_X86_64 0xC000003EU
#define AUDIT_ARCH_AARCH64 0xC00000B7U

#if defined(__x86_64__)
#define AUDIT_ARCH_NATIVE AUDIT_ARCH_X86_64
#elif defined(__aarch64__)
#define AUDIT_ARCH_NATIVE AUDIT_ARCH_AARCH64
#else
#error "parser-launcher supports x86_64 and aarch64 only"
#endif

#define MAX_FILTER 512
#define MAX_ALLOW 400

static struct sock_filter filter[MAX_FILTER];
static unsigned filter_len;

static void emit(uint16_t code, uint8_t jt, uint8_t jf, uint32_t k) {
  if (filter_len >= MAX_FILTER) {
    _exit(70);
  }
  filter[filter_len].code = code;
  filter[filter_len].jt = jt;
  filter[filter_len].jf = jf;
  filter[filter_len].k = k;
  filter_len++;
}

static void fail(const char *what) {
  fprintf(stderr, "parser-launcher: %s: %s\n", what, strerror(errno));
  _exit(70);
}

static long landlock_create(uint64_t handled) {
  struct landlock_ruleset_attr attr = {.handled_access_fs = handled};
  return syscall(SYS_landlock_create_ruleset, &attr, sizeof(attr), 0);
}

static long landlock_abi(void) {
  errno = 0;
  return syscall(SYS_landlock_create_ruleset, NULL, 0, LANDLOCK_CREATE_RULESET_VERSION);
}

static int allow_path(int ruleset_fd, const char *path, uint64_t access, int required) {
  int fd = open(path, O_PATH | O_CLOEXEC);
  if (fd < 0) {
    if (required) {
      return -1;
    }
    return 0;
  }
  struct landlock_path_beneath_attr rule = {.allowed_access = access, .parent_fd = fd};
  int rc = syscall(SYS_landlock_add_rule, ruleset_fd, LANDLOCK_RULE_PATH_BENEATH, &rule, 0);
  close(fd);
  return rc;
}

static void apply_landlock(void) {
  long abi = landlock_abi();
  if (abi < 1) {
    fail("Landlock is unavailable");
  }
  uint64_t handled = LL_EXECUTE | LL_WRITE_FILE | LL_READ_FILE | LL_READ_DIR |
                     LL_REMOVE_DIR | LL_REMOVE_FILE | LL_MAKE_CHAR | LL_MAKE_DIR |
                     LL_MAKE_REG | LL_MAKE_SOCK | LL_MAKE_FIFO | LL_MAKE_BLOCK |
                     LL_MAKE_SYM;
  if (abi >= 2) {
    handled |= LL_REFER;
  }
  if (abi >= 3) {
    handled |= LL_TRUNCATE;
  }
  int fd = (int)landlock_create(handled);
  if (fd < 0) {
    fail("create Landlock ruleset");
  }

  uint64_t read_exec = LL_READ_FILE | LL_READ_DIR | LL_EXECUTE;
  uint64_t read_only = LL_READ_FILE | LL_READ_DIR;
  const struct {
    const char *path;
    uint64_t access;
    int required;
  } rules[] = {
      {ANALYZER_PATH, LL_READ_FILE | LL_EXECUTE, 1},
      {"/usr/local/bin", read_exec, 0},
      {"/lib", read_exec, 0},
      {"/lib64", read_exec, 0},
      {"/usr/lib", read_only, 0},
      {"/usr/local/lib", read_only, 0},
      {"/usr/include", read_only, 0},
      {"/usr/local/include", read_only, 0},
      {"/etc/ld.so.cache", LL_READ_FILE, 0},
      {"/dev/null", LL_READ_FILE | LL_WRITE_FILE, 0},
      {"/dev/urandom", LL_READ_FILE, 0},
      {"/dev/random", LL_READ_FILE, 0},
      {"/work", read_only, 0},
  };
  for (size_t i = 0; i < sizeof(rules) / sizeof(rules[0]); i++) {
    if (allow_path(fd, rules[i].path, rules[i].access, rules[i].required) < 0) {
      fail(rules[i].path);
    }
  }
  /* Scratch is writable but never executable. */
  uint64_t scratch = LL_READ_FILE | LL_READ_DIR | LL_WRITE_FILE | LL_REMOVE_DIR |
                     LL_REMOVE_FILE | LL_MAKE_DIR | LL_MAKE_REG;
  if (abi >= 2) {
    scratch |= LL_REFER;
  }
  if (abi >= 3) {
    scratch |= LL_TRUNCATE;
  }
  if (allow_path(fd, "/tmp", scratch, 0) < 0) {
    fail("/tmp");
  }

  if (syscall(SYS_landlock_restrict_self, fd, 0) != 0) {
    fail("restrict Landlock");
  }
  close(fd);
}

static void allow_syscall(int nr) {
  emit(BPF_JMP | BPF_JEQ | BPF_K, 0, 1, (uint32_t)nr);
  emit(BPF_RET | BPF_K, 0, 0, SECCOMP_RET_ALLOW);
}

static void apply_seccomp(void) {
  emit(BPF_LD | BPF_W | BPF_ABS, 0, 0, 4); /* seccomp_data.arch */
  emit(BPF_JMP | BPF_JEQ | BPF_K, 1, 0, AUDIT_ARCH_NATIVE);
  emit(BPF_RET | BPF_K, 0, 0, SECCOMP_RET_KILL_PROCESS);
  emit(BPF_LD | BPF_W | BPF_ABS, 0, 0, 0); /* seccomp_data.nr */

  static const int allowed[] = {
      SYS_read, SYS_write, SYS_close, SYS_lseek, SYS_pread64, SYS_pwrite64,
      SYS_readv, SYS_writev, SYS_mmap, SYS_mprotect, SYS_munmap, SYS_brk,
      SYS_rt_sigaction, SYS_rt_sigprocmask, SYS_rt_sigreturn, SYS_ioctl,
      SYS_faccessat, SYS_faccessat2, SYS_openat, SYS_openat2,
      SYS_readlinkat, SYS_newfstatat, SYS_fstat, SYS_statx,
      SYS_getdents64, SYS_getcwd, SYS_chdir, SYS_fchdir, SYS_dup,
      SYS_dup3, SYS_fcntl, SYS_ppoll, SYS_pselect6,
      SYS_epoll_create1, SYS_epoll_ctl, SYS_epoll_pwait,
      SYS_futex, SYS_sched_yield, SYS_sched_getaffinity, SYS_getpid,
      SYS_gettid, SYS_getppid, SYS_getuid, SYS_geteuid, SYS_getgid,
      SYS_getegid, SYS_tgkill, SYS_set_robust_list, SYS_rseq, SYS_getrandom,
      SYS_clock_gettime, SYS_clock_nanosleep, SYS_nanosleep,
      SYS_restart_syscall, SYS_madvise, SYS_mincore, SYS_mremap, SYS_prlimit64,
      SYS_getrlimit, SYS_uname, SYS_sysinfo,
      SYS_set_tid_address, SYS_clone, SYS_clone3, SYS_execve, SYS_execveat,
      SYS_exit, SYS_exit_group,
#if defined(__x86_64__)
      SYS_access, SYS_readlink, SYS_dup2, SYS_poll, SYS_select, SYS_epoll_wait,
      SYS_arch_prctl,
#endif
  };
  for (size_t i = 0; i < sizeof(allowed) / sizeof(allowed[0]); i++) {
    allow_syscall(allowed[i]);
  }
  emit(BPF_RET | BPF_K, 0, 0, SECCOMP_RET_ERRNO | EPERM);

  struct sock_fprog prog = {.len = (unsigned short)filter_len, .filter = filter};
  if (syscall(SYS_prctl, PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) != 0) {
    fail("set no_new_privs");
  }
  if (syscall(SYS_prctl, PR_SET_SECCOMP, SECCOMP_MODE_FILTER, &prog) != 0) {
    fail("install seccomp filter");
  }
}

static void close_inherited_fds(void) {
  if (syscall(SYS_close_range, 3, ~0U, 0) == 0) {
    return;
  }
  struct rlimit limit;
  if (getrlimit(RLIMIT_NOFILE, &limit) != 0) {
    _exit(70);
  }
  long max = limit.rlim_cur > 65536 ? 65536 : (long)limit.rlim_cur;
  for (long fd = 3; fd < max; fd++) {
    close((int)fd);
  }
}

static void apply_limits(void) {
  struct rlimit limit;
  limit.rlim_cur = 10;
  limit.rlim_max = 10;
  if (setrlimit(RLIMIT_CPU, &limit) != 0) {
    fail("RLIMIT_CPU");
  }
  limit.rlim_cur = 512ULL << 20;
  limit.rlim_max = 512ULL << 20;
  if (setrlimit(RLIMIT_AS, &limit) != 0) {
    fail("RLIMIT_AS");
  }
  limit.rlim_cur = 8ULL << 20;
  limit.rlim_max = 8ULL << 20;
  if (setrlimit(RLIMIT_STACK, &limit) != 0) {
    fail("RLIMIT_STACK");
  }
  limit.rlim_cur = 64;
  limit.rlim_max = 64;
  if (setrlimit(RLIMIT_NOFILE, &limit) != 0) {
    fail("RLIMIT_NOFILE");
  }
  limit.rlim_cur = 256;
  limit.rlim_max = 256;
  if (setrlimit(RLIMIT_NPROC, &limit) != 0) {
    fail("RLIMIT_NPROC");
  }
  limit.rlim_cur = 16ULL << 20;
  limit.rlim_max = 16ULL << 20;
  if (setrlimit(RLIMIT_FSIZE, &limit) != 0) {
    fail("RLIMIT_FSIZE");
  }
  limit.rlim_cur = 0;
  limit.rlim_max = 0;
  if (setrlimit(RLIMIT_CORE, &limit) != 0) {
    fail("RLIMIT_CORE");
  }
}

static void rebuild_environment(void) {
  if (clearenv() != 0) {
    fail("clear environment");
  }
  if (setenv("PATH", "/usr/local/bin:/usr/bin:/bin", 1) != 0 ||
      setenv("LANG", "C", 1) != 0 ||
      setenv("LC_ALL", "C", 1) != 0 ||
      setenv("TMPDIR", "/tmp", 1) != 0) {
    fail("rebuild environment");
  }
}

int main(int argc, char **argv) {
  if (argc == 2 && strcmp(argv[1], "--check") == 0) {
    long abi = landlock_abi();
    if (abi < 1) {
      fprintf(stderr, "parser-launcher: Landlock unavailable: %s\n", strerror(errno));
      return 70;
    }
    apply_landlock();
    apply_seccomp();
    printf("parser-launcher: landlock ABI=%ld seccomp=installed\n", abi);
    return 0;
  }
  if (argc < 2) {
    fprintf(stderr, "usage: parser-launcher <source> [compiler args...]\n");
    return 64;
  }
  struct stat info;
  if (stat(argv[1], &info) != 0 || !S_ISREG(info.st_mode)) {
    fprintf(stderr, "parser-launcher: source is not a regular file\n");
    return 65;
  }
  if (syscall(SYS_prctl, PR_SET_PDEATHSIG, SIGKILL, 0, 0, 0) != 0) {
    fail("parent death signal");
  }
  if (syscall(SYS_prctl, PR_SET_DUMPABLE, 0, 0, 0, 0) != 0) {
    fail("clear dumpable");
  }
  apply_limits();
  rebuild_environment();
  close_inherited_fds();
  apply_landlock();
  apply_seccomp();

  argv[0] = (char *)ANALYZER_PATH;
  execv(ANALYZER_PATH, argv);
  fail("exec analyzer");
  return 71;
}
