//! API error envelope shared by every handler.

use axum::http::{header, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::{json, Value};

#[derive(Debug)]
pub enum ApiError {
    Status(StatusCode, &'static str),
    Conflict {
        revision: u64,
        updated_at: Option<i64>,
        data: Value,
    },
    CustomJson(StatusCode, Value),
}

impl ApiError {
    pub fn status(status: StatusCode, code: &'static str) -> Self {
        Self::Status(status, code)
    }

    pub fn bad_request() -> Self {
        Self::Status(StatusCode::BAD_REQUEST, "invalid_request")
    }

    pub fn unauthorized() -> Self {
        Self::Status(StatusCode::UNAUTHORIZED, "unauthorized")
    }

    pub fn internal() -> Self {
        Self::Status(StatusCode::INTERNAL_SERVER_ERROR, "internal")
    }

    pub fn custom(status: StatusCode, body: Value) -> Self {
        Self::CustomJson(status, body)
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, body) = match self {
            ApiError::Status(status, code) => (status, json!({ "error": code })),
            ApiError::Conflict {
                revision,
                updated_at,
                data,
            } => (
                StatusCode::CONFLICT,
                json!({
                    "error": "conflict",
                    "revision": revision,
                    "updatedAt": updated_at,
                    "data": data,
                }),
            ),
            ApiError::CustomJson(status, body) => (status, body),
        };
        let mut response = (status, Json(body)).into_response();
        response.headers_mut().insert(
            header::CACHE_CONTROL,
            HeaderValue::from_static("no-store"),
        );
        response
    }
}
