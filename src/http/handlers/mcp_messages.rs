//! The planner as an MCP server (Streamable HTTP, JSON responses), for AI tools holding an API token.

use laravel::prelude::*;
use serde_json::{Value, json};

use crate::actions;
use crate::models::{CheckItem, Day, DayContent, User};

const PROTOCOL_VERSION: &str = "2025-06-18";

/// Answer one JSON-RPC message. Notifications (no `id`) get an empty `202`.
pub async fn store(Authenticated(user): Authenticated<User>, request: Request) -> laravel::Result<Response> {
    let message: Value = request.json()?;

    let Some(id) = message.get("id").cloned() else {
        return Ok(StatusCode::ACCEPTED.into_response());
    };

    let method = message["method"].as_str().unwrap_or_default();
    let params = message.get("params").cloned().unwrap_or(Value::Null);

    let result = match method {
        "initialize" => Ok(json!({
            "protocolVersion": PROTOCOL_VERSION,
            "capabilities": { "tools": {} },
            "serverInfo": { "name": "today", "version": env!("CARGO_PKG_VERSION") },
            "instructions": "The user's day planner: a checklist, an hourly agenda (6–26, where 24–26 are midnight to 2am) and markdown notes per day. Dates are YYYY-MM-DD in the user's local time.",
        })),
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({ "tools": tools() })),
        "tools/call" => Ok(call(&user, &params).await?),
        _ => Err((-32601, format!("Unknown method `{method}`."))),
    };

    let body = match result {
        Ok(result) => json!({ "jsonrpc": "2.0", "id": id, "result": result }),
        Err((code, message)) => json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } }),
    };

    Ok(Json(body).into_response())
}

/// Run a tool. Bad arguments come back as a tool error the model can read, not a protocol error.
async fn call(user: &User, params: &Value) -> laravel::Result<Value> {
    let name = params["name"].as_str().unwrap_or_default();
    let args = &params["arguments"];

    let outcome = match name {
        "get_day" => get_day(user, args).await?,
        "list_days" => list_days(user).await?,
        "add_check_item" => add_check_item(user, args).await?,
        "update_check_item" => update_check_item(user, args).await?,
        "remove_check_item" => remove_check_item(user, args).await?,
        "set_agenda" => set_agenda(user, args).await?,
        "set_note" => set_note(user, args).await?,
        _ => Err(format!("Unknown tool `{name}`.")),
    };

    Ok(match outcome {
        Ok(value) => json!({ "content": [{ "type": "text", "text": value.to_string() }], "structuredContent": value }),
        Err(message) => json!({ "content": [{ "type": "text", "text": message }], "isError": true }),
    })
}

type Outcome = Result<Value, String>;

async fn get_day(user: &User, args: &Value) -> laravel::Result<Outcome> {
    let date = match date_arg(args) {
        Ok(date) => date,
        Err(message) => return Ok(Err(message)),
    };

    let content = actions::days::find(user, &date)
        .await?
        .map(|day| day.content)
        .unwrap_or_default();

    Ok(Ok(day_json(&date, &content)))
}

async fn list_days(user: &User) -> laravel::Result<Outcome> {
    let days = user.days().order_by(Day::date.desc()).get().await?;

    let days: Vec<Value> = days
        .iter()
        .map(|day| {
            json!({
                "date": day.date,
                "checkItems": day.content.check_items.len(),
                "openItems": day.content.check_items.iter().filter(|item| !item.done).count(),
                "agendaEntries": day.content.agenda.values().filter(|text| !text.trim().is_empty()).count(),
                "hasNote": day.content.note.as_deref().is_some_and(|note| !note.trim().is_empty()),
            })
        })
        .collect();

    Ok(Ok(json!({ "days": days })))
}

