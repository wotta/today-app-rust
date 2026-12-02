use laravel::model::create;

use crate::models::{Day, DayContent, User};

/// The stored content of one of the user's days, or an empty day when nothing is stored.
pub async fn find(user: &User, date: &str) -> laravel::Result<Option<Day>> {
    user.days().filter(Day::date.eq(date)).first().await
}

/// Replace a day's content. An empty day is removed rather than stored, so it returns `None`.
pub async fn save(user: &User, date: &str, content: DayContent) -> laravel::Result<Option<Day>> {
    if content.is_empty() {
        user.days().filter(Day::date.eq(date)).delete().await?;

        return Ok(None);
    }

    let day = Day::update_or_create(
        Day::user_id.eq(user.id) & Day::date.eq(date),
        create!(Day { content, .. }),
    )
    .await?;

    Ok(Some(day))
}

/// Load a day, apply `change` to its content, and save the result.
pub async fn change(
    user: &User,
    date: &str,
    change: impl FnOnce(&mut DayContent),
) -> laravel::Result<Option<Day>> {
    let mut content = find(user, date).await?.map(|day| day.content).unwrap_or_default();

    change(&mut content);

    save(user, date, content).await
}
