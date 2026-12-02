use app::models::{Day, User};
use laravel::model::create;
use laravel::testing::prelude::*;

fn entry(date: &str) -> serde_json::Value {
    json!({
        "date": date,
        "checkItems": [
            { "id": "a", "text": "Write tests", "done": false, "order": 0 },
            { "id": "b", "text": "Ship", "done": true, "order": 1, "description": "## Notes\n\n  indented", "slot": 14.5 },
        ],
        "agenda": { "9": "Standup", "14": "" },
        "note": "  leading and trailing whitespace stays  \n",
        "slotNotes": { "9": "- who\n- what" },
    })
}

#[laravel::test]
async fn guests_get_a_401_from_the_sync_api(app: Application) {
    app.get("/days")
        .header("accept", "application/json")
        .await
        .assert_unauthorized();

    app.put("/days/2026-06-07")
        .json(entry("2026-06-07"))
        .await
        .assert_unauthorized();
}

#[laravel::test]
async fn a_missing_day_is_empty(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.get("/days/2026-06-07")
        .acting_as(&user)
        .await
        .assert_ok()
        .assert_exact_json(json!({
            "entry": { "date": "2026-06-07", "checkItems": [], "agenda": {} },
            "updatedAt": null,
        }));

    Ok(())
}

#[laravel::test]
async fn saving_a_day_stores_it_verbatim(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.put("/days/2026-06-07")
        .acting_as(&user)
        .json(entry("2026-06-07"))
        .await
        .assert_ok()
        .assert_json(json!({ "entry": entry("2026-06-07") }))
        .assert_json_path_where("updatedAt", |at: String| !at.is_empty());

    app.get("/days/2026-06-07")
        .acting_as(&user)
        .await
        .assert_ok()
        .assert_json(json!({ "entry": entry("2026-06-07") }));

    app.assert_database_has("days", json!({ "user_id": user.id, "date": "2026-06-07" }))
        .await;

    Ok(())
}

#[laravel::test]
async fn saving_a_day_again_replaces_it(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let day = Day::factory().for_(Day::user, &user).create().await?;

    app.put(format!("/days/{}", day.date))
        .acting_as(&user)
        .json(entry(&day.date))
        .await
        .assert_ok()
        .assert_json_path("entry.checkItems.0.text", "Write tests");

    app.assert_database_count("days", 1).await;

    Ok(())
}

#[laravel::test]
async fn saving_an_empty_day_removes_it(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let day = Day::factory().for_(Day::user, &user).create().await?;

    app.put(format!("/days/{}", day.date))
        .acting_as(&user)
        .json(json!({ "date": day.date, "checkItems": [], "agenda": { "9": "  " } }))
        .await
        .assert_ok()
        .assert_json_path("updatedAt", json!(null));

    app.assert_model_missing(&day).await;

    Ok(())
}

#[laravel::test]
async fn the_body_date_must_match_the_url(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.put("/days/2026-06-07")
        .acting_as(&user)
        .json(entry("2026-06-08"))
        .await
        .assert_unprocessable()
        .assert_invalid(&["date"]);

    Ok(())
}

#[laravel::test]
async fn malformed_dates_and_slots_are_rejected(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.get("/days/not-a-date").acting_as(&user).await.assert_not_found();

    let mut bad_slot = entry("2026-06-07");
    bad_slot["checkItems"][1]["slot"] = json!(27);

    app.put("/days/2026-06-07")
        .acting_as(&user)
        .json(bad_slot)
        .await
        .assert_unprocessable()
        .assert_invalid(&["checkItems.1.slot"]);

    Ok(())
}

#[laravel::test]
async fn users_only_see_their_own_days(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let other = User::factory().create().await?;
    create!(Day::factory() { user: &other, date: "2026-06-07" }).await?;
    create!(Day::factory() { user: &user, date: "2026-06-08" }).await?;
    create!(Day::factory() { user: &user, date: "2026-06-09" }).await?;

    app.get("/days/2026-06-07")
        .acting_as(&user)
        .await
        .assert_ok()
        .assert_json_path("updatedAt", json!(null));

    app.get("/days")
        .acting_as(&user)
        .await
        .assert_ok()
        .assert_json_count_at("days", 2)
        .assert_json_path("days.2026-06-08.entry.date", "2026-06-08")
        .assert_json_missing_path("days.2026-06-07");

    Ok(())
}

#[laravel::test]
async fn changes_since_a_moment_come_with_every_date(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    create!(Day::factory() { user: &user, date: "2026-06-07" }).await?;

    app.travel(1.hours());
    let since = laravel::now().timestamp().to_string();
    app.travel(1.minutes());

    create!(Day::factory() { user: &user, date: "2026-06-08" }).await?;

    app.get(format!("/days?since={since}"))
        .acting_as(&user)
        .await
        .assert_ok()
        .assert_json_count_at("days", 1)
        .assert_json_path("days.2026-06-08.entry.date", "2026-06-08")
        .assert_json(json!({ "dates": ["2026-06-07", "2026-06-08"] }));

    Ok(())
}

#[laravel::test]
async fn a_stale_if_match_returns_the_current_day(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let day = Day::factory().for_(Day::user, &user).create().await?;

    app.put(format!("/days/{}", day.date))
        .acting_as(&user)
        .header("if-match", "null")
        .json(entry(&day.date))
        .await
        .assert_status(409)
        .assert_json_path("entry.checkItems.0.id", "item-1");

    let current = app.get(format!("/days/{}", day.date)).acting_as(&user).await;
    let version = current.json()["updatedAt"].as_str().unwrap().to_owned();

    app.put(format!("/days/{}", day.date))
        .acting_as(&user)
        .header("if-match", version.as_str())
        .json(entry(&day.date))
        .await
        .assert_ok()
        .assert_json_path("entry.checkItems.0.text", "Write tests");

    app.put("/days/2026-06-08")
        .acting_as(&user)
        .header("if-match", "null")
        .json(entry("2026-06-08"))
        .await
        .assert_ok();

    Ok(())
}

#[laravel::test]
async fn days_can_be_imported_in_bulk(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.post("/days")
        .acting_as(&user)
        .json(json!({
            "days": [
                entry("2026-06-07"),
                entry("2026-06-08"),
                { "date": "2026-06-09", "checkItems": [], "agenda": {} },
            ],
        }))
        .await
        .assert_ok()
        .assert_json_count_at("days", 3)
        .assert_json_path("days.2026-06-07.entry.checkItems.0.text", "Write tests")
        .assert_json_path("days.2026-06-09.updatedAt", json!(null));

    app.assert_database_count("days", 2).await;

    Ok(())
}
