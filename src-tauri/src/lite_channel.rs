//! How this copy of the Piteco Lite reached the computer.
//!
//! The same program is delivered in two ways on Windows: inside a Microsoft Store package (MSIX) and as the direct
//! installer. The Store updates its own packages, so a Store copy must never look for, download or run an installer.
//! Windows gives every packaged process an identity; asking for it needs no build flag and cannot be out of step with
//! the package the student really has.

/// `ERROR_INSUFFICIENT_BUFFER`: the process has a package name, and it does not fit in the empty buffer we passed.
#[cfg(windows)]
const HAS_PACKAGE_NAME: i32 = 122;

#[cfg(windows)]
#[link(name = "kernel32")]
extern "system" {
    fn GetCurrentPackageFullName(length: *mut u32, full_name: *mut u16) -> i32;
}

/// True when Windows runs this process from an installed package (the Microsoft Store copy).
#[cfg(windows)]
pub fn is_store_package() -> bool {
    let mut length = 0u32;
    // SAFETY: a zero length with a null buffer is the documented way to ask only for the size; nothing is written.
    let result = unsafe { GetCurrentPackageFullName(&mut length, std::ptr::null_mut()) };
    result == HAS_PACKAGE_NAME
}

#[cfg(not(windows))]
pub fn is_store_package() -> bool {
    false
}

/// "store" for the Microsoft Store copy, "direct" for the installer and the APK.
#[tauri::command]
pub fn lite_install_channel() -> &'static str {
    if is_store_package() {
        "store"
    } else {
        "direct"
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_program_outside_a_package_is_a_direct_copy() {
        assert!(!is_store_package());
        assert_eq!(lite_install_channel(), "direct");
    }
}