async fn add_check_item(user: &User, args: &Value) -> laravel::Result<Outcome> {
    let (date, text) = match (date_arg(args), text_arg(args, "text")) {
        (Ok(date), Ok(text)) => (date, text),
        (Err(message), _) | (_, Err(message)) => return Ok(Err(message)),
    };

    let id = laravel::str::uuid().to_string();
    let item_id = id.clone();

    let day = actions::days::change(user, &date, move |content| {
        let order = content
            .check_items
            .iter()
            .map(|item| item.order)
            .max()
            .map_or(0, |max| max + 1);

        content.check_items.push(CheckItem {
            id: item_id,
            text,
            done: false,
            order,
            description: None,
            slot: None,
        });
    })
    .await?;

    Ok(Ok(json!({ "id": id, "day": day_json_of(&date, day) })))
}

async fn update_check_item(user: &User, args: &Value) -> laravel::Result<Outcome> {
    let (date, id) = match (date_arg(args), text_arg(args, "id")) {
        (Ok(date), Ok(id)) => (date, id),
        (Err(message), _) | (_, Err(message)) => return Ok(Err(message)),
    };

    let slot = match args.get("slot") {
        None => None,
        Some(Value::Null) => Some(None),
        Some(value) => match value.as_f64().filter(|slot| is_slot(*slot)) {
            Some(slot) => Some(Some(slot)),
            None => {
                return Ok(Err(
                    "`slot` must be an hour from 6 to 26 in quarter steps, or null.".to_owned()
                ));
            }
        },
    };

    let mut found = false;

    let day = actions::days::change(user, &date, |content| {
        if let Some(item) = content.check_items.iter_mut().find(|item| item.id == id) {
            found = true;

            if let Some(text) = args["text"].as_str() {
                item.text = text.to_owned();
            }
            if let Some(done) = args["done"].as_bool() {
                item.done = done;
            }
            if let Some(description) = args["description"].as_str() {
                item.description = Some(description.to_owned()).filter(|text| !text.is_empty());
            }
            if let Some(slot) = slot {
                item.slot = slot;
            }
        }
    })
    .await?;

    if !found {
        return Ok(Err(format!("No check item `{id}` on {date}.")));
    }

    Ok(Ok(day_json_of(&date, day)))
}

async fn remove_check_item(user: &User, args: &Value) -> laravel::Result<Outcome> {
    let (date, id) = match (date_arg(args), text_arg(args, "id")) {
        (Ok(date), Ok(id)) => (date, id),
        (Err(message), _) | (_, Err(message)) => return Ok(Err(message)),
    };

    let mut found = false;

    let day = actions::days::change(user, &date, |content| {
        let before = content.check_items.len();
        content.check_items.retain(|item| item.id != id);
        found = content.check_items.len() != before;
    })
    .await?;

    if !found {
        return Ok(Err(format!("No check item `{id}` on {date}.")));
    }

    Ok(Ok(day_json_of(&date, day)))
}

async fn set_agenda(user: &User, args: &Value) -> laravel::Result<Outcome> {
    let date = match date_arg(args) {
        Ok(date) => date,
        Err(message) => return Ok(Err(message)),
    };

    let Some(hour) = args["hour"].as_u64().filter(|hour| (6..=26).contains(hour)) else {
        return Ok(Err("`hour` must be a whole hour from 6 to 26.".to_owned()));
    };

    let text = args["text"].as_str().unwrap_or_default().to_owned();

    let day = actions::days::change(user, &date, |content| {
        if text.trim().is_empty() {
            content.agenda.remove(&hour.to_string());
        } else {
            content.agenda.insert(hour.to_string(), text);
        }
    })
    .await?;

    Ok(Ok(day_json_of(&date, day)))
}

