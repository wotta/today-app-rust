use laravel::auth::RequestGuard;
use laravel::container::singleton;
use laravel::model::update;
use laravel::prelude::*;

use crate::models::{ApiToken, User};

/// Authenticates AI tools by the personal API token they send as `Authorization: Bearer`.
#[singleton]
pub struct ApiTokens;

impl RequestGuard for ApiTokens {
    type User = User;

    async fn user(&self, request: &Request) -> laravel::Result<Option<User>> {
        let Some(plain) = request.bearer_token() else {
            return Ok(None);
        };

        let Some(mut token) = ApiToken::first_where(ApiToken::token_hash.eq(ApiToken::hash(plain))).await? else {
            return Ok(None);
        };

        update!(token {
            last_used_at: laravel::now()
        })
        .quietly()
        .await?;

        User::find(token.user_id).await
    }
}
