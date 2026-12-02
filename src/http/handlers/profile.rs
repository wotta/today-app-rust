use laravel::auth::{Auth, EmailVerification};
use laravel::hash::Password;
use laravel::inertia::{self, Inertia, Page, props};
use laravel::model::update;
use laravel::prelude::*;

use crate::http::handlers::today;
use crate::models::{ApiToken, User};

#[laravel::input(fills = User)]
#[validate(authenticated)]
pub struct UpdateProfile {
    #[validate(required, max_length(255))]
    name: String,
    #[transform(lowercase)]
    #[validate(required, email, max_length(255), unique(User::email, ignore = user))]
    email: String,
}

#[laravel::input]
#[validate(authenticated)]
pub struct DeleteAccount {
    #[validate(required, current_password)]
    password: Password,
}

pub async fn edit(Authenticated(user): Authenticated<User>) -> laravel::Result<Page> {
    let tokens = user.api_tokens().order_by(ApiToken::created_at.desc()).get().await?;

    Ok(inertia::render(
        "Profile/Edit",
        props! { tokens, mcpUrl => format!("{}/mcp", laravel::config().app.url.trim_end_matches('/')) },
    ))
}

/// Save name and email. A new email address has to be verified again.
pub async fn update(
    Authenticated(mut user): Authenticated<User>,
    verification: EmailVerification<User>,
    Valid(input): Valid<UpdateProfile>,
) -> laravel::Result<Redirect> {
    let email_changed = input.email != user.email;

    update!(user { ..input }).await?;

    if email_changed {
        update!(user {
            email_verified_at: None::<laravel::time::Timestamp>
        })
        .await?;
        verification.send_link(&user).await?;
    }

    Ok(Redirect::back().with("status", "Profile saved."))
}

/// Delete the account and every day on it. The browser keeps its own copy of the days.
pub async fn destroy(
    auth: Auth<User>,
    Authenticated(user): Authenticated<User>,
    inertia: Inertia,
    Valid(_form): Valid<DeleteAccount>,
) -> laravel::Result<Redirect> {
    auth.logout().await?;
    user.delete().await?;

    inertia.clear_history();

    Ok(redirect!(today::show))
}
