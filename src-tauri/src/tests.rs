use crate::db::{run, Result};
use rusqlite::Connection;
use serde_json::{json, Value};

fn change(c: &mut Connection, data: Value) -> Result<Value> {
    let s = run(c, false, None, None)?;
    run(
        c,
        false,
        s["revision"].as_i64(),
        Some(serde_json::from_value(data)?),
    )
}

#[test]
fn admins_work_shifts_holidays_and_shift_closing() -> Result<()> {
    let mut c = Connection::open_in_memory()?;
    let d = "2026-12-29";
    let data = change(
        &mut c,
        json!({"type":"admin","name":"Анна","phone":"+79001112233","color":0}),
    )?;
    let a1 = data["admins"][0]["id"].as_i64().unwrap();
    let data = change(
        &mut c,
        json!({"type":"admin","name":"Мария","phone":"","color":1}),
    )?;
    let a2 = data["admins"].as_array().unwrap().iter().find(|a| a["name"] == "Мария").unwrap()["id"].as_i64().unwrap();

    // Split 7+7 shifts and custom short shift
    change(
        &mut c,
        json!({"type":"work_shift","day":d,"admin":a1,"start":"08:00","finish":"15:00","kind":"morning","note":""}),
    )?;
    change(
        &mut c,
        json!({"type":"work_shift","day":d,"admin":a2,"start":"15:00","finish":"22:00","kind":"evening","note":"Подмена"}),
    )?;
    let data = change(
        &mut c,
        json!({"type":"work_shift","day":"2026-12-30","admin":a1,"start":"10:00","finish":"14:00","kind":"custom","note":"4 часа"}),
    )?;
    assert_eq!(data["work_shifts"].as_array().unwrap().len(), 3);
    assert!(change(
        &mut c,
        json!({"type":"work_shift","day":d,"admin":a1,"start":"15:00","finish":"08:00","kind":"custom"})
    )
    .is_err());

    // Holiday flag
    let data = change(
        &mut c,
        json!({"type":"set_holiday","day":"2026-12-31","title":"Новый год","closed":true}),
    )?;
    assert_eq!(data["holidays"].as_array().unwrap().len(), 1);
    let data = change(&mut c, json!({"type":"delete_holiday","day":"2026-12-31"}))?;
    assert!(data["holidays"].as_array().unwrap().is_empty());

    // Open & close cash shift attributed to admins
    let data = change(&mut c, json!({"type":"open_shift","admin":a1}))?;
    assert_eq!(data["shifts"][0]["opened_by"], json!(a1));
    let data = change(
        &mut c,
        json!({"type":"close_shift","admin":a2,"close_status":"ok","close_note":"Всё ровно"}),
    )?;
    assert_eq!(data["shifts"][0]["closed_by"], json!(a2));
    assert_eq!(data["shifts"][0]["close_status"], json!("ok"));
    assert_eq!(data["shifts"][0]["close_note"], json!("Всё ровно"));

    // Deleting an admin used in shifts archives them instead of breaking references
    let data = change(&mut c, json!({"type":"delete_admin","id":a1}))?;
    let a1_row = data["admins"].as_array().unwrap().iter().find(|a| a["id"] == a1).unwrap();
    assert_eq!(a1_row["active"], json!(0));
    Ok(())
}

#[test]
fn demo_is_seeded_once_and_work_is_empty() -> Result<()> {
    for demo in [true, false] {
        let mut c = Connection::open_in_memory()?;
        let data = run(&mut c, demo, None, None)?;
        assert_eq!(data, run(&mut c, demo, None, None)?);
        for key in [
            "notes", "rentals", "clients", "passes", "visits", "shifts", "lessons",
            "clubs", "club_rules", "invoices", "admins", "work_shifts", "holidays",
        ] {
            assert_eq!(data[key].as_array().unwrap().is_empty(), !demo);
        }
    }
    Ok(())
}

