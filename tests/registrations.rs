use app::models::User;
use laravel::testing::prelude::*;

#[laravel::test]
async fn guests_can_register(app: Application) {
    app.post("/register")
        .form([
            ("name", "Taylor"),
            ("email", "Taylor@Example.com"),
            ("password", "secret-password"),
            ("password_confirmation", "secret-password"),
        ])
        .await
        .assert_redirect_to("/")
        .assert_authenticated();

    app.assert_database_has("users", json!({ "name": "Taylor", "email": "taylor@example.com" }))
        .await;
}

#[laravel::test]
async fn registration_needs_a_confirmed_password_and_a_fresh_email(app: Application) -> laravel::Result<()> {
    let existing = User::factory().create().await?;

    app.post("/register")
        .from("/register")
        .form([
            ("name", "Taylor"),
            ("email", existing.email.as_str()),
            ("password", "secret-password"),
            ("password_confirmation", "something-else"),
        ])
        .await
        .assert_redirect_back_with_errors(&["email", "password"])
        .assert_guest();

    Ok(())
}

#[laravel::test]
async fn signed_in_users_are_sent_home_from_the_registration_page(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.get("/register").acting_as(&user).await.assert_redirect_to("/");

    Ok(())
}
