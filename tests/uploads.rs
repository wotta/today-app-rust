use app::models::User;
use laravel::http::client::Attachment;
use laravel::storage;
use laravel::testing::prelude::*;

#[laravel::test]
async fn guests_cannot_upload(app: Application) {
    app.post("/uploads")
        .header("accept", "application/json")
        .attach("file", Attachment::fake_image("photo.png", 16, 16))
        .await
        .assert_unauthorized();
}

#[laravel::test]
async fn images_are_stored_on_the_public_disk(app: Application) -> laravel::Result<()> {
    let disk = storage::fake("public")?;
    let user = User::factory().create().await?;

    let response = app
        .post("/uploads")
        .acting_as(&user)
        .attach("file", Attachment::fake_image("photo.png", 32, 32))
        .await;

    response.assert_status(201);

    let url = response.json()["url"].as_str().unwrap().to_owned();
    let path = url.split("/storage/").nth(1).unwrap_or_default().to_owned();

    assert!(path.starts_with(&format!("descriptions/{}/", user.id)), "{url}");
    disk.assert_exists(&path).await;

    Ok(())
}

#[laravel::test]
async fn only_images_are_accepted(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.post("/uploads")
        .acting_as(&user)
        .header("accept", "application/json")
        .attach("file", Attachment::fake("notes.pdf", 10))
        .await
        .assert_unprocessable()
        .assert_invalid(&["file"]);

    Ok(())
}
