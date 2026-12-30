

class Logger:
    # Log level codes
    LOGLVL_DEBUG = 0x0
    LOGLVL_INFO = 0x1
    LOGLVL_WARN = 0x2
    LOGLVL_ERROR = 0x3

    # ANSI escape codes
    RED = "\033[38;5;167m"
    GREEN = "\033[32m"
    YELLOW = "\033[33m"
    BLUE = "\033[34m"
    RESET = "\033[0m"

    def __init__(self, level: int = LOGLVL_INFO):
        self.level = level

    def debug(self, *text):
        if self.level <= self.LOGLVL_DEBUG:
            for m in text:
                print('[green_eyes DEBUG]', m)

    def info(self, *text):
        if self.level <= self.LOGLVL_INFO:
            for m in text:
                print('[green_eyes INFO]', m)

    def warn(self, *text):
        if self.level <= self.LOGLVL_ERROR:
            for m in text:
                print(f"{self.YELLOW}[green_eyes WARNING] {m}{self.RESET}")

    def error(self, *text):
        if self.level <= self.LOGLVL_ERROR:
            for m in text:
                print(f"{self.RED}[green_eyes ERROR] {m}{self.RESET}")


log = Logger()


def set_log_level(level: int):
    log.level = level


__all__ = [log, set_log_level]
