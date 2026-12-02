use laravel::foundation::ApplicationBuilder;
use laravel::http::middleware::{ConvertEmptyStringsToNull, TrimStrings};
use laravel::{Application, inertia, model};

use crate::http::middleware::HandleInertiaRequests;
use crate::models::User;
use crate::routes;

pub fn configure() -> ApplicationBuilder {
    Application::configure()
        .with_migrations(laravel::db::migrations!("database/migrations"))
        .with_schema(laravel::db::schema!("database/schema"))
        .with_auth(|auth, _| {
            auth.session::<model::Users<User>>();
        })
        .with_routing(|routing, _| {
            routing
                .web(routes::web::routes)
                .api(routes::api::routes)
                .channels(routes::channels::routes)
                .routes(routes::mcp::routes)
                .health("/up");
        })
        .with_middleware(|middleware, _| {
            // Day payloads carry markdown and agenda text verbatim: trimming or nulling them would corrupt notes...
            middleware.remove::<TrimStrings>();
            middleware.remove::<ConvertEmptyStringsToNull>();

            middleware.web(|web| {
                web.append(inertia::middleware(HandleInertiaRequests));
            });
        })
}

pub fn create() -> Application {
    configure().create()
}
