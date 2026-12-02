use app::models::{ApiToken, Day, User};
use laravel::model::create;
use laravel::testing::prelude::*;

async fn token_for(user: &User) -> laravel::Result<String> {
    let plain = ApiToken::generate();
    create!(ApiToken {
        user,
        name: "test",
        token_hash: ApiToken::hash(&plain)
    })
    .await?;

    Ok(plain)
}

fn call(id: u64, name: &str, arguments: serde_json::Value) -> serde_json::Value {
    json!({ "jsonrpc": "2.0", "id": id, "method": "tools/call", "params": { "name": name, "arguments": arguments } })
}

#[laravel::test]
async fn requests_without_a_valid_token_are_rejected(app: Application) {
    app.post("/mcp")
        .json(json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize" }))
        .await
        .assert_unauthorized();

    app.post("/mcp")
        .token("today_not-a-real-token")
        .json(json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize" }))
        .await
        .assert_unauthorized();
}

#[laravel::test]
async fn the_server_introduces_itself_and_lists_its_tools(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let token = token_for(&user).await?;

    app.post("/mcp")
        .token(&token)
        .json(json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {} }))
        .await
        .assert_ok()
        .assert_json_path("result.serverInfo.name", "today");

    app.post("/mcp")
        .token(&token)
        .json(json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }))
        .await
        .assert_status(202);

    app.post("/mcp")
        .token(&token)
        .json(json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list" }))
        .await
        .assert_ok()
        .assert_json_count_at("result.tools", 7)
        .assert_json_path("result.tools.0.name", "get_day");

    let token = ApiToken::first_where(ApiToken::user_id.eq(user.id)).await?.unwrap();
    assert!(token.last_used_at.is_some());

    Ok(())
}

#[laravel::test]
async fn tools_edit_the_users_own_days(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let other = User::factory().create().await?;
    create!(Day::factory() { user: &other, date: "2026-06-07" }).await?;
    let token = token_for(&user).await?;

    let added = app
        .post("/mcp")
        .token(&token)
        .json(call(
            1,
            "add_check_item",
            json!({ "date": "2026-06-07", "text": "Call the printer" }),
        ))
        .await;
    added
        .assert_ok()
        .assert_json_path("result.structuredContent.day.checkItems.0.text", "Call the printer");
    let id = added.json()["result"]["structuredContent"]["id"]
        .as_str()
        .unwrap()
        .to_owned();

    app.post("/mcp")
        .token(&token)
        .json(call(
            2,
            "update_check_item",
            json!({ "date": "2026-06-07", "id": id, "done": true, "slot": 14.5 }),
        ))
        .await
        .assert_json_path("result.structuredContent.checkItems.0.done", true)
        .assert_json_path("result.structuredContent.checkItems.0.slot", 14.5);

    app.post("/mcp")
        .token(&token)
        .json(call(
            3,
            "set_agenda",
            json!({ "date": "2026-06-07", "hour": 9, "text": "Standup" }),
        ))
        .await
        .assert_json_path("result.structuredContent.agenda.9", "Standup");

    app.post("/mcp")
        .token(&token)
        .json(call(
            4,
            "set_note",
            json!({ "date": "2026-06-07", "hour": 9, "text": "- who\n- what" }),
        ))
        .await
        .assert_json_path("result.structuredContent.slotNotes.9", "- who\n- what");

    app.post("/mcp")
        .token(&token)
        .json(call(5, "list_days", json!({})))
        .await
        .assert_json_count_at("result.structuredContent.days", 1)
        .assert_json_path("result.structuredContent.days.0.openItems", 0);

    app.post("/mcp")
        .token(&token)
        .json(call(6, "remove_check_item", json!({ "date": "2026-06-07", "id": id })))
        .await
        .assert_json_count_at("result.structuredContent.checkItems", 0);

    app.get("/days/2026-06-07")
        .acting_as(&user)
        .await
        .assert_json_path("entry.agenda.9", "Standup");

    app.get("/days/2026-06-07")
        .acting_as(&other)
        .await
        .assert_json_path("entry.checkItems.0.id", "item-1");

    Ok(())
}

#[laravel::test]
async fn bad_arguments_come_back_as_tool_errors(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let token = token_for(&user).await?;

    app.post("/mcp")
        .token(&token)
        .json(call(
            1,
            "set_agenda",
            json!({ "date": "tomorrow", "hour": 9, "text": "x" }),
        ))
        .await
        .assert_ok()
        .assert_json_path("result.isError", true);

    app.post("/mcp")
        .token(&token)
        .json(call(
            2,
            "update_check_item",
            json!({ "date": "2026-06-07", "id": "missing" }),
        ))
        .await
        .assert_json_path("result.isError", true);

    app.post("/mcp")
        .token(&token)
        .json(json!({ "jsonrpc": "2.0", "id": 3, "method": "resources/list" }))
        .await
        .assert_json_path("error.code", -32601);

    Ok(())
}
