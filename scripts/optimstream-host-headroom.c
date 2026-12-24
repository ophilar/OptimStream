/* One-shot Windows hardware-probe helper. No monitor, sampling loop, or threshold. */
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <psapi.h>
#include <stdio.h>
int main(void) {
    PERFORMANCE_INFORMATION p = {0};
    p.cb = sizeof(p);
    if (!GetPerformanceInfo(&p, sizeof(p)) || p.CommitTotal > p.CommitLimit || !p.PageSize) return 1;
    unsigned long long commit = (unsigned long long)(p.CommitLimit - p.CommitTotal) * p.PageSize;
    unsigned long long physical = (unsigned long long)p.PhysicalAvailable * p.PageSize;
    printf("%llu,%llu\n", commit, physical);
    return 0;
}
