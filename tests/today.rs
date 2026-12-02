use app::models::User;
use laravel::testing::prelude::*;

#[laravel::test]
async fn guests_see_the_planner(app: Application) {
    app.get("/")
        .await
        .assert_ok()
        .assert_inertia()
        .component("Today")
        .equals("auth.user", json!(null));
}

#[laravel::test]
async fn signed_in_users_see_the_planner_with_their_account(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.get("/")
        .acting_as(&user)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Today")
        .equals("auth.user.name", &user.name)
        .missing("auth.user.password");

    Ok(())
}
