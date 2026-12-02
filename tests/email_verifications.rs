use app::models::User;
use laravel::auth::VerificationEmail;
use laravel::mail;
use laravel::testing::prelude::*;

#[laravel::test]
async fn registering_sends_a_verification_link(app: Application) {
    let mail = mail::fake();

    app.post("/register")
        .form([
            ("name", "Taylor"),
            ("email", "taylor@example.com"),
            ("password", "secret-password"),
            ("password_confirmation", "secret-password"),
        ])
        .await
        .assert_redirect_to("/");

    assert_eq!(mail.queued::<VerificationEmail>().len(), 1);
}

#[laravel::test]
async fn users_can_verify_their_email(app: Application) -> laravel::Result<()> {
    let mail = mail::fake();
    let user = User::factory().unverified().create().await?;

    app.get("/verify-email")
        .acting_as(&user)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Auth/VerifyEmail");

    app.post("/verify-email").acting_as(&user).await.assert_redirect();

    let emails = mail.queued::<VerificationEmail>();
    let link = emails[0].mailable().url.clone();

    app.get(&link).acting_as(&user).await.assert_redirect_to("/");

    let user = User::find_or_fail(user.id).await?;
    assert!(user.email_verified_at.is_some());

    Ok(())
}

#[laravel::test]
async fn changing_the_email_asks_for_verification_again(app: Application) -> laravel::Result<()> {
    let mail = mail::fake();
    let user = User::factory().create().await?;

    app.put("/profile")
        .acting_as(&user)
        .form([("name", user.name.as_str()), ("email", "new-address@example.com")])
        .await
        .assert_redirect();

    let user = User::find_or_fail(user.id).await?;
    assert!(user.email_verified_at.is_none());
    assert_eq!(mail.queued::<VerificationEmail>().len(), 1);

    Ok(())
}

#[laravel::test]
async fn unverified_users_still_sync(app: Application) -> laravel::Result<()> {
    let user = User::factory().unverified().create().await?;

    app.get("/days").acting_as(&user).await.assert_ok();

    app.get("/")
        .acting_as(&user)
        .await
        .assert_inertia()
        .equals("auth.user.verified", false);

    Ok(())
}
