use chrono::{Duration, NaiveDate};
use rusqlite::{params, Connection};

pub fn seed(c: &Connection, today: NaiveDate) -> crate::db::Result<()> {
    let day = |n| (today + Duration::days(n)).to_string();
    c.execute(
        "INSERT INTO shifts VALUES(1,?,?)",
        params![format!("{}T08:00", day(-7)), format!("{}T21:00", day(-7))],
    )?;
    c.execute(
        "INSERT INTO shifts VALUES(2,?,NULL)",
        [format!("{today}T08:00")],
    )?;
    for (i, (name, teacher, room, icon, cap, start, finish)) in [
        (
            "Утренний фитнес",
            "Анна Белова",
            "Зал 1",
            "fitness",
            12,
            "08:30",
            "09:30",
        ),
        (
            "Робототехника",
            "Илья Волков",
            "Кабинет 2",
            "robot",
            8,
            "11:00",
            "12:00",
        ),
        (
            "Живопись",
            "Мария Орлова",
            "Арт-студия",
            "art",
            10,
            "16:00",
            "17:00",
        ),
        (
            "Детские танцы",
            "Елена Лебедева",
            "Зал 2",
            "dance",
            12,
            "17:30",
            "18:30",
        ),
        ("Йога", "Анна Белова", "Зал 1", "yoga", 12, "19:00", "20:00"),
    ]
    .into_iter()
    .enumerate()
    {
        let club = if i == 0 { None } else { Some(i as i64) };
        if i != 0 {
            c.execute(
                "INSERT INTO clubs VALUES(?,?,?,?,?,?)",
                params![club, name, teacher, room, icon, cap],
            )?;
        }
        for offset in [0, -7, -2, 1, 3, 7, 14] {
            c.execute(
                "INSERT INTO lessons(club,day,start,finish,name,teacher,room,icon,capacity)
             VALUES(?,?,?,?,?,?,?,?,?)",
                params![
                    club,
                    day(offset),
                    start,
                    finish,
                    name,
                    teacher,
                    room,
                    icon,
                    cap
                ],
            )?;
        }
    }
    for (i, (name, club)) in [
        ("Алиса Смирнова", 2),
        ("Иван Иванов", 0),
        ("Артём Михайлов", 1),
        ("София Крылова", 3),
        ("Виктория Фролова", 4),
        ("Ольга Морозова", 0),
        ("Егор Кузнецов", 1),
        ("Анна Миронова", 0),
        ("Павел Соколов", 0),
        ("Арина Белова", 2),
        ("Михаил Петров", 0),
        ("Никита Зайцев", 1),
        ("Евгения Петрова", 0),
        ("Максим Сергеев", 0),
        ("Тимофей Васильев", 1),
        ("Александр Романов", 0),
    ]
    .into_iter()
    .enumerate()
    {
        let cid = 10001 + i as i64;
        let guardian = if i == 0 {
            "Ирина Смирнова"
        } else {
            ""
        };
        c.execute(
            "INSERT INTO clients(id,name,phone,guardian) VALUES(?,?,?,?)",
            params![cid, name, format!("+7 (000) 100-20-{i:02}"), guardian],
        )?;
        let (shift, offset, cost, payment) = match i {
            0 => (2, 0, 3200, "card"),
            1 => (2, 0, 4800, "cash"),
            2 => (2, 0, 3600, "card"),
            _ => (1, -7, 3200, "card"),
        };
        let direction = (club != 0).then_some(club);
        c.execute("INSERT INTO passes(client,club,shift,sold,start,finish,quota,amount,payment) VALUES(?,?,?,?,?,?,?,?,?)",
          params![cid,direction,shift,format!("{}T08:{:02}",day(offset),i+5),day(offset),day(offset+29),direction.map(|_|8),cost,payment])?;
        if club == 0 || club == 1 {
            c.execute(
                "INSERT INTO visits(pass,lesson,day,recorded)
              SELECT ?,id,day,day||'T'||start FROM lessons WHERE day=? AND club IS ?",
                params![c.last_insert_rowid(), day(0), direction],
            )?;
        }
    }
    c.execute(
        "INSERT INTO passes(client,shift,sold,start,finish,amount,payment)
        VALUES(10002,1,?,?,?,?, 'cash')",
        params![format!("{}T14:00", day(-7)), day(-7), day(-1), 1400],
    )?;
    c.execute(
        "UPDATE clients SET memo='Предпочитает утренние тренировки.' WHERE id=10002",
        [],
    )?;
    for (offset, body, done) in [
        (0, "Позвонить маме Артёма по поводу продления", 0),
        (0, "Заказать краски для студии живописи", 0),
        (0, "Проверить инвентарь в зале № 1", 1),
        (-3, "Уточнить расписание на следующую неделю", 1),
        (2, "Подготовить зал к открытому уроку", 0),
        (7, "Заказать питьевую воду", 0),
        (-13, "Проверить остатки материалов", 1),
        (-20, "Обновить расписание", 1),
        (14, "Встреча с преподавателями", 0),
    ] {
        c.execute(
            "INSERT INTO notes(day,body,done) VALUES(?,?,?)",
            params![day(offset), body, done],
        )?;
    }
    for (offset, name) in [
        (0, "Ирина Белова"),
        (-8, "Максим"),
        (-19, "Ольга"),
        (6, "Владислав"),
        (17, "Наталья"),
    ] {
        c.execute(
            "INSERT INTO rentals(day,customer,phone,room,start,finish,memo) VALUES(?,?,'+7 (000) 222-33-44','Зал 2','13:00','15:00','Подготовить стол на 8 человек')",
            params![day(offset), name],
        )?;
    }
    c.execute("INSERT INTO invoices(day,number,company,amount,memo) VALUES(?, 'А-017','АртЛиния',2350,'Кисти и бумага для студии')",[day(-2)])?;
    Ok(())
}
