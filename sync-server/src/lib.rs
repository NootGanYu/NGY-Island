//! Self-hosted todo sync service for NGY Island.

pub mod auth;
pub mod config;
pub mod db;
pub mod dianguanjia;
pub mod error;
pub mod handlers;
pub mod mobile;

use std::sync::Arc;

use axum::extract::DefaultBodyLimit;
use axum::middleware;
use axum::routing::{get, post};
use axum::Router;
use tokio::sync::Semaphore;

use auth::PasswordService;
use config::{Config, DianguanjiaConfig, MobileConfig};
use db::Db;
use dianguanjia::hub::DianguanjiaHub;
use error::ApiError;
use mobile::MobileRateLimiter;

pub const MAX_DATA_BYTES: usize = 4 * 1024 * 1024;
pub const MAX_BODY_BYTES: usize = MAX_DATA_BYTES + 64 * 1024;
pub const MAX_AUTH_BODY_BYTES: usize = 64 * 1024;

pub struct AppState {
    pub db: Db,
    pub passwords: Arc<PasswordService>,
    pub hash_slots: Arc<Semaphore>,
    pub registration_code: Option<String>,
    pub session_ttl_ms: i64,
    pub dummy_hash: String,
    pub mobile: MobileConfig,
    pub mobile_limiter: Arc<MobileRateLimiter>,
    pub dianguanjia: DianguanjiaConfig,
    pub dianguanjia_hub: Arc<DianguanjiaHub>,
}

impl AppState {
    pub fn new(config: &Config) -> Result<Self, ApiError> {
        let db = Db::open(&config.db_path)?;
        let passwords = Arc::new(PasswordService::new(config.password_strength));
        let dummy_hash = passwords.hash("ngy-island-sync-dummy-password")?;
        Ok(Self {
            db,
            passwords,
            hash_slots: Arc::new(Semaphore::new(2)),
            registration_code: config.registration_code.clone(),
            session_ttl_ms: config.session_ttl_ms,
            dummy_hash,
            mobile: config.mobile.clone(),
            mobile_limiter: Arc::new(MobileRateLimiter::new()),
            dianguanjia: config.dianguanjia.clone(),
            dianguanjia_hub: Arc::new(DianguanjiaHub::new()),
        })
    }
}

pub fn build_app(config: &Config) -> Result<Router, ApiError> {
    let state = Arc::new(AppState::new(config)?);
    let auth = Router::new()
        .route("/api/v1/auth/register", post(handlers::register))
        .route("/api/v1/auth/login", post(handlers::login))
        .route("/api/v1/auth/logout", post(handlers::logout))
        .route("/api/v1/auth/me", get(handlers::me))
        .layer(DefaultBodyLimit::max(MAX_AUTH_BODY_BYTES));
    let app = Router::new()
        .route("/health", get(handlers::health))
        .route("/api/v1/sync", get(handlers::get_sync).put(handlers::put_sync))
        .merge(auth)
        .merge(mobile::desktop_routes())
        .merge(mobile::public_routes())
        .merge(mobile::authed_routes())
        .merge(dianguanjia::internal_routes())
        .merge(dianguanjia::desktop_routes())
        .fallback(handlers::not_found)
        .layer(DefaultBodyLimit::max(MAX_BODY_BYTES))
        .layer(middleware::from_fn(handlers::no_store))
        .with_state(state);
    Ok(app)
}
