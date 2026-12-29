use chrono::{Datelike, Duration, NaiveDate};
use rusqlite::{params, Connection};
use std::collections::{HashMap, HashSet};

#[derive(Clone, Copy)]
enum Profile {
    Loyal,
    LoyalSoon,
    New,
    Frozen,
    Planned,
    Lapsed,
    OverdueOne,
    TodaySale,
}

struct ClientPlan {
    id: i64,
    name: &'static str,
    phone: &'static str,
    guardian: &'static str,
    birth: &'static str,
    card: &'static str,
    memo: &'static str,
    primary: Option<i64>,
    secondary: Option<Option<i64>>,
    profile: Profile,
}

struct Rng(u32);
impl Rng {
    fn next_f64(&mut self) -> f64 {
        self.0 = self.0.wrapping_mul(1664525).wrapping_add(1013904223);
        (self.0 as f64) / (u32::MAX as f64)
    }
}

fn spec_for(club: Option<i64>) -> (Option<i64>, i64) {
    match club {
        None => (None, 4800),
        Some(1) => (Some(8), 3600),
        Some(2) => (Some(8), 3200),
        Some(3) => (Some(8), 3400),
        Some(4) => (Some(8), 3200),
        Some(5) => (Some(8), 2900),
        Some(6) => (Some(12), 4800),
        Some(7) => (Some(8), 4200),
        Some(8) => (Some(12), 6800),
        Some(9) => (Some(8), 3400),
        Some(10) => (Some(8), 3200),
        Some(_) => (Some(8), 3200),
    }
}

