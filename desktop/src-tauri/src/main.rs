#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod extensions;
mod terminal;

fn main() {
    terminal::run();
}
