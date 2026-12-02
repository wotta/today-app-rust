use laravel::auth::Auth;
use laravel::hash::Password;
use laravel::prelude::*;

use crate::models::User;

#[laravel::input]
#[validate(authenticated)]
pub struct LogoutOtherDevices {
    #[validate(required, current_password)]
    password: Password,
}

/// Sign the account out everywhere except this device.
pub async fn destroy(auth: Auth<User>, Valid(form): Valid<LogoutOtherDevices>) -> laravel::Result<Redirect> {
    auth.update_password(&form.password).await?;

    Ok(Redirect::back().with("status", "You're signed out on your other devices."))
}
