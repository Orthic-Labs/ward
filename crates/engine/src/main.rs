//! The engine executable: see `rightpass_engine`.

fn main() {
    rightpass_engine::run(std::env::args().skip(1).collect());
}
