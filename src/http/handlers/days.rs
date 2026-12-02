use std::collections::BTreeMap;

use laravel::http::sse::EventStream;
use laravel::prelude::*;
use laravel::task;
use laravel::time::Timestamp;
use laravel::validation::{ValidRequest, invalid};
use serde::Serialize;
use serde_json::json;

use crate::actions;
use crate::models::{CheckItem, Day, DayContent, User};

/// How often the change feed looks for days written by another device.
const CHANGE_FEED_INTERVAL_SECONDS: i64 = 3;

/// A day as the planner exchanges it: the date beside its content.
#[derive(Serialize)]
pub struct DayEntry {
    pub date: String,
    #[serde(flatten)]
    pub content: DayContent,
}

/// A day plus the moment it was last written, so a browser can tell whether another device changed it.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DaySnapshot {
    pub entry: DayEntry,
    pub updated_at: Option<Timestamp>,
}

impl DaySnapshot {
    fn empty(date: String) -> Self {
        Self {
            entry: DayEntry {
                date,
                content: DayContent::default(),
            },
            updated_at: None,
        }
    }

    /// The version a browser echoes back in `If-Match`: the serialized timestamp, or `null` for no row.
    fn version(&self) -> String {
        self.updated_at.as_ref().map_or_else(|| "null".to_owned(), version_of)
    }
}

impl From<Day> for DaySnapshot {
    fn from(day: Day) -> Self {
        Self {
            entry: DayEntry {
                date: day.date,
                content: day.content,
            },
            updated_at: Some(day.updated_at),
        }
    }
}

fn version_of(timestamp: &Timestamp) -> String {
    serde_json::to_value(timestamp)
        .ok()
        .and_then(|value| value.as_str().map(ToOwned::to_owned))
        .unwrap_or_default()
}

#[derive(Serialize)]
pub struct DaysIndex {
    pub days: BTreeMap<String, DaySnapshot>,
    /// Every date the account holds, so a browser asking for changes `since` a moment can drop deleted days.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dates: Option<Vec<String>>,
}

#[laravel::query]
pub struct DaysFilter {
    since: Option<Timestamp>,
}

#[laravel::input]
#[serde(rename_all = "camelCase")]
#[validate(authenticated)]
pub struct DayInput {
    #[validate(required, regex(r"\A\d{4}-\d{2}-\d{2}\z"))]
    date: String,
    #[validate(max_items(2000))]
    check_items: Vec<CheckItemInput>,
    #[validate(each(max_length(2000)))]
    agenda: BTreeMap<String, String>,
    #[validate(max_length(500_000))]
    note: Option<String>,
    #[validate(each(max_length(500_000)))]
    slot_notes: Option<BTreeMap<String, String>>,
}

#[laravel::input]
pub struct CheckItemInput {
    #[validate(required, max_length(64))]
    id: String,
    #[validate(max_length(2000))]
    text: String,
    done: bool,
    order: i64,
    #[validate(max_length(500_000))]
    description: Option<String>,
    #[validate(between(6.0, 26.0))]
    slot: Option<f64>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct DaysImport {
    #[validate(max_items(2000))]
    days: Vec<DayInput>,
}

impl From<DayInput> for DayContent {
    fn from(input: DayInput) -> Self {
        Self {
            check_items: input.check_items.into_iter().map(CheckItem::from).collect(),
            agenda: input.agenda,
            note: input.note,
            slot_notes: input.slot_notes,
        }
    }
}

impl From<CheckItemInput> for CheckItem {
    fn from(item: CheckItemInput) -> Self {
        Self {
            id: item.id,
            text: item.text,
            done: item.done,
            order: item.order,
            description: item.description,
            slot: item.slot,
        }
    }
}

/// Every day of the account, or with `since` only the days written at or after that moment.
pub async fn index(
    Authenticated(user): Authenticated<User>,
    Query(filter): Query<DaysFilter>,
) -> laravel::Result<Json<DaysIndex>> {
    let mut query = user.days().order_by(Day::date);

    if let Some(since) = filter.since {
        query = query.filter(Day::updated_at.ge(since));
    }

    let days = query
        .get()
        .await?
        .into_iter()
        .map(|day| (day.date.clone(), DaySnapshot::from(day)))
        .collect();

    let dates = match filter.since {
        Some(_) => Some(user.days().order_by(Day::date).pluck(Day::date).await?),
        None => None,
    };

    Ok(Json(DaysIndex { days, dates }))
}

pub async fn show(
    Authenticated(user): Authenticated<User>,
    Params(date): Params<String>,
) -> laravel::Result<Json<DaySnapshot>> {
    laravel::abort_if(!Day::is_date_key(&date), 404)?;

    let day = actions::days::find(&user, &date).await?;

    Ok(Json(day.map_or_else(|| DaySnapshot::empty(date), DaySnapshot::from)))
}

/// Import several days at once, as the planner's JSON export lays them out.
pub async fn store(
    Authenticated(user): Authenticated<User>,
    Valid(import): Valid<DaysImport>,
) -> laravel::Result<Json<DaysIndex>> {
    let mut days = BTreeMap::new();

    for input in import.days {
        let date = input.date.clone();
        let snapshot = snapshot_of(actions::days::save(&user, &date, DayContent::from(input)).await?, &date);
        days.insert(date, snapshot);
    }

    Ok(Json(DaysIndex { days, dates: None }))
}

/// Replace a whole day. An empty day is removed instead of stored.
///
/// A browser that saw the day before sends its `updatedAt` as `If-Match` (or `null` when it saw
/// no row); when another device wrote in between, it gets a `409` with the current day to merge.
pub async fn update(
    Authenticated(user): Authenticated<User>,
    Params(date): Params<String>,
    input: ValidRequest<DayInput>,
) -> laravel::Result<Response> {
    laravel::abort_if(!Day::is_date_key(&date), 404)?;

    let (input, request) = input.into_parts();

    if input.date != date {
        invalid!(date => "The date must match the day being saved.");
    }

    if let Some(expected) = request.header("if-match") {
        let current = snapshot_of(actions::days::find(&user, &date).await?, &date);

        if current.version() != expected.trim_matches('"') {
            return Ok((StatusCode::CONFLICT, Json(current)).into_response());
        }
    }

    let snapshot = snapshot_of(actions::days::save(&user, &date, DayContent::from(input)).await?, &date);

    Ok(Json(snapshot).into_response())
}

/// Tell an open planner when any of the account's days changes elsewhere, as server-sent events.
pub async fn events(Authenticated(user): Authenticated<User>) -> EventStream {
    EventStream::channel(async move |sender| {
        let mut last: Option<(u64, Option<(String, Timestamp)>)> = None;

        loop {
            let count = user.days().count().await?;
            let latest = user
                .days()
                .order_by(Day::updated_at.desc())
                .first()
                .await?
                .map(|day| (day.date, day.updated_at));
            let signature = (count, latest);

            if last.as_ref() != Some(&signature) {
                if last.is_some()
                    && let Some((date, updated_at)) = &signature.1
                {
                    sender
                        .send(Json(json!({ "date": date, "updatedAt": version_of(updated_at) })))
                        .await?;
                } else if last.is_some() {
                    sender.send(Json(json!({ "date": null, "updatedAt": null }))).await?;
                }
                last = Some(signature);
            }

            task::sleep(CHANGE_FEED_INTERVAL_SECONDS.seconds()).await;
        }
    })
}

fn snapshot_of(day: Option<Day>, date: &str) -> DaySnapshot {
    day.map_or_else(|| DaySnapshot::empty(date.to_owned()), DaySnapshot::from)
}