async fn set_note(user: &User, args: &Value) -> laravel::Result<Outcome> {
    let date = match date_arg(args) {
        Ok(date) => date,
        Err(message) => return Ok(Err(message)),
    };

    let hour = match args.get("hour") {
        None | Some(Value::Null) => None,
        Some(value) => match value.as_u64().filter(|hour| (6..=26).contains(hour)) {
            Some(hour) => Some(hour.to_string()),
            None => {
                return Ok(Err(
                    "`hour` must be a whole hour from 6 to 26, or left out for the day note.".to_owned(),
                ));
            }
        },
    };

    let text = args["text"].as_str().unwrap_or_default().to_owned();

    let day = actions::days::change(user, &date, |content| {
        let text = Some(text).filter(|text| !text.trim().is_empty());

        match hour {
            None => content.note = text,
            Some(hour) => {
                let mut notes = content.slot_notes.take().unwrap_or_default();
                match text {
                    Some(text) => notes.insert(hour, text),
                    None => notes.remove(&hour),
                };
                content.slot_notes = Some(notes).filter(|notes| !notes.is_empty());
            }
        }
    })
    .await?;

    Ok(Ok(day_json_of(&date, day)))
}

fn date_arg(args: &Value) -> Result<String, String> {
    args["date"]
        .as_str()
        .filter(|date| Day::is_date_key(date))
        .map(ToOwned::to_owned)
        .ok_or_else(|| "`date` must be a YYYY-MM-DD date in the user's local time.".to_owned())
}

fn text_arg(args: &Value, name: &str) -> Result<String, String> {
    args[name]
        .as_str()
        .filter(|text| !text.trim().is_empty())
        .map(ToOwned::to_owned)
        .ok_or_else(|| format!("`{name}` is required."))
}

fn is_slot(slot: f64) -> bool {
    (6.0..=26.0).contains(&slot) && (slot * 4.0).fract() == 0.0
}

fn day_json(date: &str, content: &DayContent) -> Value {
    let mut value = serde_json::to_value(content).unwrap_or_else(|_| json!({}));
    value["date"] = json!(date);
    value
}

fn day_json_of(date: &str, day: Option<Day>) -> Value {
    day_json(date, &day.map(|day| day.content).unwrap_or_default())
}

fn tools() -> Value {
    let date = json!({ "type": "string", "description": "YYYY-MM-DD in the user's local time." });

    json!([
        {
            "name": "get_day",
            "description": "The checklist, agenda and notes for a day.",
            "inputSchema": { "type": "object", "properties": { "date": date }, "required": ["date"] },
        },
        {
            "name": "list_days",
            "description": "Every day with saved content, newest first, with item and agenda counts.",
            "inputSchema": { "type": "object", "properties": {} },
        },
        {
            "name": "add_check_item",
            "description": "Append a task to a day's checklist. Returns the new item's id.",
            "inputSchema": {
                "type": "object",
                "properties": { "date": date, "text": { "type": "string" } },
                "required": ["date", "text"],
            },
        },
        {
            "name": "update_check_item",
            "description": "Change a task's text, done state, description, or the agenda slot it is pinned to (6–26 in quarter steps, null to unpin).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "date": date,
                    "id": { "type": "string" },
                    "text": { "type": "string" },
                    "done": { "type": "boolean" },
                    "description": { "type": "string", "description": "Markdown; empty clears it." },
                    "slot": { "type": ["number", "null"] },
                },
                "required": ["date", "id"],
            },
        },
        {
            "name": "remove_check_item",
            "description": "Delete a task from a day's checklist.",
            "inputSchema": {
                "type": "object",
                "properties": { "date": date, "id": { "type": "string" } },
                "required": ["date", "id"],
            },
        },
        {
            "name": "set_agenda",
            "description": "Set the agenda text for an hour (6–26, where 24–26 are midnight to 2am). Empty text clears it.",
            "inputSchema": {
                "type": "object",
                "properties": { "date": date, "hour": { "type": "integer" }, "text": { "type": "string" } },
                "required": ["date", "hour", "text"],
            },
        },
        {
            "name": "set_note",
            "description": "Replace the markdown note for a day, or for one agenda hour when `hour` is given. Empty text clears it.",
            "inputSchema": {
                "type": "object",
                "properties": { "date": date, "hour": { "type": "integer" }, "text": { "type": "string" } },
                "required": ["date", "text"],
            },
        },
    ])
}