pub fn seed(c: &Connection, today: NaiveDate) -> crate::db::Result<()> {
    let day = |n: i64| (today + Duration::days(n)).to_string();

    for (id, name, phone, color) in [
        (1_i64, "Анна Соколова", "+7 (916) 412-35-18", 0_i64),
        (2_i64, "Мария Орлова", "+7 (926) 538-74-09", 1_i64),
        (3_i64, "Дарья Волкова", "+7 (903) 649-21-57", 2_i64),
    ] {
        c.execute(
            "INSERT INTO admins(id, name, phone, color, active) VALUES(?,?,?,?,1)",
            params![id, name, phone, color],
        )?;
    }

    c.execute(
        "INSERT INTO shifts(id,opened,closed,opened_by,closed_by,close_status,close_note)
         VALUES(1,?,?,1,2,'ok','Касса сведена копейка в копейку, зал проверен, ключи переданы Марии.')",
        params![format!("{}T08:00", day(-7)), format!("{}T22:00", day(-7))],
    )?;
    c.execute(
        "INSERT INTO shifts(id,opened,closed,opened_by,closed_by,close_status,close_note)
         VALUES(2,?,NULL,1,NULL,'','')",
        [format!("{today}T08:00")],
    )?;

    let shift_notes = [
        "Касса сведена, терминал закрыт, замечаний нет.",
        "Все ключи на месте, зал проветрен, свет выключен.",
        "Проверили воду в кулере — хватит ещё на 2 дня.",
        "Отличная посещаемость вечером, родители хвалили открытый урок.",
        "Поправили замок в раздевалке № 1, закрывается плавно.",
        "Привезли свежие полотенца и бумагу для студии живописи.",
        "Сверка эквайринга прошла ровно, размен 3 000 ₽ оставлен в кассе.",
        "Передала Марии список звонков на утро по продлению абонементов.",
        "Напомнили двум клиентам о завершении срока на этой неделе.",
        "Уборка проведена полностью, коврики протёрты антисептиком.",
        "Записали 2 новых семьи на пробное занятие в субботу.",
        "День прошёл спокойно, без отмен и задержек.",
        "Пополнили аптечку и стаканчики у кулера.",
        "Закрыли смену чуть позже — задержка после детского дня рождения.",
        "Проверили остаток чековой ленты, поставили новый рулон.",
        "Тренеры сдали журналы посещений, все отметки внесены.",
        "Обновили объявление на доске в холле по расписанию на каникулы.",
        "Отправили напоминания в мессенджер по завтрашним группам.",
    ];
    let mut shift_by_day: HashMap<String, i64> = HashMap::new();
    shift_by_day.insert(day(-7), 1);
    shift_by_day.insert(day(0), 2);
    let mut hist_shift_id = 100_i64;
    for offset in -65..=-1 {
        if offset == -7 {
            continue;
        }
        let d = day(offset);
        let sid = hist_shift_id;
        hist_shift_id += 1;
        shift_by_day.insert(d.clone(), sid);
        let opener = (offset.unsigned_abs() % 3) as i64 + 1;
        let closer = if offset.unsigned_abs() % 2 == 0 {
            opener
        } else {
            ((offset.unsigned_abs() + 1) % 3) as i64 + 1
        };
        let (status, note) = match offset {
            -5 => (
                "issue",
                "Расхождение по кассе 200 ₽ — ошибочно выдана лишняя сдача, служебная записка в папке.",
            ),
            -22 => (
                "issue",
                "Терминал завис на 15 минут вечером, две оплаты сверены вручную по выписке банка.",
            ),
            -41 => (
                "issue",
                "Перегорела лампа в раздевалке № 2, заявку отправили электрику на завтра.",
            ),
            _ => (
                "ok",
                shift_notes[((offset * 3 + 5).unsigned_abs() as usize) % shift_notes.len()],
            ),
        };
        c.execute(
            "INSERT INTO shifts(id,opened,closed,opened_by,closed_by,close_status,close_note)
             VALUES(?,?,?,?,?,?,?)",
            params![
                sid,
                format!("{d}T08:00"),
                format!("{d}T22:00"),
                opener,
                closer,
                status,
                note
            ],
        )?;
    }

    let ws_notes = [
        "Замена на вечер — попросила Мария",
        "Помощь на открытом уроке по живописи",
        "Приёмка поставки воды и хозтоваров",
        "Инвентаризация ковриков и перчаток",
        "Обзвон родителей по продлению на следующий месяц",
        "Генеральная уборка после детского праздника",
        "Подготовка фотозоны к новогоднему утреннику",
        "Проверка терминала и остатка чековой ленты",
        "Обучение работе с новым графиком смен",
        "Задержка на 30 мин — поздняя аренда зала",
    ];
    for offset in -65..=20 {
        let d = day(offset);
        let cycle = (offset + 120) % 6;
        let maybe_note = |s: i64| -> &str {
            if (offset * 7 + s).unsigned_abs() % 9 == 0 {
                ws_notes[((offset + s).unsigned_abs() as usize) % ws_notes.len()]
            } else {
                ""
            }
        };
        match cycle {
            0 => {
                c.execute(
                    "INSERT INTO work_shifts(day,admin,start,finish,kind,note) VALUES(?,1,'08:00','22:00','full',?)",
                    params![d, maybe_note(1)],
                )?;
            }
            1 => {
                c.execute(
                    "INSERT INTO work_shifts(day,admin,start,finish,kind,note) VALUES(?,1,'08:00','15:00','morning',?)",
                    params![d, maybe_note(2)],
                )?;
                c.execute(
                    "INSERT INTO work_shifts(day,admin,start,finish,kind,note) VALUES(?,2,'15:00','22:00','evening',?)",
                    params![d, maybe_note(3)],
                )?;
            }
            2 => {
                c.execute(
                    "INSERT INTO work_shifts(day,admin,start,finish,kind,note) VALUES(?,2,'08:00','22:00','full',?)",
                    params![d, maybe_note(4)],
                )?;
            }
            3 => {
                c.execute(
                    "INSERT INTO work_shifts(day,admin,start,finish,kind,note) VALUES(?,3,'08:00','15:00','morning',?)",
                    params![d, maybe_note(5)],
                )?;
                c.execute(
                    "INSERT INTO work_shifts(day,admin,start,finish,kind,note) VALUES(?,1,'15:00','22:00','evening',?)",
                    params![d, maybe_note(6)],
                )?;
            }
            4 => {
                c.execute(
                    "INSERT INTO work_shifts(day,admin,start,finish,kind,note) VALUES(?,3,'08:00','22:00','full',?)",
                    params![d, maybe_note(7)],
                )?;
            }
            _ => {
                c.execute(
                    "INSERT INTO work_shifts(day,admin,start,finish,kind,note) VALUES(?,2,'08:00','15:00','morning',?)",
                    params![d, maybe_note(8)],
                )?;
                let n = maybe_note(9);
                c.execute(
                    "INSERT INTO work_shifts(day,admin,start,finish,kind,note) VALUES(?,3,'15:00','22:00','evening',?)",
                    params![d, if n.is_empty() { "Замена на вечер" } else { n }],
                )?;
            }
        }
    }
    c.execute(
        "INSERT INTO work_shifts(day,admin,start,finish,kind,note) VALUES(?,1,'10:00','14:00','custom','Помощь на утреннем мероприятии')",
        [day(3)],
    )?;
    c.execute(
        "INSERT INTO work_shifts(day,admin,start,finish,kind,note) VALUES(?,2,'11:00','15:00','custom','Сверка накладных и архив договоров')",
        [day(-12)],
    )?;

    for (off, title, closed) in [
        (-55, "День народного единства · сокращённый", 0),
        (2, "Новый год · сокращённый до 17:00", 0),
        (3, "Новый год · выходной", 1),
        (4, "Новогодние каникулы · сокращённый", 0),
    ] {
        c.execute(
            "INSERT INTO holidays(day,title,closed) VALUES(?,?,?)",
            params![day(off), title, closed],
        )?;
    }

    let clubs: [(i64, &str, &str, &str, i64); 10] = [
        (1, "Робототехника", "Илья Волков", "robot", 8),
        (2, "Живопись", "Мария Орлова", "art", 10),
        (3, "Танцы", "Елена Лебедева", "dance", 12),
        (4, "Йога", "Анна Белова", "yoga", 12),
        (5, "Шахматы", "Дмитрий Новиков", "study", 8),
        (6, "Бокс", "Алексей Морозов", "fitness", 12),
        (7, "Тайский бокс", "Игорь Смирнов", "fitness", 10),
        (8, "ГКП", "Ольга Соколова", "study", 12),
        (9, "Группа с Марией", "Мария Орлова", "art", 8),
        (10, "Группа с Анной", "Анна Белова", "yoga", 12),
    ];
    for (id, name, teacher, icon, cap) in clubs {
        c.execute(
            "INSERT INTO clubs(id,name,teacher,room,icon,capacity) VALUES(?,?,?,'',?,?)",
            params![id, name, teacher, icon, cap],
        )?;
    }

    let rules: [(i64, &[u8], &str, &str); 18] = [
        (10, &[1, 2, 3, 4, 5, 6, 7], "10:00", "11:00"),
        (2, &[1, 2, 3, 4, 5, 7], "16:00", "17:00"),
        (2, &[6], "10:00", "11:00"),
        (8, &[1, 2, 3, 4, 5], "09:00", "12:00"),
        (5, &[1, 3, 5], "15:00", "16:00"),
        (5, &[6], "11:30", "12:30"),
        (1, &[2, 4], "11:00", "12:00"),
        (1, &[6], "13:00", "14:00"),
        (3, &[1, 3, 5], "17:30", "18:30"),
        (3, &[6], "12:00", "13:00"),
        (6, &[1, 3, 5], "18:00", "19:00"),
        (7, &[2, 4], "18:00", "19:00"),
        (7, &[6], "14:00", "15:00"),
        (9, &[2, 4], "17:30", "18:30"),
        (9, &[6], "11:30", "12:30"),
        (9, &[7], "14:00", "15:00"),
        (4, &[1, 3, 5], "19:30", "20:30"),
        (4, &[7], "11:30", "12:30"),
    ];
    for (club_id, days, start, finish) in rules {
        let (_, _, teacher, _, cap) = clubs.iter().find(|c| c.0 == club_id).unwrap();
        for &wd in days {
            c.execute(
                "INSERT INTO club_rules(club,weekday,start,finish,teacher,room,capacity)
                 VALUES(?,?,?,?,?,'',?)",
                params![club_id, wd, start, finish, teacher, cap],
            )?;
        }
    }

    for offset in -64..=-1 {
        let wd = (today + Duration::days(offset)).weekday().number_from_monday();
        if wd == 1 || wd == 3 || wd == 5 {
            c.execute(
                "INSERT INTO lessons(club,day,start,finish,name,teacher,room,icon,capacity)
                 VALUES(NULL,?,'08:30','09:30','Утренний фитнес','Анна Белова','','fitness',12)",
                [day(offset)],
            )?;
        }
    }

    let horizon = today + Duration::days(crate::db::RULE_HORIZON_DAYS);
    crate::db::materialize_rules(c, today - Duration::days(65), horizon, None)?;
    c.execute(
        "UPDATE meta SET rule_horizon=? WHERE id=1",
        [horizon.to_string()],
    )?;

    // Index past lessons by (club, day)
    let mut lessons_by_club_day: HashMap<(Option<i64>, String), (i64, String)> = HashMap::new();
    {
        let mut stmt = c.prepare(
            "SELECT id, club, day, start FROM lessons WHERE cancelled=0 AND day < ? ORDER BY start",
        )?;
        let mut rows = stmt.query([today.to_string()])?;
        while let Some(row) = rows.next()? {
            let id: i64 = row.get(0)?;
            let club: Option<i64> = row.get(1)?;
            let d: String = row.get(2)?;
            let start: String = row.get(3)?;
            lessons_by_club_day.entry((club, d)).or_insert((id, start));
        }
    }

    // Note: client 10002 has NO club=4 pass; client 10005 has an active club=4 pass;
    // client 10051 (club=4, TodaySale) is placed after lapsed 10067 so the newest club=4 pass is active!
    let roster: &[ClientPlan] = &[
        ClientPlan { id: 10001, name: "Алиса Смирнова", phone: "+7 (916) 240-11-01", guardian: "Ирина Смирнова", birth: "2016-04-12", card: "FA-10001", memo: "Очень любит акварель. Забирает мама или бабушка (Нина Петровна, звонить заранее за 10 минут).", primary: Some(2), secondary: Some(Some(3)), profile: Profile::TodaySale },
        ClientPlan { id: 10002, name: "Иван Иванов", phone: "+7 (926) 318-45-02", guardian: "", birth: "1991-08-23", card: "FA-10002", memo: "Предпочитает утренние тренировки к 8:30. Всегда берёт шкафчик № 14. Интересовался годовым тарифом.", primary: None, secondary: None, profile: Profile::TodaySale },
        ClientPlan { id: 10003, name: "Артём Михайлов", phone: "+7 (903) 511-29-03", guardian: "Наталья Михайлова", birth: "2015-11-05", card: "FA-10003", memo: "Собранный, быстро усваивает программирование датчиков. Мама просила напомнить о продлении за 5 дней.", primary: Some(1), secondary: None, profile: Profile::TodaySale },
        ClientPlan { id: 10004, name: "София Крылова", phone: "+7 (985) 602-17-04", guardian: "Елена Крылова", birth: "2014-02-19", card: "FA-10004", memo: "Участвовала в осеннем концерте, сильная база. Оплата всегда картой после занятия.", primary: Some(3), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10005, name: "Виктория Фролова", phone: "+7 (915) 734-88-05", guardian: "", birth: "1993-07-07", card: "FA-10005", memo: "Ходит на вечернюю йогу Пн/Ср/Пт. Просила ставить в известность при замене преподавателя.", primary: Some(4), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10006, name: "Ольга Морозова", phone: "+7 (925) 419-63-06", guardian: "", birth: "1988-09-14", card: "FA-10006", memo: "Занимается силовыми 3 раза в неделю. В ноябре была простуда — неделю пропустила, вернулась в ритм.", primary: None, secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10007, name: "Егор Кузнецов", phone: "+7 (916) 882-14-07", guardian: "Татьяна Кузнецова", birth: "2013-06-30", card: "FA-10007", memo: "Пришёл по рекомендации от Артёма Михайлова. Работают в паре над проектом для зимней выставки.", primary: Some(1), secondary: Some(Some(5)), profile: Profile::Loyal },
        ClientPlan { id: 10008, name: "Анна Миронова", phone: "+7 (909) 271-52-08", guardian: "", birth: "1995-12-03", card: "FA-10008", memo: "Совмещает зал с вечерней йогой. Подарили сертификат подруге на день рождения.", primary: None, secondary: Some(Some(4)), profile: Profile::Loyal },
        ClientPlan { id: 10009, name: "Павел Соколов", phone: "+7 (926) 904-37-09", guardian: "", birth: "1986-03-21", card: "FA-10009", memo: "Абонемент заканчивается через 2 дня — обещал продлить в пятницу после зарплаты.", primary: None, secondary: None, profile: Profile::LoyalSoon },
        ClientPlan { id: 10010, name: "Арина Белова", phone: "+7 (916) 356-71-10", guardian: "Светлана Белова", birth: "2017-01-16", card: "FA-10010", memo: "Сегодня последний день абонемента по живописи. Семья довольна, рисунки забирают домой каждую неделю.", primary: Some(2), secondary: None, profile: Profile::LoyalSoon },
        ClientPlan { id: 10011, name: "Михаил Петров", phone: "+7 (903) 748-19-11", guardian: "", birth: "1989-10-11", card: "FA-10011", memo: "Не продлил зал в конце декабря — сказал, что уехал в командировку до середины января. Перезвонить 15-го.", primary: None, secondary: None, profile: Profile::Lapsed },
        ClientPlan { id: 10012, name: "Никита Зайцев", phone: "+7 (915) 623-44-12", guardian: "Олег Зайцев", birth: "2014-08-08", card: "FA-10012", memo: "Осталось 2 занятия по робототехнике, папа планирует докупить 8 на январь сразу после каникул.", primary: Some(1), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10013, name: "Евгения Петрова", phone: "+7 (925) 187-95-13", guardian: "", birth: "1992-05-25", card: "FA-10013", memo: "Временно приостановила посещения — сменила работу, неудобно добираться по будням. Спросить про выходные.", primary: None, secondary: None, profile: Profile::Lapsed },
        ClientPlan { id: 10014, name: "Максим Сергеев", phone: "+7 (985) 490-28-14", guardian: "", birth: "1990-11-29", card: "FA-10014", memo: "Регулярно ходит по вечерам после 19:00. Просил продлить карту на 30 дней при следующем визите.", primary: None, secondary: None, profile: Profile::LoyalSoon },
        ClientPlan { id: 10015, name: "Тимофей Васильев", phone: "+7 (916) 715-03-15", guardian: "Юлия Васильева", birth: "2016-07-02", card: "FA-10015", memo: "Пропуски в ноябре из-за ОРВИ, осталось 1 занятие в текущем абонементе. Нужна справка от педиатра для переноса.", primary: Some(1), secondary: None, profile: Profile::OverdueOne },
        ClientPlan { id: 10016, name: "Александр Романов", phone: "+7 (926) 832-66-16", guardian: "", birth: "1984-01-31", card: "FA-10016", memo: "Приходит к открытию в 8:00. Оставил хороший отзыв на Яндекс Картах 12 декабря.", primary: None, secondary: None, profile: Profile::LoyalSoon },
        ClientPlan { id: 10020, name: "Ксения Новикова", phone: "+7 (916) 501-12-20", guardian: "Анна Новикова", birth: "2015-03-09", card: "FA-10020", memo: "Любит гуашь и пастель. В декабре нарисовала открытки для всей семьи, просит записать на зимний мастер-класс.", primary: Some(2), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10021, name: "Дарья Семёнова", phone: "+7 (926) 614-27-21", guardian: "", birth: "1994-06-18", card: "FA-10021", memo: "Перешла с индивидуальных занятий в вечернюю группу йоги. Замечает улучшение сна и осанки.", primary: Some(4), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10022, name: "Кирилл Волков", phone: "+7 (903) 729-33-22", guardian: "Дмитрий Волков", birth: "2012-09-27", card: "FA-10022", memo: "Занимается шахматами 3 раза в неделю. Готовится к районному турниру в феврале.", primary: Some(5), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10023, name: "Матвей Егоров", phone: "+7 (915) 843-41-23", guardian: "Марина Егорова", birth: "2017-12-04", card: "FA-10023", memo: "Быстро адаптировался в ГКП. Аллергия на цитрусовые — учитывать при перекусах и праздниках.", primary: Some(8), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10024, name: "Денис Козлов", phone: "+7 (925) 957-58-24", guardian: "", birth: "1996-02-11", card: "FA-10024", memo: "Приходит на бокс по понедельникам, средам и пятницам. Бинты и капа свои, иногда арендует перчатки.", primary: Some(6), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10025, name: "Полина Орлова", phone: "+7 (985) 108-64-25", guardian: "Ирина Орлова", birth: "2015-05-20", card: "FA-10025", memo: "Сестра Льва Орлова (ГКП). Оплачивают оба абонемента вместе наличными в начале месяца.", primary: Some(3), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10026, name: "Лев Орлов", phone: "+7 (985) 108-64-25", guardian: "Ирина Орлова", birth: "2019-10-08", card: "FA-10026", memo: "Брат Полины Орловой. Спокойный, любит лепку и настольные игры. Днём спит дома после 12:30.", primary: Some(8), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10027, name: "Руслан Ахметов", phone: "+7 (916) 219-75-27", guardian: "", birth: "1989-04-02", card: "FA-10027", memo: "Опытный боец, ходит на тайский бокс. Иногда помогает новичкам отрабатывать связки.", primary: Some(7), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10028, name: "Екатерина Лебедева", phone: "+7 (926) 334-89-28", guardian: "", birth: "1991-07-15", card: "FA-10028", memo: "Заморозила абонемент на новогоднюю поездку в Сочи, вернётся к тренировкам после праздников.", primary: Some(4), secondary: None, profile: Profile::Frozen },
        ClientPlan { id: 10029, name: "Варвара Титова", phone: "+7 (903) 446-91-29", guardian: "Ольга Титова", birth: "2016-11-23", card: "FA-10029", memo: "Занимается у Марии. Хочет попробовать ещё и танцы по субботам после каникул.", primary: Some(9), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10030, name: "Глеб Мельников", phone: "+7 (915) 558-14-30", guardian: "Сергей Мельников", birth: "2014-01-29", card: "FA-10030", memo: "Очень внимательный, любит тактические задачи. Участвовал в сеансе одновременной игры 15 декабря.", primary: Some(5), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10031, name: "Юлия Антонова", phone: "+7 (925) 671-22-31", guardian: "", birth: "1987-08-06", card: "FA-10031", memo: "Регулярно посещает утреннюю «Группу с Анной». Просила присылать анонсы дыхательных практик в WhatsApp.", primary: Some(10), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10032, name: "Артём Савельев", phone: "+7 (985) 782-36-32", guardian: "", birth: "1997-03-17", card: "FA-10032", memo: "Новый клиент — пришёл после пробной тренировки по боксу. Доволен тренером и атмосферой.", primary: Some(6), secondary: None, profile: Profile::New },
        ClientPlan { id: 10033, name: "Милана Громова", phone: "+7 (916) 894-48-33", guardian: "Наталья Громова", birth: "2018-06-12", card: "FA-10033", memo: "Ходит в ГКП 3 раза в неделю. Напоминать маме, если забывают сменную обувь.", primary: Some(8), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10034, name: "Николай Фёдоров", phone: "+7 (926) 112-55-34", guardian: "", birth: "1982-12-28", card: "FA-10034", memo: "Старый клиент, ходит в зал вечером. Предпочитает оплату картой, договор распечатали 2 ноября.", primary: None, secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10035, name: "Вероника Денисова", phone: "+7 (903) 225-67-35", guardian: "Елена Денисова", birth: "2015-09-03", card: "FA-10035", memo: "Пробовала танцы и рисование, осталась на танцах. Осталось 2 неиспользованных занятия с прошлого месяца.", primary: Some(3), secondary: None, profile: Profile::OverdueOne },
        ClientPlan { id: 10036, name: "Семён Калинин", phone: "+7 (915) 337-79-36", guardian: "Андрей Калинин", birth: "2014-04-21", card: "FA-10036", memo: "В декабре часто болел, попросили отложить 3 занятия на январь — согласовано с Ильёй Волковым.", primary: Some(1), secondary: None, profile: Profile::OverdueOne },
        ClientPlan { id: 10037, name: "Надежда Макарова", phone: "+7 (925) 449-81-37", guardian: "", birth: "1990-02-14", card: "FA-10037", memo: "Занимается у Анны по утрам. Продлевает абонемент без напоминаний за несколько дней до конца.", primary: Some(10), secondary: Some(Some(2)), profile: Profile::Loyal },
        ClientPlan { id: 10038, name: "Игорь Тарасов", phone: "+7 (985) 561-92-38", guardian: "", birth: "1993-11-10", card: "FA-10038", memo: "Ходит на тайский бокс по вторникам и четвергам. Попросил заказать новые щитки размера L.", primary: Some(7), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10039, name: "Софья Захарова", phone: "+7 (916) 673-04-39", guardian: "Виктория Захарова", birth: "2017-07-26", card: "FA-10039", memo: "Записана в группу с Марией. Рисует с удовольствием, немного стесняется отвечать при новых детях.", primary: Some(9), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10040, name: "Роман Ковалёв", phone: "+7 (926) 785-16-40", guardian: "", birth: "1985-05-05", card: "FA-10040", memo: "Абонемент заморожен — травма плеча, врач рекомендовал паузу на 10 дней. Созвониться перед возвращением.", primary: Some(6), secondary: None, profile: Profile::Frozen },
        ClientPlan { id: 10041, name: "Алёна Никитина", phone: "+7 (903) 897-28-41", guardian: "", birth: "1998-01-19", card: "FA-10041", memo: "Купила абонемент заранее — старт со 2-го числа, сразу после праздников. Скидка 5% не применялась.", primary: Some(4), secondary: None, profile: Profile::Planned },
        ClientPlan { id: 10042, name: "Фёдор Попов", phone: "+7 (915) 909-39-42", guardian: "Дарья Попова", birth: "2016-08-30", card: "FA-10042", memo: "Шахматы даются легко, выиграл школьный мини-турнир. Мама интересуется летним лагерем.", primary: Some(5), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10043, name: "Ева Соловьёва", phone: "+7 (925) 121-43-43", guardian: "Оксана Соловьёва", birth: "2019-03-11", card: "FA-10043", memo: "Младшая группа ГКП. Первую неделю плакала на прощании, сейчас заходит сама с улыбкой.", primary: Some(8), secondary: None, profile: Profile::New },
        ClientPlan { id: 10044, name: "Виталий Комаров", phone: "+7 (985) 233-57-44", guardian: "", birth: "1980-10-22", card: "FA-10044", memo: "Занимается в тренажёрном зале днём. Просил следить за температурой в кардиозоне.", primary: None, secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10045, name: "Таисия Григорьева", phone: "+7 (916) 345-69-45", guardian: "Мария Григорьева", birth: "2015-12-17", card: "FA-10045", memo: "Яркий прогресс в живописи за два месяца. Просила оставить её зимний пейзаж для выставки в холле.", primary: Some(2), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10046, name: "Ярослав Богданов", phone: "+7 (926) 457-71-46", guardian: "Антон Богданов", birth: "2013-02-07", card: "FA-10046", memo: "Обожает сборку Lego Mindstorms. Часто остаётся на 10 минут после урока задать вопросы тренеру.", primary: Some(1), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10047, name: "Светлана Васильева", phone: "+7 (903) 569-83-47", guardian: "", birth: "1979-06-24", card: "FA-10047", memo: "Посещает утреннюю «Группу с Анной». Просила распечатать новый договор на следующий год.", primary: Some(10), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10048, name: "Арсений Лазарев", phone: "+7 (915) 681-95-48", guardian: "Юлия Лазарева", birth: "2014-11-13", card: "FA-10048", memo: "Начал ходить на шахматы в конце ноября. Быстро подружился с Кириллом Волковым.", primary: Some(5), secondary: None, profile: Profile::New },
        ClientPlan { id: 10049, name: "Карина Исаева", phone: "+7 (925) 793-07-49", guardian: "", birth: "1995-04-28", card: "FA-10049", memo: "Танцы + зал. Участвует в съёмке ролика для соцсетей студии 20 декабря.", primary: Some(3), secondary: Some(None), profile: Profile::Loyal },
        ClientPlan { id: 10050, name: "Тимур Сафин", phone: "+7 (985) 805-19-50", guardian: "", birth: "1992-09-09", card: "FA-10050", memo: "Ушёл в паузу после ноября — переезд в другой район. Оставил тёплый отзыв о тренере Игоре.", primary: Some(7), secondary: None, profile: Profile::Lapsed },
        ClientPlan { id: 10052, name: "Даниил Родионов", phone: "+7 (926) 139-34-52", guardian: "Елена Родионова", birth: "2016-05-16", card: "FA-10052", memo: "Осталось 2 занятия в ноябрьском абонементе — мама предупредила, что доходят их на этой неделе.", primary: Some(5), secondary: None, profile: Profile::OverdueOne },
        ClientPlan { id: 10053, name: "Ульяна Гусева", phone: "+7 (903) 241-46-53", guardian: "Анастасия Гусева", birth: "2018-02-22", card: "FA-10053", memo: "Группа с Марией. Не забывать прикреплять бейджик с именем на утренниках.", primary: Some(9), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10054, name: "Олег Сидоров", phone: "+7 (915) 353-58-54", guardian: "", birth: "1988-07-19", card: "FA-10054", memo: "Бокс по вечерам. Надёжный клиент, всегда оплачивает заранее за месяц.", primary: Some(6), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10055, name: "Диана Полякова", phone: "+7 (925) 465-62-55", guardian: "", birth: "1996-11-30", card: "FA-10055", memo: "Оформила абонемент с отложенным стартом, пока дорабатывает старый абонемент в другом районе.", primary: Some(10), secondary: None, profile: Profile::Planned },
        ClientPlan { id: 10056, name: "Константин Ильин", phone: "+7 (985) 577-74-56", guardian: "", birth: "1983-08-12", card: "FA-10056", memo: "Тайский бокс по выходным и четвергам. Просил напомнить о покупке бинтов при следующем визите.", primary: Some(7), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10057, name: "Аделина Мартынова", phone: "+7 (916) 689-86-57", guardian: "Гульназ Мартынова", birth: "2017-03-04", card: "FA-10057", memo: "Ходит на танцы с подругой Софией. Очень артистичная, любит выступать в первом ряду.", primary: Some(3), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10058, name: "Владимир Ершов", phone: "+7 (926) 701-98-58", guardian: "", birth: "1978-12-01", card: "FA-10058", memo: "Спортзал 4 раза в неделю. Просил уточнить график работы центра на 1–3 января.", primary: None, secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10059, name: "Злата Быкова", phone: "+7 (903) 813-11-59", guardian: "Екатерина Быкова", birth: "2019-06-07", card: "FA-10059", memo: "ГКП. Оплата прошла наличными через маму. Заморозка была в ноябре на время отпуска.", primary: Some(8), secondary: None, profile: Profile::Frozen },
        ClientPlan { id: 10060, name: "Илья Королёв", phone: "+7 (915) 925-23-60", guardian: "Татьяна Королёва", birth: "2015-10-14", card: "FA-10060", memo: "Пробовал робототехнику, не подошло по расписанию со школой. Ждём открытия субботней вечерней группы.", primary: Some(1), secondary: None, profile: Profile::Lapsed },
        ClientPlan { id: 10061, name: "Елизавета Моисеева", phone: "+7 (925) 147-35-61", guardian: "", birth: "1994-03-27", card: "FA-10061", memo: "Взяла абонемент в «Группу с Анной» на пробу, пришла с Юлией Антоновой.", primary: Some(10), secondary: None, profile: Profile::New },
        ClientPlan { id: 10062, name: "Сергей Власов", phone: "+7 (985) 259-47-62", guardian: "", birth: "1990-05-09", card: "FA-10062", memo: "Стабильно ходит на бокс. Прошлый месяц отходил все 12 занятий без единого пропуска.", primary: Some(6), secondary: None, profile: Profile::Loyal },
        ClientPlan { id: 10063, name: "Арина Филиппова", phone: "+7 (916) 361-59-63", guardian: "Ольга Филиппова", birth: "2016-09-18", card: "FA-10063", memo: "Осталось 3 занятия по живописи — из-за новогодней ёлки пропустили две среды.", primary: Some(2), secondary: None, profile: Profile::OverdueOne },
        ClientPlan { id: 10064, name: "Борис Никифоров", phone: "+7 (926) 473-61-64", guardian: "", birth: "1987-02-26", card: "FA-10064", memo: "Сменился график смен, перешёл на утренние посещения зала. На прошлой неделе хвалил новые коврики.", primary: None, secondary: None, profile: Profile::New },
        ClientPlan { id: 10065, name: "Валерия Субботина", phone: "+7 (903) 585-73-65", guardian: "", birth: "1997-07-04", card: "FA-10065", memo: "Тайский бокс дважды в неделю. Приходит строго вовремя, оплата только безнал.", primary: Some(7), secondary: None, profile: Profile::TodaySale },
        ClientPlan { id: 10066, name: "Степан Щербаков", phone: "+7 (915) 697-85-66", guardian: "Надежда Щербакова", birth: "2018-11-08", card: "FA-10066", memo: "Группа с Марией. Любит рисовать динозавров и машины, очень аккуратно убирает кисточки.", primary: Some(9), secondary: None, profile: Profile::New },
        ClientPlan { id: 10067, name: "Оксана Чернова", phone: "+7 (925) 709-97-67", guardian: "", birth: "1985-10-15", card: "FA-10067", memo: "Ушла в декабре в отпуск на месяц — предупредила, что продлит в середине января.", primary: Some(4), secondary: None, profile: Profile::Lapsed },
        ClientPlan { id: 10068, name: "Егор Абрамов", phone: "+7 (985) 811-09-68", guardian: "Иван Абрамов", birth: "2014-06-03", card: "FA-10068", memo: "Регулярный участник группы робототехники. Сегодня папа оплатил следующий месяц.", primary: Some(1), secondary: None, profile: Profile::TodaySale },
        ClientPlan { id: 10069, name: "Людмила Колесникова", phone: "+7 (916) 923-12-69", guardian: "", birth: "1981-04-08", card: "FA-10069", memo: "Ходит в «Группу с Анной» с октября. Заморозила карту на 6 дней из-за визита к родственникам.", primary: Some(10), secondary: None, profile: Profile::Frozen },
        ClientPlan { id: 10070, name: "Григорий Овчинников", phone: "+7 (926) 135-24-70", guardian: "", birth: "1993-12-19", card: "FA-10070", memo: "Планирует начать бокс с 3 числа — оплатил абонемент заранее, чтобы зафиксировать цену декабря.", primary: Some(6), secondary: None, profile: Profile::Planned },
        ClientPlan { id: 10071, name: "Нина Прохорова", phone: "+7 (903) 247-36-71", guardian: "Ирина Прохорова", birth: "2017-08-14", card: "FA-10071", memo: "Занимается в ГКП по будням. Сразу освоилась, помогает воспитателю накрывать стол для творчества.", primary: Some(8), secondary: None, profile: Profile::TodaySale },
        ClientPlan { id: 10072, name: "Павел Дорофеев", phone: "+7 (915) 359-48-72", guardian: "", birth: "1995-01-23", card: "FA-10072", memo: "Перешёл на зал после закрытия соседнего клуба. Доволен чистотой и графиком работы до 22:00.", primary: None, secondary: None, profile: Profile::New },
        ClientPlan { id: 10051, name: "Маргарита Киселёва", phone: "+7 (916) 917-21-51", guardian: "", birth: "1991-01-03", card: "FA-10051", memo: "Йога дважды в неделю. Иногда опаздывает на 5 минут из-за пробок — просит коврик ближе к двери.", primary: Some(4), secondary: None, profile: Profile::TodaySale },
    ];

    for p in roster {
        c.execute(
            "INSERT INTO clients(id,name,phone,guardian,memo,birth,card) VALUES(?,?,?,?,?,?,?)",
            params![p.id, p.name, p.phone, p.guardian, p.memo, p.birth, p.card],
        )?;
    }

    let countdown: [(i64, &str, &str, &str, Option<i64>, Option<i64>, i64, i64); 3] = [
        (10017, "Сергей Тестов", "+7 (000) 100-20-17", "МИН-3", Some(2), Some(8), 3200, 21),
        (10018, "Мария Тестова", "+7 (000) 100-20-18", "МИН-2", None, None, 4800, 22),
        (10019, "Дмитрий Тестов", "+7 (000) 100-20-19", "МИН-1", None, None, 4800, 23),
    ];
    for (cid, name, phone, card, club, quota, cost, sold_min) in countdown {
        c.execute(
            "INSERT INTO clients(id,name,phone,guardian,memo,birth,card)
             VALUES(?,?,?,'','Тестовый абонемент с обратным отсчётом по минутам.',?,?)",
            params![cid, name, phone, format!("199{}-05-15", cid % 10), card],
        )?;
        c.execute(
            "INSERT INTO passes(client,club,shift,sold,start,finish,quota,amount,payment)
             VALUES(?,?,2,?,?,?,?,?,'card')",
            params![
                cid,
                club,
                format!("{}T08:{sold_min:02}", day(0)),
                day(0),
                day(0),
                quota,
                cost
            ],
        )?;
    }

    let mut rng = Rng(20261229);
    let today_hours = ["09:15", "10:42", "11:20", "12:18", "14:35", "15:40", "16:12", "17:15", "18:05", "19:20"];
    let mut today_sale_idx = 0usize;

    let mut add_pass = |cid: i64,
                        club: Option<i64>,
                        start_off: i64,
                        days_len: i64,
                        quota: Option<i64>,
                        amount: i64,
                        pay: &str,
                        target_visits: i64,
                        sold_time: Option<&str>,
                        frozen: Option<String>,
                        frozen_until: Option<String>|
     -> crate::db::Result<()> {
        let start = day(start_off);
        let finish = day(start_off + days_len - 1);
        let sold_off = start_off.clamp(-65, 0);
        let sold_day = day(sold_off);
        let sid = if sold_off == 0 {
            2
        } else {
            *shift_by_day.get(&sold_day).unwrap_or(&1)
        };
        let hhmm = match sold_time {
            Some(s) => s.to_owned(),
            None => format!(
                "{:02}:{:02}",
                9 + (rng.next_f64() * 10.0) as i64,
                (rng.next_f64() * 60.0) as i64
            ),
        };
        c.execute(
            "INSERT INTO passes(client,club,shift,sold,start,finish,frozen,frozen_until,quota,amount,payment)
             VALUES(?,?,?,?,?,?,?,?,?,?,?)",
            params![
                cid,
                club,
                sid,
                format!("{sold_day}T{hhmm}"),
                start,
                finish,
                frozen,
                frozen_until,
                quota,
                amount,
                pay
            ],
        )?;
        let pid = c.last_insert_rowid();
        let last_off = (start_off + days_len - 1).min(-1);
        if target_visits <= 0 || start_off > last_off {
            return Ok(());
        }
        let cap = quota.map_or(target_visits, |q| target_visits.min(q));
        let mut pool = Vec::new();
        for d_off in start_off..=last_off {
            let ds = day(d_off);
            if let (Some(f), Some(fu)) = (&frozen, &frozen_until) {
                if &ds >= f && &ds <= fu {
                    continue;
                }
            }
            if club.is_none() || lessons_by_club_day.contains_key(&(club, ds)) {
                pool.push(d_off);
            }
        }
        if pool.is_empty() {
            pool.extend(start_off..=last_off);
        }
        let count = (cap as usize).min(pool.len());
        let mut used = HashSet::new();
        for i in 0..count {
            let ideal = ((i as f64 + 0.5) * pool.len() as f64 / count as f64) as usize;
            let r = rng.next_f64();
            let mut idx = ideal.min(pool.len() - 1);
            if r < 0.35 && idx > 0 {
                idx -= 1;
            } else if r > 0.7 && idx + 1 < pool.len() {
                idx += 1;
            }
            while used.contains(&idx) && idx + 1 < pool.len() {
                idx += 1;
            }
            while used.contains(&idx) && idx > 0 {
                idx -= 1;
            }
            used.insert(idx);
        }
        let mut chosen: Vec<usize> = used.into_iter().collect();
        chosen.sort_unstable();
        for idx in chosen {
            let d_off = pool[idx];
            let ds = day(d_off);
            let (lesson_id, rec_time) = if let Some((lid, lstart)) = lessons_by_club_day.get(&(club, ds.clone())) {
                (Some(*lid), format!("{ds}T{lstart}"))
            } else {
                (
                    None,
                    format!(
                        "{ds}T{:02}:{:02}",
                        8 + (rng.next_f64() * 12.0) as i64,
                        (rng.next_f64() * 60.0) as i64
                    ),
                )
            };
            c.execute(
                "INSERT INTO visits(pass,lesson,day,recorded) VALUES(?,?,?,?)",
                params![pid, lesson_id, ds, rec_time],
            )?;
        }
        Ok(())
    };

    for (idx, cl) in roster.iter().enumerate() {
        let idx = idx as i64;
        let (quota, amount) = spec_for(cl.primary);
        let pay = if idx % 4 == 2 { "cash" } else { "card" };
        let anchor = (idx * 7) % 18;
        match cl.profile {
            Profile::TodaySale => {
                let prev_end = -1 - (idx % 3);
                let prev_start = prev_end - 29;
                if prev_start >= -65 {
                    add_pass(cl.id, cl.primary, prev_start, 30, quota, amount, pay, quota.unwrap_or(9 + (idx % 5)), None, None, None)?;
                }
                let older_start = prev_start - 30;
                if older_start >= -65 {
                    add_pass(cl.id, cl.primary, older_start, 30, quota, amount, pay, quota.unwrap_or(8 + (idx % 4)), None, None, None)?;
                }
                let t = today_hours[today_sale_idx % today_hours.len()];
                today_sale_idx += 1;
                add_pass(cl.id, cl.primary, 0, 30, quota, amount, pay, 0, Some(t), None, None)?;
            }
            Profile::Loyal => {
                let cur_start = -5 - anchor;
                let prev_start = cur_start - 30;
                if prev_start >= -65 {
                    let older_start = prev_start - 30;
                    if older_start >= -65 {
                        add_pass(cl.id, cl.primary, older_start, 30, quota, amount, pay, quota.unwrap_or(10), None, None, None)?;
                    }
                    add_pass(cl.id, cl.primary, prev_start, 30, quota, amount, pay, quota.unwrap_or(10 + (idx % 5)), None, None, None)?;
                }
                let ratio = (cur_start.abs() as f64 / 30.0).clamp(0.15, 0.85);
                let cur_v = match quota {
                    None => (12.0 * ratio).round().max(1.0) as i64,
                    Some(q) => ((q as f64 * ratio).round() as i64).clamp(1, q - 1),
                };
                add_pass(cl.id, cl.primary, cur_start, 30, quota, amount, pay, cur_v, None, None, None)?;
            }
            Profile::LoyalSoon => {
                let cur_start = -29 + (idx % 5);
                let prev_start = cur_start - 30;
                if prev_start >= -65 {
                    add_pass(cl.id, cl.primary, prev_start, 30, quota, amount, pay, quota.unwrap_or(12), None, None, None)?;
                }
                add_pass(cl.id, cl.primary, cur_start, 30, quota, amount, pay, quota.map_or(11, |q| q - 1), None, None, None)?;
            }
            Profile::New => {
                let cur_start = -3 - (idx % 12);
                let cur_v = quota.map_or(3 + (idx % 3), |q| 2.min(q - 2).max(1));
                add_pass(cl.id, cl.primary, cur_start, 30, quota, amount, pay, cur_v, None, None, None)?;
            }
            Profile::Frozen => {
                let cur_start = -18 - (idx % 6);
                let prev_start = cur_start - 30;
                if prev_start >= -65 {
                    add_pass(cl.id, cl.primary, prev_start, 30, quota, amount, pay, quota.unwrap_or(9), None, None, None)?;
                }
                add_pass(cl.id, cl.primary, cur_start, 40, quota, amount, pay, if quota.is_none() { 5 } else { 3 }, None, Some(day(-3)), Some(day(6)))?;
            }
            Profile::Planned => {
                let prev_start = -36 - (idx % 5);
                add_pass(cl.id, cl.primary, prev_start, 30, quota, amount, pay, quota.unwrap_or(10), None, None, None)?;
                add_pass(cl.id, cl.primary, 2 + (idx % 3), 30, quota, amount, pay, 0, None, None, None)?;
            }
            Profile::Lapsed => {
                let old_start = -54 + (idx % 10);
                add_pass(cl.id, cl.primary, old_start, 30, quota, amount, pay, quota.map_or(6, |q| (q - 1).max(4)), None, None, None)?;
            }
            Profile::OverdueOne => {
                let leftover = match cl.id {
                    10015 => 1,
                    10035 => 2,
                    10036 => 3,
                    10052 => 2,
                    10063 => 3,
                    _ => 1 + (idx % 3),
                };
                let cur_start = -38 + (idx % 4);
                if cl.primary.is_some() {
                    let prev_start = (cur_start - 30).max(-65);
                    let prev_days = cur_start - prev_start;
                    if prev_days >= 14 {
                        add_pass(cl.id, cl.primary, prev_start, prev_days, quota, amount, pay, quota.unwrap_or(8), None, None, None)?;
                    }
                }
                let used = quota.map_or(4, |q| (q - leftover).max(1));
                add_pass(cl.id, cl.primary, cur_start, 30, quota, amount, pay, used, None, None, None)?;
            }
        }
        if let Some(sec_club) = cl.secondary {
            let (sq, sa) = spec_for(sec_club);
            let s_start = -14 - (idx % 8);
            let s_v = sq.map_or(4, |q| 4.min(q - 2));
            add_pass(cl.id, sec_club, s_start, 30, sq, sa, pay, s_v, None, None, None)?;
        }
    }

    for (offset, body, done) in [
        (0, "Позвонить маме Артёма Михайлова по поводу продления на январь", 0),
        (0, "Заказать акриловые краски и плотную бумагу А3 для студии живописи", 0),
        (0, "Проверить инвентарь и резинки в зале № 1 перед вечерним боксом", 1),
        (0, "Уточнить у Павла Соколова дату оплаты абонемента в зал", 0),
        (1, "Распечатать расписание на новогодние каникулы и повесить у входа", 0),
        (1, "Сверить список гостей на детский день рождения 2 числа", 0),
        (2, "Сокращённый день до 17:00 — закрыть кассу и отключить оборудование", 0),
        (4, "Позвонить Алёне Никитиной — напомнить о старте йоги со 2-го числа", 0),
        (5, "Подготовить зал к открытому уроку по танцам", 0),
        (7, "Заказать 6 бутылей питьевой воды в АкваПлюс", 0),
        (9, "Подготовить призы для мини-турнира по шахматам", 0),
        (12, "Связаться с Михаилом Петровым — возвращается из командировки", 0),
        (14, "Встреча с преподавателями: обсудить график на февраль", 0),
        (16, "Продлить договор на вывоз мусора и поставку расходников", 0),
        (18, "Проверить сроки годности средств в аптечке", 0),
        (-1, "Отправить родителям фотоотчёт с новогоднего мастер-класса", 1),
        (-1, "Сдать инкассацию и сверить выписку по эквайрингу", 1),
        (-2, "Перезвонить Ирине Беловой — согласовать торт и аниматора", 1),
        (-2, "Докупить стаканчики и салфетки к кулеру", 1),
        (-3, "Уточнить расписание преподавателей на первую неделю января", 1),
        (-3, "Оксана Чернова предупредила о паузе на месяц — пометили в карточке", 1),
        (-4, "Забрать распечатанные сертификаты из типографии «Принт»", 1),
        (-4, "Помыть зеркала и протереть маты в зале единоборств", 1),
        (-5, "Разобраться с расхождением 200 ₽ — проверить ленту и камеры", 1),
        (-5, "Напомнить Семёну Калинину про оставшиеся 3 занятия", 1),
        (-6, "Снять короткий ролик с занятия по танцам для Telegram-канала", 1),
        (-6, "Проверить оплату аренды зала за 22 декабря", 1),
        (-7, "Собрать отзывы от родителей после открытого урока у Марии", 1),
        (-8, "Обновить прайс-лист на стенде в холле", 1),
        (-9, "Подготовить новогодние открытки для постоянных клиентов", 1),
        (-10, "Заказали новые коврики и эспандеры в СпортПро", 1),
        (-11, "Забрать счёт-фактуру от СпортПро и внести в документы", 1),
        (-12, "Сверка договоров за ноябрь–декабрь с Марией", 1),
        (-13, "Проверить остатки гуаши, кистей и палитр после субботней группы", 1),
        (-14, "Согласовать замену на вечернюю смену в субботу", 1),
        (-15, "Сеанс одновременной игры по шахматам прошёл отлично — 10 детей", 1),
        (-16, "Настроить термостат в раздевалке № 2, было прохладно", 1),
        (-17, "Позвонить в АртЛиния — уточнить доставку холстов", 1),
        (-18, "Отправить рассылку про подарочные сертификаты к Новому году", 1),
        (-19, "Встретить курьера с питьевой водой к 13:00", 1),
        (-20, "Обновить расписание групп на декабрь на сайте и у входа", 1),
        (-21, "Уточнить у родителей Льва Орлова аллергии перед праздником", 1),
        (-22, "Отчёт по сбою терминала передан в банк, деньги поступили", 1),
        (-23, "Починить ручку на двери в малый зал", 1),
        (-24, "Собрать заявки на зимнюю выставку по робототехнике", 1),
        (-25, "Провести генеральную уборку после выходных", 1),
        (-26, "Позвонить новым клиентам после пробных занятий", 1),
        (-27, "Принять поставку расходников от ЧистыйДом", 1),
        (-28, "Настроить шаблон договора — добавили пункт о заморозке", 1),
        (-29, "Сверить табель администраторов за ноябрь", 1),
        (-30, "Закрытие ноября: выручка выше октября на 14%, поблагодарить команду", 1),
        (-32, "Подготовить план постов на декабрь для соцсетей", 1),
        (-34, "Привезти шарики и скатерти к дню рождения Сергея", 1),
        (-35, "Записали 3 новых учеников на шахматы после школы", 1),
        (-37, "Проверить вентиляцию в зоне кардио — фильтр почищен", 1),
        (-39, "Созвониться с Игорем Смирновым насчёт новых щитков", 1),
        (-41, "Электрик заменил лампу в раздевалке № 2, всё работает", 1),
        (-43, "Выгрузить отчёт по кассе и отправить бухгалтеру", 1),
        (-45, "Запланировать открытый урок по живописи на начало декабря", 1),
        (-47, "Отозвать дубль заявки на аренду зала в субботу", 1),
        (-49, "Закупить одноразовые бахилы и влажные салфетки на ресепшен", 1),
        (-51, "Раздать анкеты обратной связи участникам вечерней йоги", 1),
        (-53, "Проверить наличие сменной обуви у малышей в ГКП", 1),
        (-55, "Сокращённый день 4 ноября — предупредили все группы заранее", 1),
        (-57, "Добавить новую рассылку с напоминанием о продлении за 3 дня", 1),
        (-59, "Провести ревизию канцелярии и бумаги для принтера", 1),
        (-61, "Установить новую вывеску «Группы» в коридоре", 1),
        (-63, "Обсудили план открытия дополнительной группы по танцам", 1),
        (-65, "Начали учёт смен и абонементов в FitAtom — всё заполнено", 1),
    ] {
        c.execute(
            "INSERT INTO notes(day,body,done) VALUES(?,?,?)",
            params![day(offset), body, done],
        )?;
    }

    for (offset, customer, phone, start, finish, memo) in [
        (0, "Ирина Белова", "+7 (916) 442-19-08", "13:00", "15:00", "День рождения Лизы (6 лет). 8 детей, стол в центре, шарики привезёт папа к 12:30. Предоплата 2 000 ₽."),
        (2, "Алексей Мороз", "+7 (926) 519-33-41", "11:00", "13:00", "Новогодний мини-праздник для класса. 10 детей, без аниматора, своя музыка и угощения."),
        (6, "Владислав Громов", "+7 (903) 688-21-54", "14:00", "16:00", "День рождения Тимура (8 лет). Нужны столы для пиццы и розетка для колонки. Аниматор на 1 час."),
        (11, "Светлана Кузина", "+7 (915) 701-44-62", "16:00", "18:00", "Творческий мастер-класс по росписи пряников. 12 участников, подготовить фартуки и влажные салфетки."),
        (17, "Наталья Демидова", "+7 (925) 812-55-73", "13:00", "15:00", "День рождения Ани (5 лет). Просили не использовать цитрусовые, 7 детей + 4 взрослых."),
        (-2, "Ольга Зайцева", "+7 (985) 211-18-90", "14:00", "16:00", "День рождения Егора (7 лет). 9 детей, квест «Супергерои», оставили залог и всё убрали вовремя."),
        (-4, "Екатерина Смирнова", "+7 (916) 334-27-11", "15:00", "17:00", "Праздничное чаепитие после концерта. 12 гостей, фотограф на час."),
        (-8, "Максим Андреев", "+7 (926) 445-39-22", "13:00", "15:00", "День рождения Никиты (9 лет). 10 ребят, настольные игры + пицца. Оплата картой полностью."),
        (-11, "Юлия Котова", "+7 (903) 556-41-33", "11:00", "13:00", "Детский утренник для двух семей. 6 детей, аниматор «Снегурочка»."),
        (-14, "Андрей Панов", "+7 (915) 667-53-44", "14:00", "16:00", "День рождения Алины (6 лет). 8 детей, аквагрим и мыльные пузыри."),
        (-19, "Ольга Медведева", "+7 (925) 778-65-55", "13:00", "15:00", "Мастер-класс по мыловарению. 8 человек, подготовить удлинитель и столы."),
        (-23, "Татьяна Волкова", "+7 (985) 889-77-66", "16:00", "18:00", "День рождения Максима (5 лет). Тихий формат, 7 малышей с родителями."),
        (-27, "Дмитрий Орлов", "+7 (916) 990-89-77", "12:00", "14:00", "Семейная фотосессия с новогодним декором. Без уборки, пришли и ушли вовремя."),
        (-34, "Сергей Костин", "+7 (926) 101-12-88", "14:00", "16:00", "Аренда зала на день рождения Артёма (10 лет). 12 гостей, эстафеты в зале."),
        (-38, "Марина Соколова", "+7 (903) 202-23-99", "13:00", "15:00", "Женский клуб по выходным — лекция о питании. 14 человек, стулья полукругом."),
        (-44, "Иван Лебедев", "+7 (915) 303-34-10", "15:00", "17:00", "День рождения Сони (7 лет). 8 детей, бумажное шоу — после праздника генеральная уборка."),
        (-50, "Надежда Тихонова", "+7 (925) 404-45-21", "12:00", "14:00", "Посиделки родительского комитета + обсуждение подарков."),
        (-56, "Павел Фомин", "+7 (985) 505-56-32", "14:00", "16:00", "День рождения Даши (8 лет). 10 детей, химическое шоу с сухим льдом."),
        (-62, "Елена Никитина", "+7 (916) 606-67-43", "13:00", "15:00", "Праздничное открытие сезона и знакомство родителей ГКП."),
    ] {
        c.execute(
            "INSERT INTO rentals(day,customer,phone,room,start,finish,memo) VALUES(?,?,?,'',?,?,?)",
            params![day(offset), customer, phone, start, finish, memo],
        )?;
    }

    for (offset, number, company, amount, memo) in [
        (-2, "А-024", "АртЛиния", 2850, "Кисти синтетика № 4–10, бумага акварельная А3 (5 пачек), палитры"),
        (-5, "В-118", "АкваПлюс", 1950, "Питьевая вода 19 л (6 бутылей) + одноразовые стаканчики"),
        (-8, "П-041", "ПринтМастер", 4200, "Подарочные сертификаты (50 шт.), конверты и новогодние листовки"),
        (-11, "С-089", "СпортПро", 8400, "Коврики для йоги (4 шт.), фитнес-резинки, скакалки и бинты"),
        (-14, "Х-057", "ЧистыйДом", 3100, "Антисептик для ковриков, жидкое мыло, бумажные полотенца, бахилы"),
        (-17, "К-012", "КанцОпт", 1650, "Бумага А4 для принтера (4 пачки), файлы, скоросшиватели, маркеры"),
        (-19, "А-019", "АртЛиния", 3450, "Акрил художественный, гуашь 12 цветов, холсты на картоне 30×40"),
        (-22, "В-112", "АкваПлюс", 1800, "Питьевая вода 19 л (5 бутылей), помпа ручная"),
        (-25, "Т-033", "ТехноМир", 5600, "Батарейки AA/AAA, датчики расстояния и кабели для робототехники"),
        (-27, "Х-049", "ЧистыйДом", 2200, "Расходники для уборки, губки, салфетки микрофибра, пакеты для мусора"),
        (-31, "Э-018", "ЭнергоСвет", 1290, "Светодиодные лампы E27 тёплого света для раздевалок (6 шт.)"),
        (-34, "А-014", "АртЛиния", 3150, "Пастель сухая, карандаши цветные 24 цв., точилки, стаканы-непроливайки"),
        (-37, "С-076", "СпортПро", 6900, "Перчатки боксёрские учебные (2 пары) и лапы тренерские"),
        (-40, "В-104", "АкваПлюс", 1800, "Питьевая вода 19 л (5 бутылей) в основной зал и холл"),
        (-43, "П-029", "ПринтМастер", 2400, "Печать бланков договоров (200 шт.) и журналов посещений"),
        (-46, "Д-015", "ДетскийМир", 3980, "Настольные игры, пластилин, цветной картон и клей-карандаши для ГКП"),
        (-49, "К-008", "КанцОпт", 1420, "Чековая лента 57 мм (20 рулонов), стикеры, ручки для ресепшена"),
        (-52, "Х-038", "ЧистыйДом", 2650, "Средства для мытья зеркал и полов, дезинфицирующие салфетки"),
        (-56, "В-095", "АкваПлюс", 1800, "Питьевая вода 19 л (5 бутылей)"),
        (-59, "С-064", "СпортПро", 5200, "Кубики для йоги (8 шт.) и ремни для растяжки"),
        (-63, "А-009", "АртЛиния", 4100, "Стартовый набор красок, мольберты настольные (2 шт.)"),
    ] {
        c.execute(
            "INSERT INTO invoices(day,number,company,amount,memo) VALUES(?,?,?,?,?)",
            params![day(offset), number, company, amount, memo],
        )?;
    }
    Ok(())
}
