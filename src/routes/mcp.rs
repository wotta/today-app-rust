use laravel::auth::Authenticate;
use laravel::http::middleware::Throttle;
use laravel::prelude::*;

use crate::http::guards::ApiTokens;
use crate::http::handlers::mcp_messages;

/// The MCP endpoint: no session or CSRF, authenticated by personal API token.
pub fn routes(route: &mut Router) {
    route
        .middleware(Authenticate::via::<ApiTokens>())
        .middleware(Throttle::per_minute(120))
        .group(|route| {
            route.post("/mcp", mcp_messages::store);
        });
}
