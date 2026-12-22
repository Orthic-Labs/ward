//! One state-changing command, from the engine's side. `qa-e2e/window/save.json` holds the request, the answer and the
//! refusal; the window's side of the same file is `qa-e2e/window/save.test.ts`. All values are synthetic.
use std::error::Error;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use rightkit_job_queue::{CommandSet, JobError};
use rightkit_password_vault::engine::{SecretKeyStore, VaultCommands};
use rightkit_password_vault::KdfParams;
use serde_json::{json, Value};
use zeroize::Zeroizing;

type Fallible<T> = Result<T, Box<dyn Error>>;

/// The device key, kept in memory: the OS credential store is never touched.
#[derive(Clone, Default)]
struct MemoryKey(Arc<Mutex<Option<Vec<u8>>>>);

impl SecretKeyStore for MemoryKey {
    fn load(&self) -> Result<Option<Zeroizing<Vec<u8>>>, String> {
        let key = self.0.lock().map_err(|e| e.to_string())?;
        Ok(key.clone().map(Zeroizing::new))
    }
    fn save(&self, key: &[u8]) -> Result<(), String> {
        *self.0.lock().map_err(|e| e.to_string())? = Some(key.to_vec());
        Ok(())
    }
}

/// A folder of this test's own, removed at the end.
struct Folder(PathBuf);

impl Drop for Folder {
    fn drop(&mut self) {
        match rightkit_fs::remove_tree(&self.0, &rightkit_fs::RemoveOptions::default()) {
            Ok(report) if report.retained == 0 => {}
            Ok(_) => eprintln!("{} was left behind", self.0.display()),
            Err(e) => eprintln!("{} was left behind: {e}", self.0.display()),
        }
    }
}

fn engine(file: &Path, key: &MemoryKey) -> VaultCommands {
    VaultCommands::new(
        file.to_path_buf(),
        KdfParams::minimum(),
        Box::new(key.clone()),
    )
}

fn call(engine: &VaultCommands, method: &str, params: &Value) -> Result<Value, JobError> {
    engine.call(method, params, false, &(Arc::new(|_| {}) as _))
}

fn at<'a>(value: &'a Value, path: &str) -> Fallible<&'a Value> {
    value
        .pointer(path)
        .ok_or_else(|| format!("nothing at {path}").into())
}

fn put(input: &mut Value, name: &str, value: Value) -> Fallible<()> {
    let fields = input.as_object_mut().ok_or("the input is not an object")?;
    fields.insert(name.to_string(), value);
    Ok(())
}

fn titles(engine: &VaultCommands) -> Fallible<Vec<String>> {
    let listed = call(engine, "vault.list", &json!({}))?;
    let items = at(&listed, "/items")?
        .as_array()
        .ok_or("no items in the list")?;
    Ok(items
        .iter()
        .filter_map(|i| i.get("title")?.as_str().map(str::to_string))
        .collect())
}

#[test]
fn the_windows_save_is_answered_and_a_failed_one_leaves_the_vault_readable() -> Fallible<()> {
    let shared: Value = serde_json::from_str(include_str!("../../../window/save.json"))?;
    let command = at(&shared, "/command")?.as_str().ok_or("no command")?;
    let folder =
        Folder(std::env::temp_dir().join(format!("rightpass-save-{}", std::process::id())));
    std::fs::create_dir(&folder.0)?;
    let file = folder.0.join("vault.rkpv");
    let key = MemoryKey::default();
    let password = json!({ "password": "synthetic master password" });

    let vault = engine(&file, &key);
    call(&vault, "vault.create", &password)?;
    let collections = call(&vault, "vault.collections", &json!({}))?;
    let mut input = at(&shared, "/input")?.clone();
    put(
        &mut input,
        "collection",
        at(&collections, "/collections/0/id")?.clone(),
    )?;

    let saved = call(&vault, command, &input)?;
    for (name, expected) in at(&shared, "/answer")?.as_object().ok_or("no answer")? {
        assert_eq!(saved.get(name), Some(expected), "the answer's `{name}`");
    }
    let id = json!({ "id": at(&saved, "/id")?, "field": "password" });
    let before = std::fs::read(&file)?;

    // A folder where the vault file belongs makes the write fail after its temporary file is written.
    let aside = folder.0.join("aside.rkpv");
    rightkit_fs::publish_file(&file, &aside)?;
    std::fs::create_dir(&file)?;
    put(&mut input, "title", json!("Never saved"))?;
    let refused = call(&vault, command, &input);
    std::fs::remove_dir(&file)?;
    rightkit_fs::publish_file(&aside, &file)?;

    let refused = refused.err().ok_or("the save did not fail")?;
    assert_eq!(&json!(refused.code), at(&shared, "/refusedCode")?);
    assert!(
        std::fs::read(&file)? == before,
        "a failed save changed the file"
    );
    assert_eq!(titles(&vault)?, ["Synthetic login"]);

    let reopened = engine(&file, &key);
    call(&reopened, "vault.unlock", &password)?;
    assert_eq!(titles(&reopened)?, ["Synthetic login"]);
    let read = call(&reopened, "vault.reveal", &id)?;
    assert!(
        at(&read, "/value")? == at(&shared, "/input/secrets/password")?,
        "the saved secret no longer reads back"
    );
    Ok(())
}
