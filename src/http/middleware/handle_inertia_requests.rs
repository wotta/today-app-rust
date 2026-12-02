use laravel::auth::MustVerifyEmail;
use laravel::inertia::{self, Props, props};
use laravel::prelude::*;
use serde_json::json;

use crate::models::User;

pub struct HandleInertiaRequests;

impl inertia::Middleware for HandleInertiaRequests {
    async fn share(&self, request: &Request) -> laravel::Result<Props> {
        let user: Option<User> = request.user().await?;

        Ok(props! {
            status => request.session().ok().and_then(|session| session.get::<String>("status")),
            auth => json!({
                "user": user.map(|user| json!({
                    "id": user.id,
                    "name": user.name,
                    "email": user.email,
                    "verified": user.has_verified_email(),
                })),
            }),
        })
    }

    /// Encrypted history needs Web Crypto, which browsers only offer over HTTPS (and on localhost).
    fn configure(&self, config: inertia::Config) -> inertia::Config {
        config.encrypt_history(laravel::config().app.url.starts_with("https://"))
    }

    fn error_page(&self) -> Option<&str> {
        Some("Error")
    }
}
