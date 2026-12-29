use chrono::{Datelike, Duration, Local, NaiveDate, NaiveTime};
use rusqlite::{params, types::ValueRef, Connection, OptionalExtension, TransactionBehavior};
use serde::Deserialize;
use serde_json::{json, Map, Value};

pub type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

#[derive(Deserialize)]
pub struct Person {
    name: String,
    phone: String,
    guardian: String,
    #[serde(default)]
    birth: String,
    #[serde(default)]
    card: String,
}

#[derive(Deserialize)]
pub struct Activity {
    name: String,
    teacher: String,
    icon: String,
    capacity: u16,
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Action {
    OpenShift {
        #[serde(default)]
        admin: Option<i64>,
    },
    CloseShift {
        #[serde(default)]
        admin: Option<i64>,
        #[serde(default)]
        close_status: Option<String>,
        #[serde(default)]
        close_note: Option<String>,
    },
    Admin {
        id: Option<i64>,
        name: String,
        #[serde(default)]
        phone: String,
        #[serde(default)]
        color: u8,
        #[serde(default = "default_true")]
        active: bool,
    },
    DeleteAdmin {
        id: i64,
    },
    WorkShift {
        id: Option<i64>,
        day: NaiveDate,
        admin: i64,
        start: String,
        finish: String,
        kind: String,
        #[serde(default)]
        note: String,
    },
    DeleteWorkShift {
        id: i64,
    },
    SetHoliday {
        day: NaiveDate,
        title: String,
        #[serde(default)]
        closed: bool,
    },
    DeleteHoliday {
        day: NaiveDate,
    },
    Note {
        id: Option<i64>,
        day: NaiveDate,
        body: String,
    },
    Rental {
        id: Option<i64>,
        day: NaiveDate,
        start: String,
        finish: String,
        customer: String,
        phone: String,
        memo: String,
    },
    DeleteRental {
        id: i64,
    },
    ToggleNote {
        id: i64,
    },
    DeleteNote {
        id: i64,
    },
    Client {
        id: Option<i64>,
        person: Person,
    },
    DeleteClient {
        id: i64,
    },
    Memo {
        id: i64,
        body: String,
    },
    Club {
        id: Option<i64>,
        activity: Activity,
    },
    DeleteClub {
        id: i64,
    },
    AddClubRule {
        club: i64,
        weekdays: Vec<u8>,
        start: String,
        finish: String,
        teacher: String,
        capacity: u16,
        scope: String,
        day: NaiveDate,
    },
    DeleteClubRule {
        id: i64,
    },
    Lesson {
        id: Option<i64>,
        day: NaiveDate,
        start: String,
        finish: String,
        club: Option<i64>,
        activity: Activity,
    },
    DeleteLesson {
        id: i64,
    },
    SetLessonCancelled {
        id: i64,
        cancelled: bool,
    },
    Sale {
        client: Option<i64>,
        person: Option<Person>,
        club: Option<i64>,
        start: NaiveDate,
        days: u16,
        quota: Option<u16>,
        amount: u32,
        payment: String,
    },
    Freeze {
        id: i64,
        #[serde(default)]
        from: Option<NaiveDate>,
        #[serde(default)]
        to: Option<NaiveDate>,
    },
    Visit {
        pass: i64,
        lesson: Option<i64>,
    },
    UndoVisit {
        id: i64,
    },
    Invoice {
        day: NaiveDate,
        company: String,
        number: String,
        amount: u32,
        memo: String,
    },
}

fn default_true() -> bool {
    true
}

fn check(cond: bool, message: &'static str) -> Result<()> {
    if !cond {
        return Err(message.into());
    }
    Ok(())
}

fn required(s: &str) -> Result<&str> {
    let v = s.trim();
    check(
        !v.is_empty() && v.chars().count() <= 500,
        "Заполните обязательные поля (до 500 символов)",
    )?;
    Ok(v)
}

fn date_ok(date: NaiveDate) -> Result<()> {
    check(
        (1900..=2200).contains(&date.year()),
        "Допустимы даты с 1900 по 2200 год",
    )
}

fn date(s: &str) -> Result<NaiveDate> {
    Ok(s.parse()?)
}

fn validate_phone(phone: &str) -> Result<()> {
    let digits = phone.chars().filter(char::is_ascii_digit).count();
    check((5..=15).contains(&digits), "Проверьте номер телефона")
}

// Compare in Rust so that Cyrillic case and extra spaces match reliably.
fn same_name(a: &str, b: &str) -> bool {
    a.split_whitespace()
        .map(str::to_lowercase)
        .eq(b.split_whitespace().map(str::to_lowercase))
}
struct Slot<'a> {
    day: NaiveDate,
    start: &'a str,
    finish: &'a str,
}
fn check_time_range(day: NaiveDate, start: &str, finish: &str) -> Result<()> {
    date_ok(day)?;
    let t1 = NaiveTime::parse_from_str(start, "%H:%M")?;
    let t2 = NaiveTime::parse_from_str(finish, "%H:%M")?;
    check(
        t2 > t1 && start.len() == 5 && finish.len() == 5,
        "Укажите время окончания позже начала",
    )
}
fn available(
    c: &Connection,
    slot: Slot<'_>,
    lesson_id: Option<i64>,
    teacher: &str,
    club: Option<i64>,
) -> Result<()> {
    check_time_range(slot.day, slot.start, slot.finish)?;
    let mut stmt = c.prepare(
        "SELECT teacher, club FROM lessons
         WHERE cancelled=0 AND day=?1 AND start<?2 AND finish>?3 AND id!=coalesce(?4,0)",
    )?;
    let mut rows = stmt.query(params![
        slot.day.to_string(),
        slot.finish,
        slot.start,
        lesson_id,
    ])?;
    while let Some(row) = rows.next()? {
        let other: String = row.get(0)?;
        let other_club: Option<i64> = row.get(1)?;
        check(!same_name(teacher, &other), "Преподаватель занят в это время")?;
        check(
            club.is_none() || club != other_club,
            "У группы уже есть занятие в это время",
        )?;
    }
    Ok(())
}

