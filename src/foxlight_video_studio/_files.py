"""Link-safe, owner-checked binary file helpers across POSIX and Windows."""

import ctypes
import os
import stat
import sys
from pathlib import Path

from skulk_capability_sdk.storage import open_private_create


class NotRegularOwnedFileError(OSError):
    """Opened path is not a regular file owned by the current user."""


if sys.platform == "win32":
    import ctypes.wintypes as wt

    from skulk_capability_sdk._windows_platform import this_account_sid

    _kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    _advapi32 = ctypes.WinDLL("advapi32", use_last_error=True)

    _GENERIC_READ = 0x80000000
    _FILE_SHARE_ALL = 0x00000001 | 0x00000002 | 0x00000004
    _OPEN_EXISTING = 3
    _FILE_FLAG_OPEN_REPARSE_POINT = 0x00200000
    _FILE_TYPE_DISK = 0x0001
    _SE_FILE_OBJECT = 1
    _OWNER_SECURITY_INFORMATION = 0x00000001
    _INVALID_HANDLE = ctypes.c_void_p(-1).value

    _kernel32.CreateFileW.argtypes = [
        wt.LPCWSTR,
        wt.DWORD,
        wt.DWORD,
        wt.LPVOID,
        wt.DWORD,
        wt.DWORD,
        wt.HANDLE,
    ]
    _kernel32.CreateFileW.restype = wt.HANDLE
    _kernel32.GetFileType.argtypes = [wt.HANDLE]
    _kernel32.GetFileType.restype = wt.DWORD
    _kernel32.CloseHandle.argtypes = [wt.HANDLE]
    _kernel32.CloseHandle.restype = wt.BOOL
    _kernel32.LocalFree.argtypes = [wt.HLOCAL]
    _kernel32.LocalFree.restype = wt.HLOCAL

    _advapi32.GetSecurityInfo.argtypes = [
        wt.HANDLE,
        ctypes.c_int,
        wt.DWORD,
        ctypes.POINTER(wt.LPVOID),
        ctypes.POINTER(wt.LPVOID),
        ctypes.POINTER(wt.LPVOID),
        ctypes.POINTER(wt.LPVOID),
        ctypes.POINTER(wt.LPVOID),
    ]
    _advapi32.GetSecurityInfo.restype = wt.DWORD
    _advapi32.ConvertSidToStringSidW.argtypes = [
        wt.LPVOID,
        ctypes.POINTER(wt.LPWSTR),
    ]
    _advapi32.ConvertSidToStringSidW.restype = wt.BOOL

    def _handle_owned_by_current_user(handle: int) -> bool:
        owner_sid = wt.LPVOID()
        sd = wt.LPVOID()
        rc = _advapi32.GetSecurityInfo(
            handle,
            _SE_FILE_OBJECT,
            _OWNER_SECURITY_INFORMATION,
            ctypes.byref(owner_sid),
            None,
            None,
            None,
            ctypes.byref(sd),
        )
        if rc != 0:
            return False
        try:
            if not sd.value or not owner_sid.value:
                return False
            text_ptr = wt.LPWSTR()
            if not _advapi32.ConvertSidToStringSidW(
                owner_sid.value, ctypes.byref(text_ptr)
            ):
                return False
            try:
                owner_text = text_ptr.value
            finally:
                _kernel32.LocalFree(ctypes.cast(text_ptr, wt.HLOCAL))
            return owner_text == this_account_sid()
        finally:
            if sd.value:
                _kernel32.LocalFree(sd.value)


def open_regular_read(
    path: Path, *, check_owner: bool = True
) -> tuple[int, os.stat_result]:
    """Open a regular non-symlink disk file in binary read mode."""
    if sys.platform == "win32":
        import msvcrt

        handle = _kernel32.CreateFileW(
            str(path),
            _GENERIC_READ,
            _FILE_SHARE_ALL,
            None,
            _OPEN_EXISTING,
            _FILE_FLAG_OPEN_REPARSE_POINT,
            None,
        )
        if handle is None or handle == _INVALID_HANDLE:
            raise ctypes.WinError(ctypes.get_last_error())
        try:
            if _kernel32.GetFileType(handle) != _FILE_TYPE_DISK:
                raise NotRegularOwnedFileError("not a regular disk file")
            if check_owner and not _handle_owned_by_current_user(handle):
                raise NotRegularOwnedFileError("not owned by this user")
            descriptor = msvcrt.open_osfhandle(handle, os.O_RDONLY | os.O_BINARY)
        except BaseException:
            _kernel32.CloseHandle(handle)
            raise
        try:
            info = os.fstat(descriptor)
            if (
                not stat.S_ISREG(info.st_mode)
                or (info.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT) != 0
            ):
                raise NotRegularOwnedFileError("not a regular file")
            return descriptor, info
        except BaseException:
            os.close(descriptor)
            raise

    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        info = os.fstat(descriptor)
        if not stat.S_ISREG(info.st_mode) or (
            check_owner and info.st_uid != os.getuid()
        ):
            raise NotRegularOwnedFileError("not this user's regular file")
        return descriptor, info
    except BaseException:
        os.close(descriptor)
        raise


def is_owned_regular_stat(path: Path, info: os.stat_result) -> bool:
    """Whether a non-followed stat result belongs to this user's regular file."""
    if sys.platform == "win32":
        if (
            not stat.S_ISREG(info.st_mode)
            or (info.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT) != 0
        ):
            return False
        try:
            descriptor, _ = open_regular_read(path, check_owner=True)
        except OSError:
            return False
        os.close(descriptor)
        return True
    return stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid()


def create_private_exclusive(path: Path) -> int:
    """Create a new owner-only regular file in binary mode without following links."""
    if sys.platform == "win32":
        import msvcrt

        descriptor = open_private_create(path, exclusive=True)
        try:
            msvcrt.setmode(descriptor, os.O_BINARY)
        except BaseException:
            os.close(descriptor)
            raise
        return descriptor
    return os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)


def pread_bytes(descriptor: int, length: int, offset: int) -> bytes:
    """Read up to ``length`` bytes from ``offset`` on an unshared descriptor."""
    if sys.platform == "win32":
        os.lseek(descriptor, offset, os.SEEK_SET)
        return os.read(descriptor, length)
    return os.pread(descriptor, length, offset)