#[test]
fn rental_is_independent_and_teacher_conflicts_are_checked() -> Result<()> {
    let mut c = Connection::open_in_memory()?;
    let mut rental = json!({"type":"rental","day":"2027-01-02","start":"12:00","finish":"14:00",
        "customer":"Тест","phone":"+70000000000","memo":""});
    let lesson = json!({"type":"lesson","day":"2027-01-02","start":"13:30","finish":"15:00",
        "activity":{"name":"Рисование","teacher":"Анна","icon":"art","capacity":5}});
    let same_teacher = json!({"type":"lesson","day":"2027-01-02","start":"14:00","finish":"15:30",
        "activity":{"name":"Лепка","teacher":"  анна  ","icon":"art","capacity":5}});
    let data = change(&mut c, rental.clone())?;
    assert_eq!(data["clients"], json!([]));
    assert_eq!(data["notes"], json!([]));
    assert_eq!(data["rentals"][0]["day"], "2027-01-02");
    change(&mut c, lesson)?;
    assert!(change(&mut c, same_teacher).is_err());
    rental["id"] = json!(1);
    rental["memo"] = json!("новый комментарий");
    change(&mut c, rental.clone())?;
    rental["id"] = Value::Null;
    rental["day"] = json!("2028-01-02");
    change(&mut c, rental.clone())?;
    let data = change(&mut c, json!({"type":"delete_rental","id":1}))?;
    assert_eq!(data["rentals"].as_array().unwrap().len(), 1);
    rental["start"] = json!("15:00");
    rental["finish"] = json!("14:00");
    assert!(change(&mut c, rental).is_err());
    Ok(())
}

#[test]
fn sale_is_atomic_and_visits_use_quota() -> Result<()> {
    let mut c = Connection::open_in_memory()?;
    let today = chrono::Local::now().date_naive();
    let mut sale = json!({"type":"sale","person":{"name":"Мария","phone":"1234567890","guardian":""},
          "club":1,"days":30,"start":today,"quota":1,"amount":500,"payment":"card"});
    assert!(change(&mut c, sale.clone()).is_err());
    change(&mut c, json!({"type":"open_shift"}))?;
    change(&mut c, json!({"type":"club","activity":{"name":"Йога","teacher":"Анна","icon":"yoga","capacity":10}}))?;
    // Gym cannot have visit quota; group cannot be unlimited.
    assert!(change(&mut c, json!({"type":"sale","person":{"name":"Иван","phone":"1234567890","guardian":""},
        "club":Value::Null,"days":30,"start":today,"quota":5,"amount":500,"payment":"card"})).is_err());
    assert!(change(&mut c, json!({"type":"sale","person":{"name":"Иван","phone":"1234567890","guardian":""},
        "club":1,"days":60,"start":today,"quota":Value::Null,"amount":500,"payment":"card"})).is_err());
    sale["club"] = json!(999);
    assert!(change(&mut c, sale.clone()).is_err());
    let data = run(&mut c, false, None, None)?;
    assert_eq!(data["clients"], json!([]));
    sale["club"] = json!(1);
    let data = change(&mut c, sale.clone())?;
    assert_eq!(data["passes"][0]["shift"], 1);
    sale["client"] = json!(10001);
    assert!(change(&mut c, sale).is_err());
    let today = chrono::Local::now().date_naive();
    let orig_finish = (today + chrono::Duration::days(29)).to_string();
    let freeze_bad = json!({"type":"freeze","id":1,"from":today + chrono::Duration::days(3),"to":today});
    assert!(change(&mut c, freeze_bad).is_err());
    assert!(change(&mut c, json!({"type":"freeze","id":1})).is_err());
    let freeze_range = json!({"type":"freeze","id":1,"from":today,"to":today + chrono::Duration::days(4)});
    let visit = json!({"type":"visit","pass":1});
    let frozen_data = change(&mut c, freeze_range)?;
    assert_eq!(
        frozen_data["passes"][0]["finish"].as_str(),
        Some((today + chrono::Duration::days(34)).to_string().as_str())
    );
    assert!(change(&mut c, visit.clone()).is_err());
    let unfrozen = change(&mut c, json!({"type":"freeze","id":1}))?;
    assert_eq!(unfrozen["passes"][0]["finish"].as_str(), Some(orig_finish.as_str()));
    assert!(unfrozen["passes"][0]["frozen"].is_null());
    assert!(unfrozen["passes"][0]["frozen_until"].is_null());
    let future_freeze = json!({"type":"freeze","id":1,"from":today + chrono::Duration::days(2),"to":today + chrono::Duration::days(5)});
    let future_data = change(&mut c, future_freeze)?;
    assert_eq!(
        future_data["passes"][0]["finish"].as_str(),
        Some((today + chrono::Duration::days(33)).to_string().as_str())
    );
    change(&mut c, visit.clone())?;
    change(&mut c, json!({"type":"undo_visit","id":1}))?;
    let cancelled = change(&mut c, json!({"type":"freeze","id":1}))?;
    assert_eq!(cancelled["passes"][0]["finish"].as_str(), Some(orig_finish.as_str()));
    let visited = change(&mut c, visit.clone())?;
    let vid = visited["visits"][0]["id"].as_i64().unwrap();
    assert!(change(&mut c, visit.clone()).is_err());
    change(&mut c, json!({"type":"undo_visit","id":vid}))?;
    change(&mut c, visit)?;
    change(&mut c, json!({"type":"close_shift"}))?;
    assert!(change(&mut c, json!({"type":"close_shift"})).is_err());
    Ok(())
}