pub const RULE_HORIZON_DAYS: i64 = 84;

pub fn materialize_rules(
    c: &Connection,
    from: NaiveDate,
    to: NaiveDate,
    only_rule: Option<i64>,
) -> Result<(usize, usize)> {
    if from > to {
        return Ok((0, 0));
    }
    let mut stmt = c.prepare(
        "SELECT r.id, r.club, r.weekday, r.start, r.finish, c.name, r.teacher, c.icon, r.capacity
         FROM club_rules r JOIN clubs c ON c.id = r.club
         WHERE c.active = 1 AND (?1 IS NULL OR r.id = ?1)
         ORDER BY r.weekday, r.start, r.id",
    )?;
    let rules: Vec<(i64, i64, u32, String, String, String, String, String, i64)> = stmt
        .query_map([only_rule], |r| {
            Ok((
                r.get(0)?,
                r.get(1)?,
                r.get(2)?,
                r.get(3)?,
                r.get(4)?,
                r.get(5)?,
                r.get(6)?,
                r.get(7)?,
                r.get(8)?,
            ))
        })?
        .collect::<rusqlite::Result<_>>()?;
    drop(stmt);
    if rules.is_empty() {
        return Ok((0, 0));
    }
    let mut added = 0usize;
    let mut skipped = 0usize;
    let mut d = from;
    while d <= to {
        let wd = d.weekday().number_from_monday();
        let ds = d.to_string();
        for (rule_id, club, rwd, start, finish, name, teacher, icon, capacity) in &rules {
            if *rwd != wd {
                continue;
            }
            let exists: bool = c.query_row(
                "SELECT EXISTS(SELECT 1 FROM lessons WHERE day=?1 AND (rule=?2 OR (club=?3 AND start=?4)))",
                params![&ds, rule_id, club, start],
                |r| r.get(0),
            )?;
            if exists {
                continue;
            }
            let ok = available(
                c,
                Slot {
                    day: d,
                    start,
                    finish,
                },
                None,
                teacher,
                Some(*club),
            )
            .is_ok();
            if ok {
                c.execute(
                    "INSERT INTO lessons(club,day,start,finish,name,teacher,room,icon,capacity,rule)
                     VALUES(?,?,?,?,?,?,'',?,?,?)",
                    params![club, &ds, start, finish, name, teacher, icon, capacity, rule_id],
                )?;
                added += 1;
            } else {
                skipped += 1;
            }
        }
        d += Duration::days(1);
    }
    Ok((added, skipped))
}

fn check_rule_conflicts(
    c: &Connection,
    weekday: u8,
    start: &str,
    finish: &str,
    teacher: &str,
    club: i64,
) -> Result<()> {
    let mut stmt = c.prepare(
        "SELECT teacher, club FROM club_rules
         WHERE weekday=?1 AND start<?2 AND finish>?3",
    )?;
    let mut rows = stmt.query(params![weekday, finish, start])?;
    while let Some(row) = rows.next()? {
        let other_teacher: String = row.get(0)?;
        let other_club: i64 = row.get(1)?;
        check(
            !same_name(&other_teacher, teacher),
            "Преподаватель занят в этот день недели",
        )?;
        check(
            other_club != club,
            "У группы уже есть занятие в это время в этот день недели",
        )?;
    }
    Ok(())
}

fn ensure_rule_horizon(c: &Connection, today: NaiveDate) -> Result<()> {
    let target = today + Duration::days(RULE_HORIZON_DAYS);
    let current: String = c.query_row("SELECT rule_horizon FROM meta WHERE id=1", [], |r| r.get(0))?;
    if current.is_empty() {
        c.execute("UPDATE meta SET rule_horizon=? WHERE id=1", [target.to_string()])?;
        return Ok(());
    }
    let current_date = date(&current)?;
    if target > current_date {
        materialize_rules(c, current_date + Duration::days(1), target, None)?;
        c.execute("UPDATE meta SET rule_horizon=? WHERE id=1", [target.to_string()])?;
    }
    Ok(())
}

