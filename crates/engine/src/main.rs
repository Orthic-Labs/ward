//! The engine executable: see `ward_engine`.

fn main() {
    ward_engine::run(std::env::args().skip(1).collect());
}
