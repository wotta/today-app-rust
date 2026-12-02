use laravel::auth::{Authenticate, RedirectIfAuthenticated};
use laravel::http::middleware::Throttle;
use laravel::prelude::*;

use crate::http::handlers::{
    api_tokens, days, email_verifications, other_sessions, password_resets, profile, profile_passwords, registrations,
    sessions, today, uploads,
};

pub fn routes(route: &mut Router) {
    route.get("/", today::show);

    route.middleware(RedirectIfAuthenticated).group(|route| {
        route.get("/login", sessions::create);
        route.post("/login", sessions::store);
        route.get("/register", registrations::create);
        route.post("/register", registrations::store);
        route.get("/forgot-password", password_resets::create);
        route.post("/forgot-password", password_resets::store);
        route.get("/reset-password/{token}", password_resets::edit);
        route.post("/reset-password", password_resets::update);
    });

    route.middleware(Authenticate).group(|route| {
        route.post("/logout", sessions::destroy);

        route.get("/days", days::index);
        route.post("/days", days::store);
        route.get("/days/events", days::events);
        route.get("/days/{date}", days::show);
        route.put("/days/{date}", days::update);
        route.post("/uploads", uploads::store);

        route.get("/profile", profile::edit);
        route.put("/profile", profile::update);
        route.delete("/profile", profile::destroy);
        route.put("/profile/password", profile_passwords::update);
        route.delete("/profile/sessions", other_sessions::destroy);
        route.post("/api-tokens", api_tokens::store);
        route.delete("/api-tokens/{api_token}", api_tokens::destroy);

        route.get("/verify-email", email_verifications::create);
        route
            .post("/verify-email", email_verifications::store)
            .middleware(Throttle::per_minute(6).bucket("verification-resend"));
        route
            .get("/verify-email/{id}/{hash}", email_verifications::show)
            .middleware(Throttle::per_minute(6).bucket("verification-verify"));
    });

    route.fallback(async || laravel::abort(404));
}
