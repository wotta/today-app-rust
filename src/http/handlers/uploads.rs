use laravel::http::{Created, UploadedFile};
use laravel::prelude::*;
use laravel::storage;
use serde::Serialize;

use crate::models::User;

#[laravel::input]
#[validate(authenticated)]
pub struct UploadInput {
    #[validate(required, image, max_kilobytes(5120))]
    file: UploadedFile,
}

#[derive(Serialize)]
pub struct Upload {
    pub url: String,
}

/// Store an image a task description embeds and hand back the URL the markdown keeps.
pub async fn store(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<UploadInput>,
) -> laravel::Result<Created<Upload>> {
    let directory = format!("descriptions/{}", user.id);
    let path = input.file.store(&directory).disk("public").await?;
    let url = storage::disk("public")?.url(&path).await?;

    Ok(Created(Upload { url }))
}
