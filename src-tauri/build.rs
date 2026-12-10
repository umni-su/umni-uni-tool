use std::path::Path;

fn main() {
    // Cargo does not track the frontend directory by default. Without these
    // lines a rebuilt APK/EXE can keep the assets from the previous build, so
    // an update may open with "asset not found: index.html".
    println!("cargo:rerun-if-changed=../dist");
    println!("cargo:rerun-if-changed=../package.json");

    if !Path::new("../dist/index.html").exists() {
        panic!("frontend build is missing: expected ../dist/index.html; run `npm run build` first");
    }

    tauri_build::build()
}