fn client(c: &Connection, id: Option<i64>, p: Person) -> Result<i64> {
    validate_phone(&p.phone)?;
    let name = required(&p.name)?;
    let birth = p.birth.trim();
    if !birth.is_empty() {
        date_ok(date(birth)?)?;
    }
    let card = p.card.trim();
    check(card.chars().count() <= 60, "Слишком длинный номер карты")?;
    if let Some(id) = id {
        check(
            c.execute(
                "UPDATE clients SET name=?1,phone=?2,guardian=?3,birth=?4,card=?5 WHERE id=?6",
                params![name, p.phone.trim(), p.guardian.trim(), birth, card, id],
            )? == 1,
            "Клиент не найден",
        )?;
        Ok(id)
    } else {
        c.execute(
            "INSERT INTO clients(id,name,phone,guardian,birth,card)
          SELECT coalesce(max(id),10000)+1,?1,?2,?3,?4,?5 FROM clients",
            params![name, p.phone.trim(), p.guardian.trim(), birth, card],
        )?;
        Ok(c.last_insert_rowid())
    }
}

impl Activity {
    fn validate(&self) -> Result<()> {
        required(&self.name)?;
        required(&self.teacher)?;
        check(
            (1..=500).contains(&self.capacity),
            "Вместимость от 1 до 500 человек",
        )
    }
}