#[test]
fn expired_group_pass_can_be_marked_as_overdue() -> Result<()> {
    let mut c = Connection::open_in_memory()?;
    let today = chrono::Local::now().date_naive();
    change(&mut c, json!({"type":"open_shift"}))?;
    change(
        &mut c,
        json!({
            "type":"club",
            "activity":{"name":"Живопись","teacher":"Мария","icon":"art","capacity":10}
        }),
    )?;
    change(
        &mut c,
        json!({
            "type":"sale",
            "person":{"name":"Пётр","phone":"1234567890","guardian":""},
            "club":1,
            "start":today - chrono::Duration::days(65),
            "days":60,
            "quota":1,
            "amount":3200,
            "payment":"card"
        }),
    )?;
    let marked = change(&mut c, json!({"type":"visit","pass":1}))?;
    let visit_day = marked["visits"][0]["day"].as_str().unwrap();
    let pass_finish = marked["passes"][0]["finish"].as_str().unwrap();
    assert!(visit_day > pass_finish);
    assert!(change(&mut c, json!({"type":"visit","pass":1})).is_err());

    // Unlimited expired pass must still be rejected.
    change(
        &mut c,
        json!({
            "type":"sale",
            "person":{"name":"Ольга","phone":"9999999999","guardian":""},
            "club":null,
            "start":today - chrono::Duration::days(40),
            "days":30,
            "quota":null,
            "amount":4800,
            "payment":"cash"
        }),
    )?;
    assert!(change(&mut c, json!({"type":"visit","pass":2})).is_err());
    Ok(())
}

