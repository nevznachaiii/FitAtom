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
}

#[derive(Deserialize)]
pub struct Activity {
    name: String,
    teacher: String,
    room: String,
    icon: String,
    capacity: u16,
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Action {
    OpenShift,
    CloseShift,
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
        room: String,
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
    Memo {
        id: i64,
        body: String,
    },
    Club {
        id: Option<i64>,
        activity: Activity,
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

// Compare in Rust so that Cyrillic case and extra spaces do not create a second room.
fn same_name(a: &str, b: &str) -> bool {
    a.split_whitespace()
        .map(str::to_lowercase)
        .eq(b.split_whitespace().map(str::to_lowercase))
}
struct Slot<'a> {
    day: NaiveDate,
    start: &'a str,
    finish: &'a str,
    room: &'a str,
}
fn available(
    c: &Connection,
    slot: Slot<'_>,
    lesson_id: Option<i64>,
    rental_id: Option<i64>,
    teacher: Option<&str>,
    club: Option<i64>,
) -> Result<()> {
    date_ok(slot.day)?;
    required(slot.room)?;
    let t1 = NaiveTime::parse_from_str(slot.start, "%H:%M")?;
    let t2 = NaiveTime::parse_from_str(slot.finish, "%H:%M")?;
    check(
        t2 > t1 && slot.start.len() == 5 && slot.finish.len() == 5,
        "Укажите время окончания позже начала",
    )?;
    let mut stmt=c.prepare("SELECT room,teacher,club FROM lessons WHERE day=?1 AND start<?2 AND finish>?3 AND id!=coalesce(?4,0)
        UNION ALL SELECT room,NULL,NULL FROM rentals WHERE day=?1 AND start<?2 AND finish>?3 AND id!=coalesce(?5,0)")?;
    let mut rows = stmt.query(params![
        slot.day.to_string(),
        slot.finish,
        slot.start,
        lesson_id,
        rental_id
    ])?;
    while let Some(row) = rows.next()? {
        let room: String = row.get(0)?;
        let other: Option<String> = row.get(1)?;
        let other_club: Option<i64> = row.get(2)?;
        check(
            !same_name(&room, slot.room),
            "Площадка уже занята в это время. Выберите другую площадку или время",
        )?;
        if let (Some(a), Some(b)) = (teacher, other) {
            check(!same_name(a, &b), "Преподаватель занят в это время")?;
        }
        check(
            club.is_none() || club != other_club,
            "У группы уже есть занятие в это время",
        )?;
    }
    Ok(())
}

fn client(c: &Connection, id: Option<i64>, p: Person) -> Result<i64> {
    validate_phone(&p.phone)?;
    let name = required(&p.name)?;
    if let Some(id) = id {
        check(
            c.execute(
                "UPDATE clients SET name=?1,phone=?2,guardian=?3 WHERE id=?4",
                params![name, p.phone.trim(), p.guardian.trim(), id],
            )? == 1,
            "Клиент не найден",
        )?;
        Ok(id)
    } else {
        c.execute(
            "INSERT INTO clients(id,name,phone,guardian)
          SELECT coalesce(max(id),10000)+1,?1,?2,?3 FROM clients",
            params![name, p.phone.trim(), p.guardian.trim()],
        )?;
        Ok(c.last_insert_rowid())
    }
}

impl Activity {
    fn validate(&self) -> Result<()> {
        required(&self.name)?;
        required(&self.room)?;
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
        Action::OpenShift => {
            check(
                c.execute("INSERT OR IGNORE INTO shifts(opened) VALUES (?)", [now])? == 1,
                "Смена уже открыта",
            )?;
        }
        Action::CloseShift => {
            check(
                c.execute("UPDATE shifts SET closed=? WHERE closed IS NULL", [now])? == 1,
                "Нет открытой смены",
            )?;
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
            room,
            customer,
            phone,
            memo,
        } => {
            available(
                c,
                Slot {
                    day,
                    start: &start,
                    finish: &finish,
                    room: &room,
                },
                None,
                id,
                None,
                None,
            )?;
            validate_phone(&phone)?;
            c.execute("INSERT INTO rentals(id,day,start,finish,room,customer,phone,memo)
                VALUES(?1,?2,?3,?4,?5,?6,?7,?8)
                ON CONFLICT(id) DO UPDATE SET day=?2,start=?3,finish=?4,room=?5,customer=?6,phone=?7,memo=?8",
                params![id,day.to_string(),start,finish,room.trim(),required(&customer)?,phone.trim(),memo.trim()])?;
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
        Action::Memo { id, body } => {
            c.execute(
                "UPDATE clients SET memo=? WHERE id=?",
                params![body.trim(), id],
            )?;
        }
        Action::Club { id, activity: a } => {
            a.validate()?;
            check(c.execute("INSERT OR IGNORE INTO clubs(id,name,teacher,room,icon,capacity) VALUES(?1,?2,?3,?4,?5,?6)
                ON CONFLICT(id) DO UPDATE SET name=?2,teacher=?3,room=?4,icon=?5,capacity=?6",
                params![id,a.name.trim(),a.teacher.trim(),a.room.trim(),a.icon,a.capacity])?==1,"Группа с таким названием уже есть")?;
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
                    room: &a.room,
                },
                id,
                None,
                Some(&a.teacher),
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
             VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10) ON CONFLICT(id) DO UPDATE SET
             club=?2,day=?3,start=?4,finish=?5,name=?6,teacher=?7,room=?8,icon=?9,capacity=?10",
                params![
                    id,
                    club,
                    day,
                    start,
                    finish,
                    a.name.trim(),
                    a.teacher.trim(),
                    a.room.trim(),
                    a.icon,
                    a.capacity
                ],
            )?;
        }
        Action::DeleteLesson { id } => {
            check(c.execute("DELETE FROM lessons WHERE id=?1 AND NOT EXISTS(SELECT 1 FROM visits WHERE lesson=?1)",[id])?==1,
                "Нельзя удалить занятие с посещениями")?;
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
            date_ok(start)?;
            let finish = start + Duration::days(i64::from(days) - 1);
            let cid = match who {
                Some(id) => id,
                None => client(c, None, person.ok_or("Выберите клиента")?)?,
            };
            let overlap: bool = c.query_row(
                "SELECT EXISTS(SELECT 1 FROM passes p WHERE client=?1 AND club IS ?2
                AND (frozen IS NOT NULL OR (start<=?3 AND finish>=?4))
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
        Action::Freeze { id } => {
            let (start,finish,frozen,left):(String,String,Option<String>,bool)=c.query_row(
               "SELECT start,finish,frozen,quota IS NULL OR quota>(SELECT count(*) FROM visits WHERE pass=p.id)
                FROM passes p WHERE id=?",[id],|r| Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?)))?;
            if let Some(f) = frozen {
                let elapsed = today - date(&f)?;
                check(elapsed >= Duration::zero(), "Проверьте системную дату")?;
                let end = (date(&finish)? + elapsed).to_string();
                c.execute(
                    "UPDATE passes SET finish=?,frozen=NULL WHERE id=?",
                    params![end, id],
                )?;
            } else {
                check(
                    start <= day_iso && finish >= day_iso && left,
                    "Можно заморозить только действующий абонемент",
                )?;
                let next: bool = c.query_row(
                    "SELECT EXISTS(SELECT 1 FROM passes p JOIN passes n
                    ON n.client=p.client AND n.club IS p.club AND n.start>p.finish WHERE p.id=?)",
                    [id],
                    |r| r.get(0),
                )?;
                check(!next, "Уже оформлен следующий абонемент")?;
                c.execute(
                    "UPDATE passes SET frozen=? WHERE id=?",
                    params![day_iso, id],
                )?;
            }
        }
        Action::Visit { pass, lesson } => {
            let (day, club) = if let Some(id) = lesson {
                let (day,club,available):(String,Option<i64>,bool)=c.query_row(
                    "SELECT day,club,capacity>(SELECT count(*) FROM visits WHERE lesson=?) FROM lessons WHERE id=?",
                    [id,id],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?)))?;
                check(available, "Все места заняты")?;
                (day, club)
            } else {
                (day_iso.clone(), None)
            };
            check(
                day <= day_iso,
                "Посещение можно отметить в день занятия или позже",
            )?;
            let ok: bool = c.query_row(
                "SELECT EXISTS(SELECT 1 FROM passes p WHERE id=?1 AND club IS ?2
              AND start<=?3 AND finish>=?3 AND frozen IS NULL
              AND (quota IS NULL OR quota>(SELECT count(*) FROM visits WHERE pass=p.id))
              AND NOT EXISTS (SELECT 1 FROM visits v JOIN passes p2 ON p2.id=v.pass
                WHERE v.lesson IS ?4 AND v.day=?3 AND p2.client=p.client))",
                params![pass, club, day, lesson],
                |r| r.get(0),
            )?;
            check(ok, "Посещение уже отмечено или нет подходящего абонемента")?;
            c.execute(
                "INSERT INTO visits(pass,lesson,day,recorded) VALUES(?,?,?,?)",
                params![pass, lesson, day, now],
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
        "clients", "clubs", "lessons", "notes", "rentals", "shifts", "passes", "visits", "invoices",
    ] {
        let mut stmt = c.prepare(&format!("SELECT * FROM {table} ORDER BY id DESC"))?;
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
    let clock = Local::now();
    if tx.execute("INSERT OR IGNORE INTO meta VALUES (1,0)", [])? == 1 && demo {
        crate::demo::seed(&tx, clock.date_naive())?;
    }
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
