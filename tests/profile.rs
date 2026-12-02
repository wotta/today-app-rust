use app::models::{Day, User};
use laravel::model::create;
use laravel::testing::prelude::*;

#[laravel::test]
async fn guests_are_sent_to_log_in(app: Application) {
    app.get("/profile").await.assert_redirect_to("/login");
}

#[laravel::test]
async fn users_can_update_their_name_and_email(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.get("/profile")
        .acting_as(&user)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Profile/Edit");

    app.put("/profile")
        .acting_as(&user)
        .form([("name", "Renamed"), ("email", "Renamed@Example.com")])
        .await
        .assert_redirect();

    app.assert_database_has(
        "users",
        json!({ "id": user.id, "name": "Renamed", "email": "renamed@example.com" }),
    )
    .await;

    Ok(())
}

#[laravel::test]
async fn the_email_must_stay_unique_except_for_their_own(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let other = User::factory().create().await?;

    app.put("/profile")
        .acting_as(&user)
        .from("/profile")
        .form([("name", &user.name), ("email", &user.email)])
        .await
        .assert_redirect_back_without_errors();

    app.put("/profile")
        .acting_as(&user)
        .from("/profile")
        .form([("name", &user.name), ("email", &other.email)])
        .await
        .assert_redirect_back_with_errors(&["email"]);

    Ok(())
}

#[laravel::test]
async fn users_can_change_their_password(app: Application) -> laravel::Result<()> {
    let user = create!(User::factory() { password: "old-password" }).await?;

    app.put("/profile/password")
        .acting_as(&user)
        .from("/profile")
        .form([
            ("current_password", "wrong"),
            ("password", "new-password-123"),
            ("password_confirmation", "new-password-123"),
        ])
        .await
        .assert_redirect_back_with_errors(&["current_password"]);

    app.put("/profile/password")
        .acting_as(&user)
        .from("/profile")
        .form([
            ("current_password", "old-password"),
            ("password", "new-password-123"),
            ("password_confirmation", "new-password-123"),
        ])
        .await
        .assert_redirect_back_without_errors();

    app.post("/login")
        .form([("email", user.email.as_str()), ("password", "new-password-123")])
        .await
        .assert_authenticated_as(&user);

    Ok(())
}

#[laravel::test]
async fn users_can_sign_out_their_other_devices(app: Application) -> laravel::Result<()> {
    let user = create!(User::factory() { password: "the-password" }).await?;

    app.delete("/profile/sessions")
        .acting_as(&user)
        .from("/profile")
        .form([("password", "the-password")])
        .await
        .assert_redirect_back_without_errors();

    Ok(())
}

#[laravel::test]
async fn users_can_delete_their_account(app: Application) -> laravel::Result<()> {
    let user = create!(User::factory() { password: "the-password" }).await?;
    let day = Day::factory().for_(Day::user, &user).create().await?;

    app.delete("/profile")
        .acting_as(&user)
        .from("/profile")
        .form([("password", "wrong")])
        .await
        .assert_redirect_back_with_errors(&["password"]);

    app.delete("/profile")
        .acting_as(&user)
        .form([("password", "the-password")])
        .await
        .assert_redirect_to("/")
        .assert_guest();

    app.assert_model_missing(&user).await;
    app.assert_model_missing(&day).await;

    Ok(())
}