#[test]
fn group_attendance_uses_the_selected_lesson_and_can_be_reversed() -> Result<()> {
    let mut c = Connection::open_in_memory()?;
    let today = chrono::Local::now().date_naive();
    let _ = run(&mut c, true, None, None)?;
    let add = |c: &mut Connection, day: chrono::NaiveDate| {
        let s = run(c, true, None, None)?;
        run(
            c,
            true,
            s["revision"].as_i64(),
            Some(serde_json::from_value(json!({
                "type":"lesson","club":4,"day":day,"start":"21:00","finish":"22:00",
                "activity":{"name":"Йога","teacher":"Анна Белова","icon":"yoga","capacity":12}
            }))?),
        )
    };
    let _ = add(&mut c, today)?;
    let data = add(&mut c, today + chrono::Duration::days(1))?;
    let lessons = data["lessons"].as_array().unwrap();
    let lesson = |day| {
        lessons
            .iter()
            .find(|l| l["club"] == 4 && l["day"] == json!(day) && l["start"] == "21:00")
            .unwrap()["id"]
            .clone()
    };
    let start = json!({"type":"sale","client":10002,"club":4,"start":today,
        "days":30,"quota":1,"amount":500,"payment":"card"});
    let s = run(&mut c, true, None, None)?;
    let sold = run(&mut c, true, s["revision"].as_i64(), Some(serde_json::from_value(start)?))?;
    let pass = &sold["passes"][0]["id"];
    let mark = json!({"type":"visit","pass":pass,"lesson":lesson(today)});
    let wrong = json!({"type":"visit","pass":pass,"lesson":null});
    assert!(run(&mut c, true, sold["revision"].as_i64(), Some(serde_json::from_value(wrong)?)).is_err());
    let future = lesson(today + chrono::Duration::days(1));
    let future_visit = json!({"type":"visit","pass":pass,"lesson":future});
    assert!(run(&mut c, true, sold["revision"].as_i64(), Some(serde_json::from_value(future_visit)?)).is_err());

    let marked = run(&mut c, true, sold["revision"].as_i64(), Some(serde_json::from_value(mark.clone())?))?;
    let visit = &marked["visits"][0];
    assert_eq!(visit["pass"], *pass);
    assert_eq!(visit["lesson"], mark["lesson"]);
    assert!(run(&mut c, true, marked["revision"].as_i64(), Some(serde_json::from_value(mark.clone())?)).is_err());
    let undone = run(&mut c, true, marked["revision"].as_i64(), Some(serde_json::from_value(json!({"type":"undo_visit","id":visit["id"]}))?))?;
    assert_eq!(undone["visits"], sold["visits"]);
    run(&mut c, true, undone["revision"].as_i64(), Some(serde_json::from_value(mark)?))?;
    Ok(())
}

#[test]
fn cancellation_releases_slot_and_restore_checks_conflicts() -> Result<()> {
    let mut c = Connection::open_in_memory()?;
    let today = chrono::Local::now().date_naive();
    let initial = run(&mut c, true, None, None)?;
    let data = run(
        &mut c,
        true,
        initial["revision"].as_i64(),
        Some(serde_json::from_value(json!({
            "type":"lesson","club":4,"day":today,"start":"21:00","finish":"22:00",
            "activity":{"name":"Йога","teacher":"Анна Белова","icon":"yoga","capacity":12}
        }))?),
    )?;
    let yoga = data["lessons"].as_array().unwrap().iter()
        .find(|l| l["club"] == 4 && l["day"] == json!(today) && l["start"] == "21:00").unwrap();
    let id = &yoga["id"];
    let pass = data["passes"].as_array().unwrap().iter()
        .find(|p| p["club"] == 4).unwrap();
    let mark = json!({"type":"visit","lesson":id,"pass":pass["id"]});
    let cancel = json!({"type":"set_lesson_cancelled","id":id,"cancelled":true});
    let restore = json!({"type":"set_lesson_cancelled","id":id,"cancelled":false});
    let replacement = json!({"type":"lesson","day":today,"start":yoga["start"],"finish":yoga["finish"],
        "activity":{"name":"Замена","teacher":yoga["teacher"],"icon":"study","capacity":8}});
    assert!(change(&mut c, replacement.clone()).is_err());
    let cancelled = change(&mut c, cancel.clone())?;
    assert_eq!(cancelled["visits"], data["visits"]);
    assert!(change(&mut c, mark.clone()).is_err());
    let substituted = change(&mut c, replacement)?;
    assert!(change(&mut c, restore.clone()).is_err());
    change(&mut c, json!({"type":"delete_lesson","id":substituted["lessons"][0]["id"]}))?;
    let restored = change(&mut c, restore)?;
    assert_eq!(restored["lessons"], data["lessons"]);
    change(&mut c, mark)?;
    assert!(change(&mut c, cancel).is_err());
    Ok(())
}

#[test]
fn existing_lessons_remain_scheduled_after_migration() -> Result<()> {
    let mut c = Connection::open_in_memory()?;
    let data = run(&mut c, true, None, None)?;
    c.execute_batch("ALTER TABLE lessons DROP COLUMN cancelled")?;
    let migrated = run(&mut c, true, None, None)?;
    assert_eq!(migrated, data);
    Ok(())
}

