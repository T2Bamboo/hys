use super::*;

const HELP: &str = "Hys terminal
  hys [folder | ssh://user@host ...]
  hys preview OWNER/REPO [--name NAME] [--ref TAG_OR_SHA]
  hys plugin add OWNER/REPO [--name NAME] [--ref TAG_OR_SHA]
  hys plugin list [OWNER/REPO] | update [ID] | remove ID
  hys plugin enable ID | disable ID | use ID
  hys script add OWNER/REPO [--ref TAG_OR_SHA]
  hys theme add OWNER/REPO [--ref TAG_OR_SHA]
  hys script list | enable ID | disable ID | update [ID] | remove ID
  hys theme list | enable ID | disable ID | use ID | use default | update [ID] | remove ID
  hys sync [--locked]
  hys rollback
  hys migrate
  hys config path
Use local:NAME for a folder in extensions/local. Only install trusted JS.
ID is OWNER/REPO --name NAME or OWNER/REPO#NAME for a shared repository.";

fn run(args: &[String]) -> Result<()> {
    match args[0].as_str() {
        "--version" | "-V" => println!("Hys {}", env!("CARGO_PKG_VERSION")),
        "--help" | "-h" => println!("{HELP}"),
        "config" if args.len() == 2 && args[1] == "path" => {
            let root = directory()?;
            if !root.join("hys.json").exists() {
                store::read(&root)?;
            }
            println!("{}", root.join("hys.json").display())
        }
        _ => {
            let output = manager::execute(&directory()?, args, &github::Github::new()?)?;
            println!("{}", serde_json::to_string_pretty(&output).unwrap());
        }
    }
    Ok(())
}

pub fn handle() -> bool {
    let args: Vec<_> = std::env::args().skip(1).collect();
    if !matches!(
        args.first().map(String::as_str),
        Some(
            "script"
                | "plugin"
                | "preview"
                | "theme"
                | "sync"
                | "rollback"
                | "migrate"
                | "config"
                | "--version"
                | "-V"
                | "--help"
                | "-h"
        )
    ) {
        return false;
    }
    if let Err(error) = run(&args) {
        eprintln!("hys: {error}");
        std::process::exit(1);
    }
    true
}
