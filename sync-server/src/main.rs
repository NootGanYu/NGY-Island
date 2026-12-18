//! Binary entry point: serve HTTP or run an online SQLite backup.

use std::env;
use std::path::PathBuf;
use std::process::ExitCode;

use ngy_sync_server::build_app;
use ngy_sync_server::config::Config;
use ngy_sync_server::db::backup_database;

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut signal) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            signal.recv().await;
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        () = ctrl_c => {}
        () = terminate => {}
    }
}

#[tokio::main]
async fn main() -> ExitCode {
    let config = Config::from_env();
    let mut args = env::args().skip(1);
    if let Some(command) = args.next() {
        if command == "backup" {
            let Some(destination) = args.next() else {
                eprintln!("usage: ngy-sync-server backup <destination>");
                return ExitCode::from(2);
            };
            let destination_path = PathBuf::from(&destination);
            return match backup_database(&config.db_path, &destination_path) {
                Ok(()) => {
                    println!("backup written: {destination}");
                    ExitCode::SUCCESS
                }
                Err(error) => {
                    eprintln!("backup failed: {error}");
                    ExitCode::FAILURE
                }
            };
        }
        eprintln!("unknown command: {command}");
        return ExitCode::from(2);
    }
    let app = match build_app(&config) {
        Ok(app) => app,
        Err(_) => {
            eprintln!("failed to initialize sync server state");
            return ExitCode::FAILURE;
        }
    };
    let listener = match tokio::net::TcpListener::bind(&config.bind).await {
        Ok(listener) => listener,
        Err(error) => {
            eprintln!("failed to bind {}: {error}", config.bind);
            return ExitCode::FAILURE;
        }
    };
    println!("ngy-sync-server listening on {}", config.bind);
    match axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
    {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("server error: {error}");
            ExitCode::FAILURE
        }
    }
}