#[test]
fn direct_group_visits_use_the_clock_and_are_scoped_to_the_group() -> Result<()> {
    let mut c = Connection::open_in_memory()?;
    let today = chrono::Local::now().date_naive();
    let data = run(&mut c, true, None, None)?;
    let past = data["lessons"].as_array().unwrap().iter()
        .find(|l| l["club"] == 4 && l["day"] == json!(today - chrono::Duration::days(2))).unwrap();
    let pass = data["passes"].as_array().unwrap().iter()
        .find(|p| p["client"] == 10005 && p["club"] == 4).unwrap();
    assert!(change(&mut c, json!({"type":"visit","pass":pass["id"],"lesson":past["id"]})).is_err());

    // The demo client has already checked into the gym. Two different groups are independent.
    for idx in 1..=2 {
        let activity = json!({"name":format!("Клуб тест {idx}"),"teacher":"Тест","icon":"art","capacity":8});
        let created = change(&mut c, json!({"type":"club","activity":activity}))?;
        let id = created["clubs"][0]["id"].as_i64().unwrap();
        let sold = change(&mut c, json!({"type":"sale","client":10002,"club":id,"start":today,
            "days":7,"quota":4,"amount":500,"payment":"card"}))?;
        let mark = json!({"type":"visit","lesson":null,"pass":sold["passes"][0]["id"]});
        let before = chrono::Local::now().format("%Y-%m-%dT%H:%M:%S").to_string();
        let data = change(&mut c, mark.clone())?;
        let after = chrono::Local::now().format("%Y-%m-%dT%H:%M:%S").to_string();
        let visit = &data["visits"][0];
        let stamp = visit["recorded"].as_str().unwrap();
        assert!(stamp >= before.as_str() && stamp <= after.as_str());
        assert_eq!(visit["day"], json!(today));
        assert!(visit["lesson"].is_null());
        assert_eq!(data["lessons"], sold["lessons"]);
        let second = change(&mut c, mark.clone())?;
        assert_eq!(second["visits"].as_array().unwrap().len(), data["visits"].as_array().unwrap().len() + 1);
        let undone_second = change(&mut c, json!({"type":"undo_visit","id":second["visits"][0]["id"]}))?;
        let undone = change(&mut c, json!({"type":"undo_visit","id":visit["id"]}))?;
        assert_eq!(undone_second["visits"], data["visits"]);
        assert_eq!(undone["visits"], sold["visits"]);
        change(&mut c, mark)?;
    }
    Ok(())
}

#[test]
fn demo_seeds_ten_groups_and_weekly_schedule() -> Result<()> {
    use chrono::Datelike;
    let mut c = Connection::open_in_memory()?;
    let today = chrono::Local::now().date_naive();
    let data = run(&mut c, true, None, None)?;

    let clubs = data["clubs"].as_array().unwrap();
    assert_eq!(clubs.len(), 10);

    // Every day has lessons for Группа с Анной (10) and Живопись (2, 16:00 except Saturday morning).
    let lessons = data["lessons"].as_array().unwrap();
    for offset in 0..7 {
        let d = today + chrono::Duration::days(offset);
        let ds = json!(d);
        let anna_has = lessons.iter().any(|l| l["day"] == ds && l["club"] == 10);
        assert!(anna_has, "Группа с Анной должна быть каждый день ({d})");
        let expected_art_start = if d.weekday() == chrono::Weekday::Sat {
            "10:00"
        } else {
            "16:00"
        };
        let art_has = lessons
            .iter()
            .any(|l| l["day"] == ds && l["club"] == 2 && l["start"] == expected_art_start);
        assert!(art_has, "Живопись должна быть в {expected_art_start} ({d})");
    }
    Ok(())
}

