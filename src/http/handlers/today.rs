use laravel::inertia::{self, Page};

/// The planner itself. Guests keep their days in the browser; signed-in users sync them too.
#[laravel::auth::page(home)]
pub async fn show() -> Page {
    inertia::render("Today", ())
}
