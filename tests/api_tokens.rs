use app::models::{ApiToken, User};
use laravel::model::create;
use laravel::testing::prelude::*;

#[laravel::test]
async fn users_can_create_a_token_that_is_shown_once(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.post("/api-tokens")
        .acting_as(&user)
        .form([("name", "Claude Code")])
        .follow_redirects()
        .await
        .assert_ok();

    let token = ApiToken::first_where(ApiToken::user_id.eq(user.id)).await?.unwrap();
    assert_eq!(token.name, "Claude Code");
    assert_eq!(token.token_hash.len(), 64);

    app.get("/profile")
        .acting_as(&user)
        .await
        .assert_inertia()
        .has_count("tokens", 1)
        .missing("tokens.0.token_hash");

    Ok(())
}

#[laravel::test]
async fn users_can_revoke_only_their_own_tokens(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let mine = create!(ApiToken::factory() { user: &user }).await?;
    let theirs = ApiToken::factory().create().await?;

    app.delete(format!("/api-tokens/{}", theirs.id))
        .acting_as(&user)
        .await
        .assert_not_found();

    app.delete(format!("/api-tokens/{}", mine.id))
        .acting_as(&user)
        .await
        .assert_redirect();

    app.assert_model_missing(&mine).await;
    app.assert_model_exists(&theirs).await;

    Ok(())
}