#[test]
fn club_rules_handle_week_all_conflicts_and_delete() -> Result<()> {
    use chrono::Datelike;
    let mut c = Connection::open_in_memory()?;
    let today = chrono::Local::now().date_naive();
    let _ = run(&mut c, false, None, None)?;
    let created = change(
        &mut c,
        json!({"type":"club","activity":{"name":"Акробатика","teacher":"Олег","icon":"fitness","capacity":10}}),
    )?;
    let club_id = created["clubs"][0]["id"].as_i64().unwrap();

    // Add single-week rule for Mon and Wed of current week
    let monday = today - chrono::Duration::days(today.weekday().num_days_from_monday() as i64);
    let wed = monday + chrono::Duration::days(2);
    let week_data = change(
        &mut c,
        json!({"type":"add_club_rule","club":club_id,"weekdays":[1,3],"start":"15:00","finish":"16:00",
            "teacher":"Олег","capacity":10,"scope":"week","day":today}),
    )?;
    assert!(week_data["club_rules"].as_array().unwrap().is_empty());
    let added_week = week_data["lessons"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|l| l["club"] == json!(club_id))
        .count();
    assert_eq!(added_week, 2);

    // Add recurring rule for all weeks on Fri (weekday 5)
    let all_data = change(
        &mut c,
        json!({"type":"add_club_rule","club":club_id,"weekdays":[5],"start":"17:00","finish":"18:00",
            "teacher":"Олег","capacity":10,"scope":"all","day":today}),
    )?;
    let rule_id = all_data["club_rules"][0]["id"].as_i64().unwrap();
    let recurring_lessons: Vec<_> = all_data["lessons"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|l| l["rule"] == json!(rule_id))
        .collect();
    assert!(recurring_lessons.len() >= 10);

    // Reject conflicting recurring rule for same club/time/weekday
    assert!(change(
        &mut c,
        json!({"type":"add_club_rule","club":club_id,"weekdays":[5],"start":"17:30","finish":"18:30",
            "teacher":"Другой","capacity":8,"scope":"all","day":today})
    )
    .is_err());

    // Cancel one upcoming Friday and verify it stays cancelled across re-runs
    let first_fri_id = recurring_lessons[0]["id"].as_i64().unwrap();
    let cancelled = change(
        &mut c,
        json!({"type":"set_lesson_cancelled","id":first_fri_id,"cancelled":true}),
    )?;
    assert_eq!(
        cancelled["lessons"]
            .as_array()
            .unwrap()
            .iter()
            .find(|l| l["id"] == json!(first_fri_id))
            .unwrap()["cancelled"],
        1
    );

    // Delete recurring rule -> removes future unvisited occurrences, leaves week-only lessons intact
    let after_del = change(&mut c, json!({"type":"delete_club_rule","id":rule_id}))?;
    assert!(after_del["club_rules"].as_array().unwrap().is_empty());
    assert!(after_del["lessons"]
        .as_array()
        .unwrap()
        .iter()
        .all(|l| l["rule"] != json!(rule_id)));
    assert!(after_del["lessons"]
        .as_array()
        .unwrap()
        .iter()
        .any(|l| l["day"] == json!(wed) && l["club"] == json!(club_id)));
    Ok(())
}

#[test]
fn repeat_visits_respect_quota_24_limit_distinct_capacity_and_migrate() -> Result<()> {
    let mut c = Connection::open_in_memory()?;
    let today = chrono::Local::now().date_naive();
    let _ = run(&mut c, false, None, None)?;
    change(&mut c, json!({"type":"open_shift"}))?;
    let club = change(
        &mut c,
        json!({"type":"club","activity":{"name":"Студия","teacher":"Анна","icon":"art","capacity":1}}),
    )?;
    let club_id = club["clubs"][0]["id"].as_i64().unwrap();
    let lesson_data = change(
        &mut c,
        json!({"type":"lesson","club":club_id,"day":today,"start":"12:00","finish":"13:00",
            "activity":{"name":"Студия","teacher":"Анна","icon":"art","capacity":1}}),
    )?;
    let lesson_id = lesson_data["lessons"][0]["id"].as_i64().unwrap();
    let s1 = change(
        &mut c,
        json!({"type":"sale","person":{"name":"Анна Первая","phone":"+79001112233","guardian":""},
            "club":club_id,"start":today,"days":30,"quota":30,"amount":5000,"payment":"card"}),
    )?;
    let p1 = s1["passes"][0]["id"].as_i64().unwrap();
    let s2 = change(
        &mut c,
        json!({"type":"sale","person":{"name":"Борис Второй","phone":"+79001112244","guardian":""},
            "club":club_id,"start":today,"days":30,"quota":10,"amount":3000,"payment":"card"}),
    )?;
    let p2 = s2["passes"][0]["id"].as_i64().unwrap();

    // First client can check in 24 times even when capacity=1; second client is still blocked by room capacity.
    for _ in 0..24 {
        change(&mut c, json!({"type":"visit","pass":p1,"lesson":lesson_id}))?;
    }
    assert!(change(&mut c, json!({"type":"visit","pass":p1,"lesson":lesson_id})).is_err());
    assert!(change(&mut c, json!({"type":"visit","pass":p2,"lesson":lesson_id})).is_err());

    // Undo one visit -> allows checking in once more.
    let snap = run(&mut c, false, None, None)?;
    let last_visit = snap["visits"][0]["id"].as_i64().unwrap();
    change(&mut c, json!({"type":"undo_visit","id":last_visit}))?;
    change(&mut c, json!({"type":"visit","pass":p1,"lesson":lesson_id}))?;
    Ok(())
}

