#import <CoreGraphics/CoreGraphics.h>
#import <Foundation/Foundation.h>

#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <spawn.h>
#include <stdio.h>
#include <sys/wait.h>
#include <unistd.h>

static volatile sig_atomic_t interrupted;

static void interrupt(int sig) {
    (void)sig;
    interrupted = 1;
}

static int unverified(const char *message) {
    fprintf(stderr, "UNVERIFIED: %s\n", message);
    return 1;
}

static NSArray *onScreenWindows(void) {
    return CFBridgingRelease(CGWindowListCopyWindowInfo(
        kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements, kCGNullWindowID));
}

static BOOL hasOwnedWindow(NSArray *windows, pid_t pid) {
    for (NSDictionary *window in windows) {
        NSNumber *owner = window[(__bridge NSString *)kCGWindowOwnerPID];
        NSNumber *layer = window[(__bridge NSString *)kCGWindowLayer];
        NSNumber *alpha = window[(__bridge NSString *)kCGWindowAlpha];
        NSDictionary *bounds = window[(__bridge NSString *)kCGWindowBounds];
        CGRect frame;
        if (owner && owner.intValue == pid && layer && layer.intValue == 0 &&
            alpha.doubleValue > 0 && bounds &&
            CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)bounds, &frame) &&
            frame.size.width >= 100 && frame.size.height >= 100) {
            return YES;
        }
    }
    return NO;
}

static pid_t pollChild(pid_t pid) {
    pid_t result;
    do {
        result = waitpid(pid, NULL, WNOHANG);
    } while (result == -1 && errno == EINTR);
    return result;
}

static BOOL stopChild(pid_t pid) {
    const int signals[] = { SIGTERM, SIGKILL };
    for (size_t i = 0; i < sizeof(signals) / sizeof(signals[0]); i++) {
        pid_t status = pollChild(pid);
        if (status != 0) {
            return status == pid;
        }
        // This PID still belongs to our unreaped child.
        if (kill(pid, signals[i]) != 0 && errno != ESRCH) {
            return NO;
        }
        for (int attempt = 0; attempt < 15; attempt++) {
            status = pollChild(pid);
            if (status != 0) {
                return status == pid;
            }
            [NSThread sleepForTimeInterval:0.1];
        }
    }
    return NO;
}

int main(int argc, char **argv) {
    @autoreleasepool {
        if (argc != 3 || argv[1][0] != '/' ||
            signal(SIGCHLD, SIG_DFL) == SIG_ERR ||
            signal(SIGINT, interrupt) == SIG_ERR || signal(SIGTERM, interrupt) == SIG_ERR) {
            return unverified("could not prepare the native smoke check");
        }

        NSDictionary *session = CFBridgingRelease(CGSessionCopyCurrentDictionary());
        NSNumber *user = session[(__bridge NSString *)kCGSessionUserIDKey];
        if (!user || user.unsignedIntValue != geteuid() ||
            ![session[(__bridge NSString *)kCGSessionOnConsoleKey] boolValue] ||
            ![session[(__bridge NSString *)kCGSessionLoginDoneKey] boolValue] ||
            !onScreenWindows()) {
            return unverified("an inspectable logged-in GUI session is unavailable");
        }

        if (chdir(argv[2]) != 0 || interrupted) {
            return unverified("could not prepare the isolated working directory");
        }
        __attribute__((objc_precise_lifetime)) NSString *home =
            [NSString stringWithFormat:@"HOME=%s/home", argv[2]];
        __attribute__((objc_precise_lifetime)) NSString *temp =
            [NSString stringWithFormat:@"TMPDIR=%s/tmp", argv[2]];
        char *const environment[] = {
            (char *)home.fileSystemRepresentation, (char *)temp.fileSystemRepresentation,
            "PATH=/usr/bin:/bin:/usr/sbin:/sbin", "SHELL=/usr/bin/false", NULL
        };
        char *const arguments[] = { argv[1], NULL };
        posix_spawn_file_actions_t actions;
        if (posix_spawn_file_actions_init(&actions) != 0) {
            return unverified("could not prepare child process I/O");
        }
        int result = posix_spawn_file_actions_addopen(&actions, STDIN_FILENO, "/dev/null", O_RDONLY, 0);
        for (int fd = STDOUT_FILENO; fd <= STDERR_FILENO && result == 0; fd++) {
            result = posix_spawn_file_actions_addopen(&actions, fd, "/dev/null", O_WRONLY, 0);
        }
        pid_t pid;
        if (result == 0) {
            result = posix_spawn(&pid, argv[1], &actions, NULL, arguments, environment);
        }
        posix_spawn_file_actions_destroy(&actions);
        if (result != 0) {
            return unverified("could not start the packaged executable");
        }

        const NSTimeInterval deadline = NSProcessInfo.processInfo.systemUptime + 40;
        int visibleSamples = 0;
        const char *failure = "no owned on-screen native window was confirmed";
        while (!interrupted && NSProcessInfo.processInfo.systemUptime < deadline) {
            @autoreleasepool {
                if (pollChild(pid) != 0) {
                    return unverified("the packaged process exited before a window was confirmed");
                }
                NSArray *windows = onScreenWindows();
                if (!windows) {
                    failure = "window metadata is unavailable in this GUI session";
                    break;
                }
                visibleSamples = hasOwnedWindow(windows, pid) ? visibleSamples + 1 : 0;
                if (visibleSamples == 2) {
                    break;
                }
                [NSThread sleepForTimeInterval:0.25];
            }
        }
        if (!stopChild(pid)) {
            return unverified("could not confirm cleanup of the owned child process");
        }
        if (interrupted || visibleSamples < 2) {
            return unverified(failure);
        }
        puts("Observed an on-screen native window owned by the packaged SideX process.");
        return 0;
    }
}