fn apply(c: &Connection, action: Action, now: &str, today: NaiveDate) -> Result<()> {
    let day_iso = today.to_string();
    match action {
        Action::OpenShift { admin } => {
            if let Some(aid) = admin {
                let exists: bool = c.query_row(
                    "SELECT EXISTS(SELECT 1 FROM admins WHERE id=?)",
                    [aid],
                    |r| r.get(0),
                )?;
                check(exists, "Администратор не найден")?;
            }
            check(
                c.execute("INSERT OR IGNORE INTO shifts(opened, opened_by) VALUES (?, ?)", params![now, admin])? == 1,
                "Смена уже открыта",
            )?;
        }
        Action::CloseShift { admin, close_status, close_note } => {
            if let Some(aid) = admin {
                let exists: bool = c.query_row(
                    "SELECT EXISTS(SELECT 1 FROM admins WHERE id=?)",
                    [aid],
                    |r| r.get(0),
                )?;
                check(exists, "Администратор не найден")?;
            }
            let status = close_status.unwrap_or_default();
            check(
                matches!(status.as_str(), "" | "ok" | "issue"),
                "Некорректный статус закрытия смены",
            )?;
            let note = close_note.unwrap_or_default();
            let note = note.trim();
            check(note.chars().count() <= 500, "Комментарий слишком длинный (до 500 символов)")?;
            check(
                c.execute(
                    "UPDATE shifts SET closed=?1, closed_by=coalesce(?2, opened_by), close_status=?3, close_note=?4 WHERE closed IS NULL",
                    params![now, admin, status, note],
                )? == 1,
                "Нет открытой смены",
            )?;
        }
        Action::Admin { id, name, phone, color, active } => {
            let name = required(&name)?;
            let phone = phone.trim();
            if !phone.is_empty() {
                validate_phone(phone)?;
            }
            let color = color % 5;
            if let Some(id) = id {
                check(
                    c.execute(
                        "UPDATE admins SET name=?1, phone=?2, color=?3, active=?4 WHERE id=?5",
                        params![name, phone, color, active as i64, id],
                    )? == 1,
                    "Администратор не найден",
                )?;
            } else {
                c.execute(
                    "INSERT INTO admins(name, phone, color, active) VALUES (?1, ?2, ?3, ?4)",
                    params![name, phone, color, active as i64],
                )?;
            }
        }
        Action::DeleteAdmin { id } => {
            let used: bool = c.query_row(
                "SELECT EXISTS(SELECT 1 FROM work_shifts WHERE admin=?1)
                 OR EXISTS(SELECT 1 FROM shifts WHERE opened_by=?1 OR closed_by=?1)",
                [id],
                |r| r.get(0),
            )?;
            if used {
                check(
                    c.execute("UPDATE admins SET active=0 WHERE id=?", [id])? == 1,
                    "Администратор не найден",
                )?;
            } else {
                check(
                    c.execute("DELETE FROM admins WHERE id=?", [id])? == 1,
                    "Администратор не найден",
                )?;
            }
        }
        Action::WorkShift { id, day, admin, start, finish, kind, note } => {
            check_time_range(day, &start, &finish)?;
            check(
                matches!(kind.as_str(), "full" | "morning" | "evening" | "custom"),
                "Неизвестный тип смены",
            )?;
            let exists: bool = c.query_row(
                "SELECT EXISTS(SELECT 1 FROM admins WHERE id=?)",
                [admin],
                |r| r.get(0),
            )?;
            check(exists, "Администратор не найден")?;
            let note = note.trim();
            check(note.chars().count() <= 300, "Комментарий слишком длинный (до 300 символов)")?;
            let ds = day.to_string();
            if let Some(id) = id {
                check(
                    c.execute(
                        "UPDATE work_shifts SET day=?1, admin=?2, start=?3, finish=?4, kind=?5, note=?6 WHERE id=?7",
                        params![ds, admin, start, finish, kind, note, id],
                    )? == 1,
                    "Смена не найдена",
                )?;
            } else {
                c.execute(
                    "INSERT INTO work_shifts(day, admin, start, finish, kind, note) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                    params![ds, admin, start, finish, kind, note],
                )?;
            }
        }
        Action::DeleteWorkShift { id } => {
            c.execute("DELETE FROM work_shifts WHERE id=?", [id])?;
        }
        Action::SetHoliday { day, title, closed } => {
            date_ok(day)?;
            let title = required(&title)?;
            c.execute(
                "INSERT INTO holidays(day, title, closed) VALUES (?1, ?2, ?3)
                 ON CONFLICT(day) DO UPDATE SET title=?2, closed=?3",
                params![day.to_string(), title, closed as i64],
            )?;
        }
        Action::DeleteHoliday { day } => {
            c.execute("DELETE FROM holidays WHERE day=?", [day.to_string()])?;
        }
        Action::Note { id, day, body } => {
            date_ok(day)?;
            c.execute(
                "INSERT INTO notes(id,day,body) VALUES (?1,?2,?3)
                ON CONFLICT(id) DO UPDATE SET day=?2,body=?3",
                params![id, day.to_string(), required(&body)?],
            )?;
        }
        Action::Rental {
            id,
            day,
            start,
            finish,
            customer,
            phone,
            memo,
        } => {
            check_time_range(day, &start, &finish)?;
            validate_phone(&phone)?;
            c.execute("INSERT INTO rentals(id,day,start,finish,room,customer,phone,memo)
                VALUES(?1,?2,?3,?4,'',?5,?6,?7)
                ON CONFLICT(id) DO UPDATE SET day=?2,start=?3,finish=?4,room='',customer=?5,phone=?6,memo=?7",
                params![id,day.to_string(),start,finish,required(&customer)?,phone.trim(),memo.trim()])?;
        }
        Action::DeleteRental { id } => {
            c.execute("DELETE FROM rentals WHERE id=?", [id])?;
        }
        Action::ToggleNote { id } => {
            c.execute("UPDATE notes SET done=1-done WHERE id=?", [id])?;
        }
        Action::DeleteNote { id } => {
            c.execute("DELETE FROM notes WHERE id=?", [id])?;
        }
        Action::Client { id, person } => {
            client(c, id, person)?;
        }
        Action::DeleteClient { id } => {
            let exists: bool = c.query_row(
                "SELECT EXISTS(SELECT 1 FROM clients WHERE id=?)",
                [id],
                |r| r.get(0),
            )?;
            check(exists, "Клиент не найден")?;
            let used: bool = c.query_row(
                "SELECT EXISTS(SELECT 1 FROM passes WHERE client=?)",
                [id],
                |r| r.get(0),
            )?;
            if used {
                c.execute("UPDATE clients SET active=0 WHERE id=?", [id])?;
            } else {
                c.execute("DELETE FROM clients WHERE id=?", [id])?;
            }
        }
        Action::Memo { id, body } => {
            c.execute(
                "UPDATE clients SET memo=? WHERE id=?",
                params![body.trim(), id],
            )?;
        }
        Action::Club { id, activity: a } => {
            a.validate()?;
            let name = a.name.trim();
            let archived_dup: bool = c.query_row(
                "SELECT EXISTS(SELECT 1 FROM clubs WHERE name=?1 AND active=0 AND id!=coalesce(?2,0))",
                params![name, id],
                |r| r.get(0),
            )?;
            check(
                !archived_dup,
                "Группа с таким названием уже была и сохранена в архиве",
            )?;
            check(
                c.execute(
                    "INSERT OR IGNORE INTO clubs(id,name,teacher,room,icon,capacity) VALUES(?1,?2,?3,'',?4,?5)
                     ON CONFLICT(id) DO UPDATE SET name=?2,teacher=?3,room='',icon=?4,capacity=?5",
                    params![id, name, a.teacher.trim(), a.icon, a.capacity],
                )? == 1,
                "Группа с таким названием уже есть",
            )?;
        }
        Action::DeleteClub { id } => {
            let exists: bool = c.query_row(
                "SELECT EXISTS(SELECT 1 FROM clubs WHERE id=?)",
                [id],
                |r| r.get(0),
            )?;
            check(exists, "Группа не найдена")?;
            c.execute("DELETE FROM club_rules WHERE club=?", [id])?;
            c.execute(
                "DELETE FROM lessons WHERE club=?1 AND day>=?2
                 AND NOT EXISTS(SELECT 1 FROM visits WHERE lesson=lessons.id)",
                params![id, day_iso],
            )?;
            let used: bool = c.query_row(
                "SELECT EXISTS(SELECT 1 FROM passes WHERE club=?1)
                 OR EXISTS(SELECT 1 FROM lessons WHERE club=?1 AND EXISTS(SELECT 1 FROM visits WHERE lesson=lessons.id))",
                [id],
                |r| r.get(0),
            )?;
            if used {
                c.execute("UPDATE clubs SET active=0 WHERE id=?", [id])?;
            } else {
                c.execute("DELETE FROM lessons WHERE club=?", [id])?;
                c.execute("DELETE FROM clubs WHERE id=?", [id])?;
            }
        }
        Action::AddClubRule {
            club,
            weekdays,
            start,
            finish,
            teacher,
            capacity,
            scope,
            day,
        } => {
            date_ok(day)?;
            let teacher = required(&teacher)?.to_owned();
            check(
                (1..=500).contains(&capacity),
                "Вместимость от 1 до 500 человек",
            )?;
            check_time_range(day, &start, &finish)?;
            let (club_name, club_icon): (String, String) = c
                .query_row(
                    "SELECT name,icon FROM clubs WHERE id=? AND active=1",
                    [club],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?
                .ok_or("Группа не найдена")?;
            let mut days_uniq: Vec<u8> = weekdays;
            days_uniq.sort_unstable();
            days_uniq.dedup();
            check(
                !days_uniq.is_empty() && days_uniq.iter().all(|w| (1..=7).contains(w)),
                "Выберите хотя бы один день недели",
            )?;
            match scope.as_str() {
                "all" => {
                    for &wd in &days_uniq {
                        check_rule_conflicts(c, wd, &start, &finish, &teacher, club)?;
                    }
                    let current: String =
                        c.query_row("SELECT rule_horizon FROM meta WHERE id=1", [], |r| r.get(0))?;
                    let target = today + Duration::days(RULE_HORIZON_DAYS);
                    let to = if current.is_empty() {
                        target
                    } else {
                        target.max(date(&current)?)
                    };
                    c.execute("UPDATE meta SET rule_horizon=? WHERE id=1", [to.to_string()])?;
                    for &wd in &days_uniq {
                        c.execute(
                            "INSERT INTO club_rules(club,weekday,start,finish,teacher,room,capacity)
                             VALUES(?,?,?,?,?,'',?)",
                            params![club, wd, &start, &finish, &teacher, capacity],
                        )?;
                        let rule_id = c.last_insert_rowid();
                        materialize_rules(c, today, to, Some(rule_id))?;
                    }
                }
                "week" => {
                    let monday = day - Duration::days(day.weekday().num_days_from_monday() as i64);
                    let mut added = 0usize;
                    let mut last_err: Option<Box<dyn std::error::Error>> = None;
                    for &wd in &days_uniq {
                        let target_day = monday + Duration::days(i64::from(wd - 1));
                        let ds = target_day.to_string();
                        let exists: bool = c.query_row(
                            "SELECT EXISTS(SELECT 1 FROM lessons WHERE day=?1 AND club=?2 AND start=?3)",
                            params![&ds, club, &start],
                            |r| r.get(0),
                        )?;
                        if exists {
                            continue;
                        }
                        match available(
                            c,
                            Slot {
                                day: target_day,
                                start: &start,
                                finish: &finish,
                            },
                            None,
                            &teacher,
                            Some(club),
                        ) {
                            Ok(()) => {
                                c.execute(
                                    "INSERT INTO lessons(club,day,start,finish,name,teacher,room,icon,capacity)
                                     VALUES(?,?,?,?,?,?,'',?,?)",
                                    params![
                                        club, &ds, &start, &finish, &club_name, &teacher,
                                        &club_icon, capacity
                                    ],
                                )?;
                                added += 1;
                            }
                            Err(e) => last_err = Some(e),
                        }
                    }
                    if added == 0 {
                        if let Some(e) = last_err {
                            return Err(e);
                        }
                    }
                }
                _ => return Err("Укажите режим расписания".into()),
            }
        }
        Action::DeleteClubRule { id } => {
            let exists: bool = c.query_row(
                "SELECT EXISTS(SELECT 1 FROM club_rules WHERE id=?)",
                [id],
                |r| r.get(0),
            )?;
            check(exists, "Правило расписания не найдено")?;
            c.execute(
                "DELETE FROM lessons WHERE rule=?1 AND day>=?2
                 AND NOT EXISTS(SELECT 1 FROM visits WHERE lesson=lessons.id)",
                params![id, day_iso],
            )?;
            c.execute("UPDATE lessons SET rule=NULL WHERE rule=?", [id])?;
            c.execute("DELETE FROM club_rules WHERE id=?", [id])?;
        }
        Action::Lesson {
            id,
            day,
            start,
            finish,
            club,
            activity: a,
        } => {
            a.validate()?;
            available(
                c,
                Slot {
                    day,
                    start: &start,
                    finish: &finish,
                },
                id,
                &a.teacher,
                club,
            )?;
            let day = day.to_string();
            let visited: bool = c.query_row(
                "SELECT EXISTS(SELECT 1 FROM visits WHERE lesson=?)",
                [id],
                |r| r.get(0),
            )?;
            check(!visited, "Сначала отмените отметки о посещении")?;
            c.execute(
                "INSERT INTO lessons(id,club,day,start,finish,name,teacher,room,icon,capacity)
             VALUES(?1,?2,?3,?4,?5,?6,?7,'',?8,?9) ON CONFLICT(id) DO UPDATE SET
             club=?2,day=?3,start=?4,finish=?5,name=?6,teacher=?7,room='',icon=?8,capacity=?9",
                params![
                    id,
                    club,
                    day,
                    start,
                    finish,
                    a.name.trim(),
                    a.teacher.trim(),
                    a.icon,
                    a.capacity
                ],
            )?;
        }
        Action::DeleteLesson { id } => {
            check(c.execute("DELETE FROM lessons WHERE id=?1 AND NOT EXISTS(SELECT 1 FROM visits WHERE lesson=?1)",[id])?==1,
                "Нельзя удалить занятие с посещениями")?;
        }
        Action::SetLessonCancelled { id, cancelled } => {
            if cancelled {
                let visited: bool = c.query_row(
                    "SELECT EXISTS(SELECT 1 FROM visits WHERE lesson=?)",
                    [id],
                    |r| r.get(0),
                )?;
                check(!visited, "Сначала отмените отметки о посещении")?;
            } else {
                let mut stmt = c.prepare(
                    "SELECT day,start,finish,teacher,club FROM lessons WHERE id=?",
                )?;
                let mut rows = stmt.query([id])?;
                let row = rows.next()?.ok_or("Занятие не найдено")?;
                available(
                    c,
                    Slot {
                        day: date(row.get_ref(0)?.as_str()?)?,
                        start: row.get_ref(1)?.as_str()?,
                        finish: row.get_ref(2)?.as_str()?,
                    },
                    Some(id),
                    row.get_ref(3)?.as_str()?,
                    row.get(4)?,
                )?;
            }
            check(
                c.execute("UPDATE lessons SET cancelled=? WHERE id=?", params![cancelled, id])? == 1,
                "Занятие не найдено",
            )?;
        }
        Action::Sale {
            client: who,
            person,
            club,
            start,
            days,
            quota,
            amount,
            payment,
        } => {
            let shift: i64 = c
                .query_row("SELECT id FROM shifts WHERE closed IS NULL", [], |r| {
                    r.get(0)
                })
                .optional()?
                .ok_or("Перед продажей откройте смену")?;
            check(
                amount > 0 && (1..=3660).contains(&days) && quota != Some(0),
                "Проверьте сумму, срок и число занятий",
            )?;
            check(
                club.is_some() || quota.is_none(),
                "Абонемент в спортзал оформляется только по сроку, без лимита посещений",
            )?;
            check(
                club.is_none() || quota.is_some(),
                "Для группы укажите количество посещений",
            )?;
            date_ok(start)?;
            let finish = start + Duration::days(i64::from(days) - 1);
            let cid = match who {
                Some(id) => id,
                None => client(c, None, person.ok_or("Выберите клиента")?)?,
            };
            let overlap: bool = c.query_row(
                "SELECT EXISTS(SELECT 1 FROM passes p WHERE client=?1 AND club IS ?2
                AND ((frozen IS NOT NULL AND frozen_until IS NULL) OR (start<=?3 AND finish>=?4))
                AND (quota IS NULL OR quota>(SELECT count(*) FROM visits WHERE pass=p.id)))",
                params![cid, club, finish.to_string(), start.to_string()],
                |r| r.get(0),
            )?;
            check(
                !overlap,
                "В этом направлении уже есть абонемент. Проверьте даты или снимите заморозку",
            )?;
            c.execute("INSERT INTO passes(client,club,shift,sold,start,finish,quota,amount,payment) VALUES(?,?,?,?,?,?,?,?,?)",
                params![cid,club,shift,now,start.to_string(),finish.to_string(),quota,amount,payment])?;
        }
        Action::Freeze { id, from, to } => {
            let (start, finish, frozen, frozen_until, left): (
                String,
                String,
                Option<String>,
                Option<String>,
                bool,
            ) = c.query_row(
                "SELECT start,finish,frozen,frozen_until,quota IS NULL OR quota>(SELECT count(*) FROM visits WHERE pass=p.id)
                FROM passes p WHERE id=?",
                [id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
            )?;
            let has_freeze = match (&frozen, &frozen_until) {
                (Some(_), None) => true,
                (Some(_), Some(u)) => &day_iso <= u,
                _ => false,
            };
            if let (Some(f_from), Some(f_to)) = (from, to) {
                check(!has_freeze, "Абонемент уже заморожен")?;
                check(
                    start <= day_iso && finish >= day_iso && left,
                    "Можно заморозить только действующий абонемент",
                )?;
                date_ok(f_from)?;
                date_ok(f_to)?;
                check(f_from <= f_to, "Дата окончания раньше даты начала")?;
                let p_start = date(&start)?;
                let p_finish = date(&finish)?;
                check(f_from >= p_start, "Дата начала раньше старта абонемента")?;
                check(f_from <= p_finish, "Дата начала позже окончания абонемента")?;
                let freeze_days = (f_to - f_from).num_days() + 1;
                check(
                    (1..=365).contains(&freeze_days),
                    "Можно заморозить не более чем на 365 дней",
                )?;
                let next: bool = c.query_row(
                    "SELECT EXISTS(SELECT 1 FROM passes p JOIN passes n
                    ON n.client=p.client AND n.club IS p.club AND n.start>p.finish WHERE p.id=?)",
                    [id],
                    |r| r.get(0),
                )?;
                check(!next, "Уже оформлен следующий абонемент")?;
                let new_finish = (p_finish + Duration::days(freeze_days)).to_string();
                c.execute(
                    "UPDATE passes SET finish=?,frozen=?,frozen_until=? WHERE id=?",
                    params![new_finish, f_from.to_string(), f_to.to_string(), id],
                )?;
            } else if from.is_none() && to.is_none() {
                let Some(f) = frozen else {
                    return Err("Укажите даты заморозки".into());
                };
                let f_start = date(&f)?;
                let new_finish = if let Some(u) = frozen_until {
                    let f_end = date(&u)?;
                    let reserved = (f_end - f_start).num_days() + 1;
                    let used = if today < f_start {
                        0
                    } else if today <= f_end {
                        (today - f_start).num_days()
                    } else {
                        reserved
                    };
                    (date(&finish)? + Duration::days(used - reserved)).to_string()
                } else {
                    let elapsed = today - f_start;
                    check(elapsed >= Duration::zero(), "Проверьте системную дату")?;
                    (date(&finish)? + elapsed).to_string()
                };
                c.execute(
                    "UPDATE passes SET finish=?,frozen=NULL,frozen_until=NULL WHERE id=?",
                    params![new_finish, id],
                )?;
            } else {
                return Err("Укажите обе даты заморозки".into());
            }
        }
        Action::Visit { pass, lesson } => {
            // Always record the local clock at check-in. The scheduled start is only a reference.
            let club: Option<i64> = if let Some(id) = lesson {
                let (day, club, has_room, cancelled): (String, Option<i64>, bool, bool) =
                    c.query_row(
                        "SELECT l.day, l.club,
                            l.capacity > (SELECT count(DISTINCT p2.client) FROM visits v JOIN passes p2 ON p2.id=v.pass WHERE v.lesson=?1)
                            OR EXISTS(SELECT 1 FROM visits v JOIN passes p2 ON p2.id=v.pass JOIN passes p3 ON p3.id=?2 WHERE v.lesson=?1 AND p2.client=p3.client),
                            l.cancelled
                         FROM lessons l WHERE l.id=?1",
                        params![id, pass],
                        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
                    )?;
                check(day == day_iso, "Отметить можно только сегодняшнее занятие")?;
                check(!cancelled, "Занятие отменено")?;
                check(has_room, "Все места заняты")?;
                club
            } else {
                let club = c.query_row("SELECT club FROM passes WHERE id=?", [pass], |r| r.get(0))?;
                if let Some(id) = club {
                    let scheduled: bool = c.query_row(
                        "SELECT EXISTS(SELECT 1 FROM lessons WHERE club=? AND day=? AND cancelled=0)",
                        params![id, day_iso],
                        |r| r.get(0),
                    )?;
                    check(!scheduled, "Выберите сегодняшнее занятие группы")?;
                }
                club
            };
            let under_daily_limit: bool = c.query_row(
                "SELECT (SELECT count(*) FROM visits v JOIN passes p2 ON p2.id=v.pass
                    WHERE v.day=?2 AND p2.client=p.client AND p2.club IS p.club) < 24
                 FROM passes p WHERE p.id=?1",
                params![pass, day_iso],
                |r| r.get(0),
            )?;
            check(
                under_daily_limit,
                "Достигнут лимит: не более 24 отметок за день",
            )?;
            let ok: bool = c.query_row(
                "SELECT EXISTS(SELECT 1 FROM passes p WHERE id=?1 AND club IS ?2
              AND start<=?3
              AND (frozen IS NULL OR (frozen_until IS NOT NULL AND (?3<frozen OR ?3>frozen_until)))
              AND (
                (quota IS NULL AND finish>=?3)
                OR (quota IS NOT NULL AND quota>(SELECT count(*) FROM visits WHERE pass=p.id))
              ))",
                params![pass, club, day_iso],
                |r| r.get(0),
            )?;
            check(ok, "Нет подходящего абонемента или закончились занятия")?;
            c.execute(
                "INSERT INTO visits(pass,lesson,day,recorded) VALUES(?,?,?,?)",
                params![pass, lesson, day_iso, now],
            )?;
        }
        Action::UndoVisit { id } => {
            c.execute("DELETE FROM visits WHERE id=?", [id])?;
        }
        Action::Invoice {
            day,
            company,
            number,
            amount,
            memo,
        } => {
            date_ok(day)?;
            check(amount > 0, "Укажите сумму")?;
            check(c.execute("INSERT OR IGNORE INTO invoices(day,number,company,amount,memo) VALUES(?,?,?,?,?)",
                 params![day.to_string(),required(&number)?,required(&company)?,amount,memo.trim()])?==1,
                 "Такая накладная уже есть")?;
        }
    }
    Ok(())
}