#[test]
fn migration_drops_legacy_visit_unique_constraints() -> Result<()> {
    let mut c = Connection::open_in_memory()?;
    let today = chrono::Local::now().date_naive();
    let _ = run(&mut c, false, None, None)?;
    change(&mut c, json!({"type":"open_shift"}))?;
    change(&mut c, json!({"type":"club","activity":{"name":"Йога","teacher":"Анна","icon":"yoga","capacity":10}}))?;
    let sale = change(
        &mut c,
        json!({"type":"sale","person":{"name":"Мария","phone":"1234567890","guardian":""},
            "club":1,"days":60,"start":today,"quota":5,"amount":500,"payment":"card"}),
    )?;
    let pass_id = sale["passes"][0]["id"].as_i64().unwrap();
    change(&mut c, json!({"type":"visit","pass":pass_id}))?;

    // Recreate legacy table with UNIQUE (pass, lesson) + one_entry index.
    c.execute_batch(
        "CREATE TABLE visits_old (
             id INTEGER PRIMARY KEY, pass INTEGER NOT NULL REFERENCES passes,
             lesson INTEGER REFERENCES lessons, day TEXT NOT NULL, recorded TEXT NOT NULL,
             UNIQUE (pass, lesson)
         );
         INSERT INTO visits_old SELECT * FROM visits;
         DROP TABLE visits;
         ALTER TABLE visits_old RENAME TO visits;
         CREATE UNIQUE INDEX one_entry ON visits(pass,day) WHERE lesson IS NULL;",
    )?;

    // Running db::run migrates seamlessly and allows a second visit on the same day.
    let after = change(&mut c, json!({"type":"visit","pass":pass_id}))?;
    assert_eq!(after["visits"].as_array().unwrap().len(), 2);
    Ok(())
}

