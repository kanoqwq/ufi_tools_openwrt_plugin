/*
 * Minimal zero-dependency Android NDK liblog.so shim for running Android ARM64
 * Bionic executables inside ufi-vroot on OpenWrt.
 *
 * Exports the standard NDK API 21+ __android_log_* symbols with SONAME=liblog.so
 * and zero DT_NEEDED dependencies (works seamlessly under AOSP Bionic linker64).
 */

#include <stdarg.h>
#include <stddef.h>

static inline long sys_write(int fd, const void *buf, size_t len) {
    register long x0 __asm__("x0") = fd;
    register long x1 __asm__("x1") = (long)buf;
    register long x2 __asm__("x2") = (long)len;
    register long x8 __asm__("x8") = 64; /* __NR_write on aarch64 */
    __asm__ volatile("svc #0" : "+r"(x0) : "r"(x1), "r"(x2), "r"(x8) : "memory");
    return x0;
}

static size_t c_strlen(const char *s) {
    size_t n = 0;
    if (!s) return 0;
    while (s[n]) n++;
    return n;
}

int __android_log_write(int prio, const char *tag, const char *text) {
    (void)prio;
    (void)tag;
    if (!text) return 0;
    size_t len = c_strlen(text);
    if (len > 0) {
        (void)sys_write(2, text, len);
        if (text[len - 1] != '\n')
            (void)sys_write(2, "\n", 1);
    }
    return (int)len;
}

int __android_log_buf_write(int bufID, int prio, const char *tag, const char *text) {
    (void)bufID;
    return __android_log_write(prio, tag, text);
}

int __android_log_vprint(int prio, const char *tag, const char *fmt, va_list ap) {
    (void)ap;
    return __android_log_write(prio, tag, fmt ? fmt : "");
}

int __android_log_print(int prio, const char *tag, const char *fmt, ...) {
    va_list ap;
    va_start(ap, fmt);
    int r = __android_log_vprint(prio, tag, fmt, ap);
    va_end(ap);
    return r;
}

int __android_log_buf_print(int bufID, int prio, const char *tag, const char *fmt, ...) {
    (void)bufID;
    va_list ap;
    va_start(ap, fmt);
    int r = __android_log_vprint(prio, tag, fmt, ap);
    va_end(ap);
    return r;
}

void __android_log_assert(const char *cond, const char *tag, const char *fmt, ...) {
    if (cond) (void)__android_log_write(7, tag, cond);
    if (fmt) (void)__android_log_write(7, tag, fmt);
    register long x0 __asm__("x0") = 134;
    register long x8 __asm__("x8") = 94; /* __NR_exit_group */
    __asm__ volatile("svc #0" : : "r"(x0), "r"(x8));
    for (;;) {}
}

int __android_log_is_loggable(int prio, const char *tag, int default_prio) {
    (void)tag;
    return prio >= default_prio ? 1 : 0;
}

int __android_log_is_loggable_len(int prio, const char *tag, size_t len, int default_prio) {
    (void)tag;
    (void)len;
    return prio >= default_prio ? 1 : 0;
}

void __android_log_set_minimum_priority(int prio) { (void)prio; }
int __android_log_get_minimum_priority(void) { return 4; }
void __android_log_set_default_tag(const char *tag) { (void)tag; }