// The frontend receives one consistent view after each successful transaction.
fn snapshot(c: &Connection, revision: i64) -> Result<Value> {
    let mut out = json!({"revision":revision});
    for table in [
        "clients",
        "clubs",
        "club_rules",
        "lessons",
        "notes",
        "rentals",
        "admins",
        "shifts",
        "work_shifts",
        "holidays",
        "passes",
        "visits",
        "invoices",
    ] {
        let order = if table == "holidays" { "day DESC" } else { "id DESC" };
        let mut stmt = c.prepare(&format!("SELECT * FROM {table} ORDER BY {order}"))?;
        let names = stmt.column_names();
        let mut rows = Vec::new();
        let keys: Vec<String> = names.into_iter().map(str::to_owned).collect();
        let mut cursor = stmt.query([])?;
        while let Some(row) = cursor.next()? {
            let mut item = Map::new();
            for (i, key) in keys.iter().enumerate() {
                let v = match row.get_ref(i)? {
                    ValueRef::Null => Value::Null,
                    ValueRef::Integer(n) => n.into(),
                    ValueRef::Text(s) => std::str::from_utf8(s)?.into(),
                    _ => return Err("Неизвестный тип данных".into()),
                };
                item.insert(key.clone(), v);
            }
            rows.push(Value::Object(item));
        }
        out[table] = Value::Array(rows);
    }
    Ok(out)
}