#[test]
fn delete_club_and_client_remove_unused_and_archive_used() -> Result<()> {
    let mut c = Connection::open_in_memory()?;
    let today = chrono::Local::now().date_naive();
    let _ = run(&mut c, false, None, None)?;
    change(&mut c, json!({"type":"open_shift"}))?;

    // Unused club with rules and future lessons is deleted completely.
    let c1 = change(
        &mut c,
        json!({"type":"club","activity":{"name":"Временная","teacher":"Олег","icon":"study","capacity":8}}),
    )?;
    let c1_id = c1["clubs"][0]["id"].as_i64().unwrap();
    change(
        &mut c,
        json!({"type":"add_club_rule","club":c1_id,"weekdays":[1,3],"start":"10:00","finish":"11:00",
            "teacher":"Олег","capacity":8,"scope":"all","day":today}),
    )?;
    let after_c1 = change(&mut c, json!({"type":"delete_club","id":c1_id}))?;
    assert!(after_c1["clubs"].as_array().unwrap().is_empty());
    assert!(after_c1["club_rules"].as_array().unwrap().is_empty());
    assert!(after_c1["lessons"].as_array().unwrap().is_empty());

    // Unused client is deleted completely.
    let cl1 = change(
        &mut c,
        json!({"type":"client","person":{"name":"Пустой Клиент","phone":"+79001112233","guardian":""}}),
    )?;
    let cl1_id = cl1["clients"][0]["id"].as_i64().unwrap();
    let after_cl1 = change(&mut c, json!({"type":"delete_client","id":cl1_id}))?;
    assert!(after_cl1["clients"].as_array().unwrap().is_empty());

    // Used club and used client are archived (active=0) to preserve passes/visits/history.
    let c2 = change(
        &mut c,
        json!({"type":"club","activity":{"name":"С историей","teacher":"Анна","icon":"yoga","capacity":10}}),
    )?;
    let c2_id = c2["clubs"][0]["id"].as_i64().unwrap();
    change(
        &mut c,
        json!({"type":"add_club_rule","club":c2_id,"weekdays":[2,4],"start":"18:00","finish":"19:00",
            "teacher":"Анна","capacity":10,"scope":"all","day":today}),
    )?;
    let sold = change(
        &mut c,
        json!({"type":"sale","person":{"name":"Клиент С Продажей","phone":"+79004445566","guardian":""},
            "club":c2_id,"start":today,"days":30,"quota":4,"amount":3000,"payment":"card"}),
    )?;
    let cl2_id = sold["clients"][0]["id"].as_i64().unwrap();
    let after_c2 = change(&mut c, json!({"type":"delete_club","id":c2_id}))?;
    assert_eq!(after_c2["clubs"][0]["active"], json!(0));
    assert!(after_c2["club_rules"].as_array().unwrap().is_empty());
    assert!(after_c2["lessons"].as_array().unwrap().is_empty());
    assert_eq!(after_c2["passes"][0]["club"], json!(c2_id));

    // Re-creating a club with an archived name gives a clear error.
    assert!(change(
        &mut c,
        json!({"type":"club","activity":{"name":"С историей","teacher":"Другой","icon":"art","capacity":6}})
    )
    .is_err());

    let after_cl2 = change(&mut c, json!({"type":"delete_client","id":cl2_id}))?;
    assert_eq!(after_cl2["clients"][0]["active"], json!(0));
    assert_eq!(after_cl2["passes"][0]["client"], json!(cl2_id));

    // Deleting a club with visited past lessons keeps the visited lesson and archives the club.
    let c3 = change(
        &mut c,
        json!({"type":"club","activity":{"name":"С посещениями","teacher":"Игорь","icon":"fitness","capacity":10}}),
    )?;
    let c3_id = c3["clubs"][0]["id"].as_i64().unwrap();
    let l3 = change(
        &mut c,
        json!({"type":"lesson","club":c3_id,"day":today,"start":"12:00","finish":"13:00",
            "activity":{"name":"С посещениями","teacher":"Игорь","icon":"fitness","capacity":10}}),
    )?;
    let l3_id = l3["lessons"][0]["id"].as_i64().unwrap();
    let s3 = change(
        &mut c,
        json!({"type":"sale","client":cl2_id,"club":c3_id,"start":today,"days":30,"quota":4,"amount":2000,"payment":"cash"}),
    )?;
    let p3_id = s3["passes"][0]["id"].as_i64().unwrap();
    change(&mut c, json!({"type":"visit","pass":p3_id,"lesson":l3_id}))?;
    let after_c3 = change(&mut c, json!({"type":"delete_club","id":c3_id}))?;
    let c3_row = after_c3["clubs"].as_array().unwrap().iter().find(|x| x["id"] == json!(c3_id)).unwrap();
    assert_eq!(c3_row["active"], json!(0));
    assert!(after_c3["lessons"].as_array().unwrap().iter().any(|l| l["id"] == json!(l3_id)));
    Ok(())
}

#[test]
fn migration_adds_active_column_to_clients_and_clubs() -> Result<()> {
    let mut c = Connection::open_in_memory()?;
    let data = run(&mut c, true, None, None)?;
    c.execute_batch(
        "ALTER TABLE clients DROP COLUMN active;
         ALTER TABLE clubs DROP COLUMN active;",
    )?;
    let migrated = run(&mut c, true, None, None)?;
    assert_eq!(migrated, data);
    Ok(())
}
