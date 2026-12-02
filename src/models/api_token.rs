use laravel::auth::policy;
use laravel::model::{BelongsTo, Faker, IntoCreate, create, factory, model};
use laravel::str;
use laravel::time::Timestamp;
use sha2::{Digest, Sha256};

use crate::models::User;

/// A personal token an AI tool sends as a bearer token to reach the planner over MCP.
/// Only a SHA-256 hash is stored; the plain token is shown once when it is made.
#[model]
pub struct ApiToken {
    pub id: i64,
    pub user_id: i64,
    pub name: String,
    #[serde(skip)]
    pub token_hash: String,
    pub last_used_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub user: BelongsTo<User>,
}

impl ApiToken {
    /// A fresh plain-text token, prefixed so it is recognisable in a config file.
    pub fn generate() -> String {
        format!("today_{}", str::random(40))
    }

    pub fn hash(token: &str) -> String {
        hex::encode(Sha256::digest(token))
    }
}

pub struct ApiTokenPolicy;

#[policy]
impl ApiTokenPolicy {
    pub fn delete(user: &User, token: &ApiToken) -> bool {
        user.id == token.user_id
    }
}

#[factory(ApiToken)]
pub struct ApiTokenFactory;

impl ApiTokenFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<ApiToken> {
        create!(ApiToken {
            user: User::factory(),
            name: fake.word(),
            token_hash: ApiToken::hash(&ApiToken::generate()),
        })
    }
}
