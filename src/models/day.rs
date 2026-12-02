use std::collections::BTreeMap;

use laravel::db;
use laravel::model::{BelongsTo, Faker, IntoCreate, create, factory, model};
use laravel::time::Timestamp;
use serde::{Deserialize, Serialize};

use crate::models::User;

/// One planner page: the checklist, hourly agenda and notes of a single calendar day.
#[model]
pub struct Day {
    pub id: i64,
    pub user_id: i64,
    pub date: String,
    pub content: DayContent,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub user: BelongsTo<User>,
}

impl Day {
    /// Whether text is a planner date key, such as `2026-06-07`.
    pub fn is_date_key(text: &str) -> bool {
        let bytes = text.as_bytes();

        bytes.len() == 10
            && bytes.iter().enumerate().all(|(index, byte)| match index {
                4 | 7 => *byte == b'-',
                _ => byte.is_ascii_digit(),
            })
    }
}

/// Everything stored for a day besides its date, in the shape the planner works with.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize, db::Json)]
#[serde(rename_all = "camelCase")]
pub struct DayContent {
    pub check_items: Vec<CheckItem>,
    /// Agenda hour (6–26) -> free text. Keys are strings because they travel as JSON.
    pub agenda: BTreeMap<String, String>,
    /// Freeform markdown note for the whole day.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    /// Agenda hour (6–26) -> markdown note.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub slot_notes: Option<BTreeMap<String, String>>,
}

impl DayContent {
    /// A day with nothing on it is removed rather than stored, so browsing dates never bloats the table.
    pub fn is_empty(&self) -> bool {
        self.check_items.is_empty()
            && self.agenda.values().all(|text| text.trim().is_empty())
            && self.note.as_deref().is_none_or(|text| text.trim().is_empty())
            && self
                .slot_notes
                .as_ref()
                .is_none_or(|notes| notes.values().all(|text| text.trim().is_empty()))
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct CheckItem {
    pub id: String,
    pub text: String,
    pub done: bool,
    pub order: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// Agenda slot (6:00 → 26:00, quarter-hour steps) the item is pinned to; absent when unpinned.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub slot: Option<f64>,
}

#[factory(Day)]
pub struct DayFactory;

impl DayFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<Day> {
        let content = DayContent {
            check_items: vec![CheckItem {
                id: "item-1".to_owned(),
                text: fake.sentence(),
                done: false,
                order: 0,
                description: None,
                slot: None,
            }],
            ..DayContent::default()
        };

        create!(Day {
            user: User::factory(),
            date: "2026-06-07",
            content,
        })
    }
}
