//! Synthetic items for the speed and memory run. Every title, user name, address and password is made here, at run time,
//! from a seed. The addresses use the reserved `.invalid` domain, so no item can point at a real site.
use std::time::{SystemTime, UNIX_EPOCH};

pub const COUNT: usize = 10_000;
const PASSWORD_LEN: usize = 24;
const ALPHABET: &[u8] = b"abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/// No `Debug`: a synthetic password must not be printed by a failure message.
pub struct SyntheticItem {
    pub title: String,
    pub username: String,
    pub url: String,
    pub password: String,
}

/// A seed from the clock. Odd, so the generator state never starts at zero.
pub fn fresh_seed() -> u64 {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(1, |d| d.as_nanos() as u64);
    nanos | 1
}

fn next(state: &mut u64) -> u64 {
    *state = state.wrapping_add(0x9E37_79B9_7F4A_7C15);
    let mut z = *state;
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^ (z >> 31)
}

fn password(state: &mut u64) -> String {
    (0..PASSWORD_LEN)
        .map(|_| {
            let index = (next(state) % ALPHABET.len() as u64) as usize;
            // Always in range: the index is taken modulo the alphabet's length.
            char::from(ALPHABET.get(index).copied().unwrap_or(b'a'))
        })
        .collect()
}

/// `count` items, numbered from zero, each with its own password drawn from `seed`.
pub fn items(count: usize, seed: u64) -> impl Iterator<Item = SyntheticItem> {
    let mut state = seed;
    (0..count).map(move |n| SyntheticItem {
        title: format!("Synthetic site {n:05}"),
        username: format!("tester-{n:05}"),
        url: format!("https://site-{n:05}.invalid"),
        password: password(&mut state),
    })
}
