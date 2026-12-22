//! Secret canaries for the leak journeys. A canary is made at run time from the clock, the process id and a counter, so no
//! literal secret exists in the source and no two runs share one. It is searched for in bytes (UTF-8 and UTF-16LE), and it
//! has no `Debug` or `Display`, so a failure message can name a file but never print the value.
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

static COUNTER: AtomicU64 = AtomicU64::new(0);

fn mix(mut x: u64) -> u64 {
    x = x.wrapping_add(0x9E37_79B9_7F4A_7C15);
    x = (x ^ (x >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    x = (x ^ (x >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    x ^ (x >> 31)
}

pub struct Canary {
    pub text: String,
    utf8: Vec<u8>,
    utf16: Vec<u8>,
}

impl Canary {
    /// A new synthetic secret. `label` names the surface it is typed into; it is not secret.
    pub fn new(label: &str) -> Self {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.as_nanos() as u64);
        let count = COUNTER.fetch_add(1, Ordering::Relaxed);
        let a = mix(nanos ^ u64::from(std::process::id()).rotate_left(32));
        let b = mix(a ^ count);
        let text = format!("rpqa-{label}-{a:016x}{b:016x}");
        let utf8 = text.as_bytes().to_vec();
        let utf16 = text.encode_utf16().flat_map(u16::to_le_bytes).collect();
        Self { text, utf8, utf16 }
    }

    /// A canary for text the test already holds, such as a Secret Key the engine answered with. The text is copied and
    /// never printed.
    pub fn from_text(text: &str) -> Self {
        let utf8 = text.as_bytes().to_vec();
        let utf16 = text.encode_utf16().flat_map(u16::to_le_bytes).collect();
        Self {
            text: text.to_owned(),
            utf8,
            utf16,
        }
    }

    /// True when the canary appears in `bytes`, as UTF-8 or as UTF-16LE.
    pub fn found_in(&self, bytes: &[u8]) -> bool {
        contains(bytes, &self.utf8) || contains(bytes, &self.utf16)
    }

    /// True when the canary appears in text that the window, the accessibility tree or a reply shows.
    pub fn text_in(&self, text: &str) -> bool {
        text.contains(self.text.as_str())
    }
}

fn contains(haystack: &[u8], needle: &[u8]) -> bool {
    !needle.is_empty() && haystack.windows(needle.len()).any(|w| w == needle)
}

#[derive(Debug, Default)]
pub struct Scan {
    pub files: usize,
    /// Symbolic links are not followed; a non-zero count means part of the tree was not searched.
    pub skipped_links: usize,
    /// Paths of files that contain the canary. Paths are not secret.
    pub hits: Vec<PathBuf>,
}

/// Search every file under `root` (or `root` itself when it is a file). A missing or unreadable entry is an error, never
/// a silent pass.
pub fn scan_tree(root: &Path, canary: &Canary) -> Result<Scan, String> {
    let mut scan = Scan::default();
    walk(root, canary, &mut scan)?;
    Ok(scan)
}

fn walk(path: &Path, canary: &Canary, scan: &mut Scan) -> Result<(), String> {
    let meta = std::fs::symlink_metadata(path)
        .map_err(|error| format!("stat {}: {error}", path.display()))?;
    if meta.file_type().is_symlink() {
        scan.skipped_links += 1;
        return Ok(());
    }
    if meta.is_dir() {
        let entries = std::fs::read_dir(path)
            .map_err(|error| format!("list {}: {error}", path.display()))?;
        for entry in entries {
            let entry = entry.map_err(|error| format!("list {}: {error}", path.display()))?;
            walk(&entry.path(), canary, scan)?;
        }
        return Ok(());
    }
    if meta.is_file() {
        let bytes =
            std::fs::read(path).map_err(|error| format!("read {}: {error}", path.display()))?;
        scan.files += 1;
        if canary.found_in(&bytes) {
            scan.hits.push(path.to_path_buf());
        }
    }
    Ok(())
}
