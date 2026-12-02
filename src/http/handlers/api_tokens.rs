use laravel::inertia;
use laravel::model::create;
use laravel::prelude::*;

use crate::models::{ApiToken, ApiTokenPolicy, User};

#[laravel::input]
#[validate(authenticated)]
pub struct NewApiToken {
    #[validate(required, max_length(100))]
    name: String,
}

/// Make a token for an AI tool. The plain token is flashed once and never stored.
pub async fn store(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<NewApiToken>,
) -> laravel::Result<Redirect> {
    let plain = ApiToken::generate();

    create!(ApiToken {
        user: &user,
        name: &input.name,
        token_hash: ApiToken::hash(&plain),
    })
    .await?;

    inertia::flash("token", plain)?;

    Ok(Redirect::back())
}

pub async fn destroy(
    Authenticated(user): Authenticated<User>,
    api_token: ApiToken,
) -> laravel::Result<Redirect> {
    laravel::abort_unless(user.can(ApiTokenPolicy::delete, &api_token).await?, 404)?;

    api_token.delete().await?;

    Ok(Redirect::back().with("status", "Token revoked."))
}
