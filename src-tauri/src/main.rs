#[cfg(not(all(target_os = "macos", target_arch = "aarch64")))]
compile_error!("SideX supports only Apple Silicon macOS (aarch64-apple-darwin)");

fn main() {
    sidex_lib::run();
}