pub fn run(
    conn: &mut Connection,
    demo: bool,
    revision: Option<i64>,
    action: Option<Action>,
) -> Result<Value> {
    conn.execute_batch("PRAGMA foreign_keys=ON;")?;
    let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
    tx.execute_batch(include_str!("schema.sql"))?;
    for table in ["clients", "clubs"] {
        let exists: bool = tx.query_row(
            &format!("SELECT EXISTS(SELECT 1 FROM pragma_table_info('{table}') WHERE name='active')"),
            [],
            |r| r.get(0),
        )?;
        if !exists {
            tx.execute_batch(&format!(
                "ALTER TABLE {table} ADD COLUMN active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1));"
            ))?;
        }
    }
    for col in ["birth", "card"] {
        let exists: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM pragma_table_info('clients') WHERE name=?)",
            [col],
            |r| r.get(0),
        )?;
        if !exists {
            tx.execute_batch(&format!(
                "ALTER TABLE clients ADD COLUMN {col} TEXT NOT NULL DEFAULT '';"
            ))?;
        }
    }
    let has_cancelled: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('lessons') WHERE name='cancelled')",
        [],
        |r| r.get(0),
    )?;
    if !has_cancelled {
        tx.execute_batch(
            "ALTER TABLE lessons ADD COLUMN cancelled INTEGER NOT NULL DEFAULT 0 CHECK(cancelled IN (0,1));",
        )?;
    }
    let has_rule: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('lessons') WHERE name='rule')",
        [],
        |r| r.get(0),
    )?;
    if !has_rule {
        tx.execute_batch("ALTER TABLE lessons ADD COLUMN rule INTEGER;")?;
    }
    let has_horizon: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('meta') WHERE name='rule_horizon')",
        [],
        |r| r.get(0),
    )?;
    if !has_horizon {
        tx.execute_batch("ALTER TABLE meta ADD COLUMN rule_horizon TEXT NOT NULL DEFAULT '';")?;
    }
    let has_frozen_until: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('passes') WHERE name='frozen_until')",
        [],
        |r| r.get(0),
    )?;
    if !has_frozen_until {
        tx.execute_batch("ALTER TABLE passes ADD COLUMN frozen_until TEXT;")?;
    }
    for (col, ddl) in [
        ("opened_by", "INTEGER REFERENCES admins"),
        ("closed_by", "INTEGER REFERENCES admins"),
        ("close_status", "TEXT NOT NULL DEFAULT ''"),
        ("close_note", "TEXT NOT NULL DEFAULT ''"),
    ] {
        let exists: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM pragma_table_info('shifts') WHERE name=?)",
            [col],
            |r| r.get(0),
        )?;
        if !exists {
            tx.execute_batch(&format!("ALTER TABLE shifts ADD COLUMN {col} {ddl};"))?;
        }
    }
    let visits_sql: String = tx.query_row(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='visits'",
        [],
        |r| r.get(0),
    )?;
    if visits_sql.to_uppercase().contains("UNIQUE") {
        tx.execute_batch(
            "DROP INDEX IF EXISTS one_entry;
             CREATE TABLE visits_new (
                 id INTEGER PRIMARY KEY, pass INTEGER NOT NULL REFERENCES passes,
                 lesson INTEGER REFERENCES lessons, day TEXT NOT NULL, recorded TEXT NOT NULL
             );
             INSERT INTO visits_new(id,pass,lesson,day,recorded) SELECT id,pass,lesson,day,recorded FROM visits;
             DROP TABLE visits;
             ALTER TABLE visits_new RENAME TO visits;
             CREATE INDEX IF NOT EXISTS visit_pass ON visits(pass);
             CREATE INDEX IF NOT EXISTS visit_lesson ON visits(lesson,day);",
        )?;
    } else {
        tx.execute_batch("DROP INDEX IF EXISTS one_entry;")?;
    }
    let clock = Local::now();
    if tx.execute("INSERT OR IGNORE INTO meta(id,revision,rule_horizon) VALUES (1,0,'')", [])? == 1 && demo {
        crate::demo::seed(&tx, clock.date_naive())?;
    }
    ensure_rule_horizon(&tx, clock.date_naive())?;
    let mut ver: i64 = tx.query_row("SELECT revision FROM meta", [], |r| r.get(0))?;
    if let Some(action) = action {
        check(
            Some(ver) == revision,
            "Данные уже изменены в другом окне. Обновите страницу (Ctrl+R)",
        )?;
        apply(
            &tx,
            action,
            &clock.format("%Y-%m-%dT%H:%M:%S").to_string(),
            clock.date_naive(),
        )?;
        ver += 1;
        tx.execute("UPDATE meta SET revision=?", [ver])?;
    }
    let data = snapshot(&tx, ver)?;
    tx.commit()?;
    Ok(data)
}
