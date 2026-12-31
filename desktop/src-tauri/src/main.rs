#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod extensions;
mod terminal;

fn main() {
    if !extensions::cli::handle() {
        terminal::run();
    }
}
