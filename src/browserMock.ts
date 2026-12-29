import { type BackupItem, type BackupState, type ClubRule, type Command, type Database, type Lesson, iso, parse, status, weekBounds, weekdayNumber } from './model'

const RULE_HORIZON_DAYS = 84

function shiftDay(base: string, offset: number) {
  const d = parse(base)
  d.setDate(d.getDate() + offset)
  return iso(d)
}

function nowStamp() {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${iso(d)}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

function nextId(items: { id: number }[], start = 1) {
  return items.reduce((max, item) => Math.max(max, item.id), start - 1) + 1
}

function sortDesc<T extends { id: number }>(items: T[]) {
  return [...items].sort((a, b) => b.id - a.id)
}

function emptyDb(): Database {
  return {
    revision: 0,
    clients: [],
    clubs: [],
    club_rules: [],
    lessons: [],
    notes: [],
    rentals: [],
    admins: [],
    shifts: [],
    work_shifts: [],
    holidays: [],
    passes: [],
    visits: [],
    invoices: [],
  }
}

function seedDemo(today: string): Database {
  const day = (n: number) => shiftDay(today, n)
  const db = emptyDb()

  db.admins.push(
    { id: 1, name: 'Анна Соколова', phone: '+7 (900) 111-22-33', color: 0, active: 1 },
    { id: 2, name: 'Мария Орлова', phone: '+7 (900) 222-33-44', color: 1, active: 1 },
    { id: 3, name: 'Дарья Волкова', phone: '+7 (900) 333-44-55', color: 2, active: 1 },
  )

  db.shifts.push(
    { id: 1, opened: `${day(-7)}T08:00`, closed: `${day(-7)}T22:00`, opened_by: 1, closed_by: 2, close_status: 'ok', close_note: 'Касса сведена копейка в копейку, зал проверен, ключи переданы Марии.' },
    { id: 2, opened: `${today}T08:00`, closed: null, opened_by: 1, closed_by: null, close_status: '', close_note: '' },
  )

  const wsNotes = [
    'Замена на вечер — попросила Мария',
    'Помощь на открытом уроке по живописи',
    'Приёмка поставки воды и хозтоваров',
    'Инвентаризация ковриков и перчаток',
    'Обзвон родителей по продлению на следующий месяц',
    'Генеральная уборка после детского праздника',
    'Подготовка фотозоны к новогоднему утреннику',
    'Проверка терминала и остатка чековой ленты',
    'Обучение работе с новым графиком смен',
    'Задержка на 30 мин — поздняя аренда зала',
  ]
  let wsId = 1
  for (let offset = -65; offset <= 20; offset++) {
    const dStr = day(offset)
    const cycle = (offset + 120) % 6
    const maybeNote = (seed: number) => (Math.abs(offset * 7 + seed) % 9 === 0 ? wsNotes[Math.abs(offset + seed) % wsNotes.length] : '')
    if (cycle === 0) {
      db.work_shifts.push({ id: wsId++, day: dStr, admin: 1, start: '08:00', finish: '22:00', kind: 'full', note: maybeNote(1) })
    } else if (cycle === 1) {
      db.work_shifts.push(
        { id: wsId++, day: dStr, admin: 1, start: '08:00', finish: '15:00', kind: 'morning', note: maybeNote(2) },
        { id: wsId++, day: dStr, admin: 2, start: '15:00', finish: '22:00', kind: 'evening', note: maybeNote(3) },
      )
    } else if (cycle === 2) {
      db.work_shifts.push({ id: wsId++, day: dStr, admin: 2, start: '08:00', finish: '22:00', kind: 'full', note: maybeNote(4) })
    } else if (cycle === 3) {
      db.work_shifts.push(
        { id: wsId++, day: dStr, admin: 3, start: '08:00', finish: '15:00', kind: 'morning', note: maybeNote(5) },
        { id: wsId++, day: dStr, admin: 1, start: '15:00', finish: '22:00', kind: 'evening', note: maybeNote(6) },
      )
    } else if (cycle === 4) {
      db.work_shifts.push({ id: wsId++, day: dStr, admin: 3, start: '08:00', finish: '22:00', kind: 'full', note: maybeNote(7) })
    } else {
      db.work_shifts.push(
        { id: wsId++, day: dStr, admin: 2, start: '08:00', finish: '15:00', kind: 'morning', note: maybeNote(8) },
        { id: wsId++, day: dStr, admin: 3, start: '15:00', finish: '22:00', kind: 'evening', note: maybeNote(9) || 'Замена на вечер' },
      )
    }
  }
  db.work_shifts.push(
    { id: wsId++, day: day(3), admin: 1, start: '10:00', finish: '14:00', kind: 'custom', note: 'Помощь на утреннем мероприятии' },
    { id: wsId++, day: day(-12), admin: 2, start: '11:00', finish: '15:00', kind: 'custom', note: 'Сверка накладных и архив договоров' },
  )
  db.holidays.push(
    { day: day(-55), title: 'День народного единства · сокращённый', closed: 0 },
    { day: day(2), title: 'Новый год · сокращённый до 17:00', closed: 0 },
    { day: day(3), title: 'Новый год · выходной', closed: 1 },
    { day: day(4), title: 'Новогодние каникулы · сокращённый', closed: 0 },
  )

  const clubs: [number, string, string, string, number][] = [
    [1, 'Робототехника', 'Илья Волков', 'robot', 8],
    [2, 'Живопись', 'Мария Орлова', 'art', 10],
    [3, 'Танцы', 'Елена Лебедева', 'dance', 12],
    [4, 'Йога', 'Анна Белова', 'yoga', 12],
    [5, 'Шахматы', 'Дмитрий Новиков', 'study', 8],
    [6, 'Бокс', 'Алексей Морозов', 'fitness', 12],
    [7, 'Тайский бокс', 'Игорь Смирнов', 'fitness', 10],
    [8, 'ГКП', 'Ольга Соколова', 'study', 12],
    [9, 'Группа с Марией', 'Мария Орлова', 'art', 8],
    [10, 'Группа с Анной', 'Анна Белова', 'yoga', 12],
  ]
  for (const [id, name, teacher, icon, capacity] of clubs) {
    db.clubs.push({ id, name, teacher, icon, capacity, active: 1 })
  }

  const ruleDefs: [number, number[], string, string][] = [
    [10, [1, 2, 3, 4, 5, 6, 7], '10:00', '11:00'],
    [2, [1, 2, 3, 4, 5, 7], '16:00', '17:00'],
    [2, [6], '10:00', '11:00'],
    [8, [1, 2, 3, 4, 5], '09:00', '12:00'],
    [5, [1, 3, 5], '15:00', '16:00'],
    [5, [6], '11:30', '12:30'],
    [1, [2, 4], '11:00', '12:00'],
    [1, [6], '13:00', '14:00'],
    [3, [1, 3, 5], '17:30', '18:30'],
    [3, [6], '12:00', '13:00'],
    [6, [1, 3, 5], '18:00', '19:00'],
    [7, [2, 4], '18:00', '19:00'],
    [7, [6], '14:00', '15:00'],
    [9, [2, 4], '17:30', '18:30'],
    [9, [6], '11:30', '12:30'],
    [9, [7], '14:00', '15:00'],
    [4, [1, 3, 5], '19:30', '20:30'],
    [4, [7], '11:30', '12:30'],
  ]
  let ruleId = 1
  for (const [clubId, wds, start, finish] of ruleDefs) {
    const club = db.clubs.find(c => c.id === clubId)!
    for (const wd of wds) {
      db.club_rules.push({
        id: ruleId++,
        club: clubId,
        weekday: wd,
        start,
        finish,
        teacher: club.teacher,
        capacity: club.capacity,
      })
    }
  }

  let lessonId = 1
  for (let offset = -64; offset <= -1; offset++) {
    const wd = weekdayNumber(day(offset))
    if (wd === 1 || wd === 3 || wd === 5) {
      db.lessons.push({
        id: lessonId++, cancelled: 0, club: null, rule: null,
        day: day(offset), start: '08:30', finish: '09:30',
        name: 'Утренний фитнес', teacher: 'Анна Белова', icon: 'fitness', capacity: 12,
      })
    }
  }
  materializeMockRules(db, day(-65), day(RULE_HORIZON_DAYS))

  // Deterministic PRNG for natural variation without piling passes onto one person
  let rng = 20261229
  const rand = () => {
    rng = (rng * 1664525 + 1013904223) >>> 0
    return rng / 0xffffffff
  }

  // Index past lessons by club+day for linking visits realistically
  const lessonsByClubDay = new Map<string, Lesson[]>()
  for (const l of db.lessons) {
    if (l.cancelled || l.day >= today) continue
    const k = `${l.club ?? 'gym'}|${l.day}`
    const arr = lessonsByClubDay.get(k)
    if (arr) arr.push(l)
    else lessonsByClubDay.set(k, [l])
  }

  const priceBook: Record<string, { quota: number | null; amount: number; days: number }> = {
    gym: { quota: null, amount: 4800, days: 30 },
    '1': { quota: 8, amount: 3600, days: 30 },
    '2': { quota: 8, amount: 3200, days: 30 },
    '3': { quota: 8, amount: 3400, days: 30 },
    '4': { quota: 8, amount: 3200, days: 30 },
    '5': { quota: 8, amount: 2900, days: 30 },
    '6': { quota: 12, amount: 4800, days: 30 },
    '7': { quota: 8, amount: 4200, days: 30 },
    '8': { quota: 12, amount: 6800, days: 30 },
    '9': { quota: 8, amount: 3400, days: 30 },
    '10': { quota: 8, amount: 3200, days: 30 },
  }
  const specFor = (club: number | null) => priceBook[club === null ? 'gym' : String(club)]

  type ClientPlan = {
    id: number
    name: string
    phone: string
    guardian: string
    birth: string
    card: string
    memo: string
    primary: number | null
    secondary?: number | null
    profile: 'loyal' | 'loyal_soon' | 'new' | 'frozen' | 'planned' | 'lapsed' | 'overdue_one' | 'today_sale'
  }

  const roster: ClientPlan[] = [
    // Original 16 clients kept with clean, believable histories (no piling!)
    { id: 10001, name: 'Алиса Смирнова', phone: '+7 (916) 240-11-01', guardian: 'Ирина Смирнова', birth: '2016-04-12', card: 'FA-10001', memo: 'Очень любит акварель. Забирает мама или бабушка (Нина Петровна, звонить заранее за 10 минут).', primary: 2, secondary: 3, profile: 'today_sale' },
    { id: 10002, name: 'Иван Иванов', phone: '+7 (926) 318-45-02', guardian: '', birth: '1991-08-23', card: 'FA-10002', memo: 'Предпочитает утренние тренировки к 8:30. Всегда берёт шкафчик № 14. Интересовался годовым тарифом.', primary: null, profile: 'today_sale' },
    { id: 10003, name: 'Артём Михайлов', phone: '+7 (903) 511-29-03', guardian: 'Наталья Михайлова', birth: '2015-11-05', card: 'FA-10003', memo: 'Собранный, быстро усваивает программирование датчиков. Мама просила напомнить о продлении за 5 дней.', primary: 1, profile: 'today_sale' },
    { id: 10004, name: 'София Крылова', phone: '+7 (985) 602-17-04', guardian: 'Елена Крылова', birth: '2014-02-19', card: 'FA-10004', memo: 'Участвовала в осеннем концерте, сильная база. Оплата всегда картой после занятия.', primary: 3, profile: 'loyal' },
    { id: 10005, name: 'Виктория Фролова', phone: '+7 (915) 734-88-05', guardian: '', birth: '1993-07-07', card: 'FA-10005', memo: 'Ходит на вечернюю йогу Пн/Ср/Пт. Просила ставить в известность при замене преподавателя.', primary: 4, profile: 'loyal' },
    { id: 10006, name: 'Ольга Морозова', phone: '+7 (925) 419-63-06', guardian: '', birth: '1988-09-14', card: 'FA-10006', memo: 'Занимается силовыми 3 раза в неделю. В ноябре была простуда — неделю пропустила, вернулась в ритм.', primary: null, profile: 'loyal' },
    { id: 10007, name: 'Егор Кузнецов', phone: '+7 (916) 882-14-07', guardian: 'Татьяна Кузнецова', birth: '2013-06-30', card: 'FA-10007', memo: 'Пришёл по рекомендации от Артёма Михайлова. Работают в паре над проектом для зимней выставки.', primary: 1, secondary: 5, profile: 'loyal' },
    { id: 10008, name: 'Анна Миронова', phone: '+7 (909) 271-52-08', guardian: '', birth: '1995-12-03', card: 'FA-10008', memo: 'Совмещает зал с вечерней йогой. Подарили сертификат подруге на день рождения.', primary: null, secondary: 4, profile: 'loyal' },
    { id: 10009, name: 'Павел Соколов', phone: '+7 (926) 904-37-09', guardian: '', birth: '1986-03-21', card: 'FA-10009', memo: 'Абонемент заканчивается через 2 дня — обещал продлить в пятницу после зарплаты.', primary: null, profile: 'loyal_soon' },
    { id: 10010, name: 'Арина Белова', phone: '+7 (916) 356-71-10', guardian: 'Светлана Белова', birth: '2017-01-16', card: 'FA-10010', memo: 'Сегодня последний день абонемента по живописи. Семья довольна, рисунки забирают домой каждую неделю.', primary: 2, profile: 'loyal_soon' },
    { id: 10011, name: 'Михаил Петров', phone: '+7 (903) 748-19-11', guardian: '', birth: '1989-10-11', card: 'FA-10011', memo: 'Не продлил зал в конце декабря — сказал, что уехал в командировку до середины января. Перезвонить 15-го.', primary: null, profile: 'lapsed' },
    { id: 10012, name: 'Никита Зайцев', phone: '+7 (915) 623-44-12', guardian: 'Олег Зайцев', birth: '2014-08-08', card: 'FA-10012', memo: 'Осталось 2 занятия по робототехнике, папа планирует докупить 8 на январь сразу после каникул.', primary: 1, profile: 'loyal' },
    { id: 10013, name: 'Евгения Петрова', phone: '+7 (925) 187-95-13', guardian: '', birth: '1992-05-25', card: 'FA-10013', memo: 'Временно приостановила посещения — сменила работу, неудобно добираться по будням. Спросить про выходные.', primary: null, profile: 'lapsed' },
    { id: 10014, name: 'Максим Сергеев', phone: '+7 (985) 490-28-14', guardian: '', birth: '1990-11-29', card: 'FA-10014', memo: 'Регулярно ходит по вечерам после 19:00. Просил продлить карту на 30 дней при следующем визите.', primary: null, profile: 'loyal_soon' },
    { id: 10015, name: 'Тимофей Васильев', phone: '+7 (916) 715-03-15', guardian: 'Юлия Васильева', birth: '2016-07-02', card: 'FA-10015', memo: 'Пропуски в ноябре из-за ОРВИ, осталось 1 занятие в текущем абонементе. Нужна справка от педиатра для переноса.', primary: 1, profile: 'overdue_one' },
    { id: 10016, name: 'Александр Романов', phone: '+7 (926) 832-66-16', guardian: '', birth: '1984-01-31', card: 'FA-10016', memo: 'Приходит к открытию в 8:00. Оставил хороший отзыв на Яндекс Картах 12 декабря.', primary: null, profile: 'loyal_soon' },

    // 53 brand-new realistic clients (10020..10072) across all 10 clubs + gym
    { id: 10020, name: 'Ксения Новикова', phone: '+7 (916) 501-12-20', guardian: 'Анна Новикова', birth: '2015-03-09', card: 'FA-10020', memo: 'Любит гуашь и пастель. В декабре нарисовала открытки для всей семьи, просит записать на зимний мастер-класс.', primary: 2, profile: 'loyal' },
    { id: 10021, name: 'Дарья Семёнова', phone: '+7 (926) 614-27-21', guardian: '', birth: '1994-06-18', card: 'FA-10021', memo: 'Перешла с индивидуальных занятий в вечернюю группу йоги. Замечает улучшение сна и осанки.', primary: 4, profile: 'loyal' },
    { id: 10022, name: 'Кирилл Волков', phone: '+7 (903) 729-33-22', guardian: 'Дмитрий Волков', birth: '2012-09-27', card: 'FA-10022', memo: 'Занимается шахматами 3 раза в неделю. Готовится к районному турниру в феврале.', primary: 5, profile: 'loyal' },
    { id: 10023, name: 'Матвей Егоров', phone: '+7 (915) 843-41-23', guardian: 'Марина Егорова', birth: '2017-12-04', card: 'FA-10023', memo: 'Быстро адаптировался в ГКП. Аллергия на цитрусовые — учитывать при перекусах и праздниках.', primary: 8, profile: 'loyal' },
    { id: 10024, name: 'Денис Козлов', phone: '+7 (925) 957-58-24', guardian: '', birth: '1996-02-11', card: 'FA-10024', memo: 'Приходит на бокс по понедельникам, средам и пятницам. Бинты и капа свои, иногда арендует перчатки.', primary: 6, profile: 'loyal' },
    { id: 10025, name: 'Полина Орлова', phone: '+7 (985) 108-64-25', guardian: 'Ирина Орлова', birth: '2015-05-20', card: 'FA-10025', memo: 'Сестра Льва Орлова (ГКП). Оплачивают оба абонемента вместе наличными в начале месяца.', primary: 3, profile: 'loyal' },
    { id: 10026, name: 'Лев Орлов', phone: '+7 (985) 108-64-25', guardian: 'Ирина Орлова', birth: '2019-10-08', card: 'FA-10026', memo: 'Брат Полины Орловой. Спокойный, любит лепку и настольные игры. Днём спит дома после 12:30.', primary: 8, profile: 'loyal' },
    { id: 10027, name: 'Руслан Ахметов', phone: '+7 (916) 219-75-27', guardian: '', birth: '1989-04-02', card: 'FA-10027', memo: 'Опытный боец, ходит на тайский бокс. Иногда помогает новичкам отрабатывать связки.', primary: 7, profile: 'loyal' },
    { id: 10028, name: 'Екатерина Лебедева', phone: '+7 (926) 334-89-28', guardian: '', birth: '1991-07-15', card: 'FA-10028', memo: 'Заморозила абонемент на новогоднюю поездку в Сочи, вернётся к тренировкам после праздников.', primary: 4, profile: 'frozen' },
    { id: 10029, name: 'Варвара Титова', phone: '+7 (903) 446-91-29', guardian: 'Ольга Титова', birth: '2016-11-23', card: 'FA-10029', memo: 'Занимается у Марии. Хочет попробовать ещё и танцы по субботам после каникул.', primary: 9, profile: 'loyal' },
    { id: 10030, name: 'Глеб Мельников', phone: '+7 (915) 558-14-30', guardian: 'Сергей Мельников', birth: '2014-01-29', card: 'FA-10030', memo: 'Очень внимательный, любит тактические задачи. Участвовал в сеансе одновременной игры 15 декабря.', primary: 5, profile: 'loyal' },
    { id: 10031, name: 'Юлия Антонова', phone: '+7 (925) 671-22-31', guardian: '', birth: '1987-08-06', card: 'FA-10031', memo: 'Регулярно посещает утреннюю «Группу с Анной». Просила присылать анонсы дыхательных практик в WhatsApp.', primary: 10, profile: 'loyal' },
    { id: 10032, name: 'Артём Савельев', phone: '+7 (985) 782-36-32', guardian: '', birth: '1997-03-17', card: 'FA-10032', memo: 'Новый клиент — пришёл после пробной тренировки по боксу. Доволен тренером и атмосферой.', primary: 6, profile: 'new' },
    { id: 10033, name: 'Милана Громова', phone: '+7 (916) 894-48-33', guardian: 'Наталья Громова', birth: '2018-06-12', card: 'FA-10033', memo: 'Ходит в ГКП 3 раза в неделю. Напоминать маме, если забывают сменную обувь.', primary: 8, profile: 'loyal' },
    { id: 10034, name: 'Николай Фёдоров', phone: '+7 (926) 112-55-34', guardian: '', birth: '1982-12-28', card: 'FA-10034', memo: 'Старый клиент, ходит в зал вечером. Предпочитает оплату картой, договор распечатали 2 ноября.', primary: null, profile: 'loyal' },
    { id: 10035, name: 'Вероника Денисова', phone: '+7 (903) 225-67-35', guardian: 'Елена Денисова', birth: '2015-09-03', card: 'FA-10035', memo: 'Пробовала танцы и рисование, осталась на танцах. Осталось 2 неиспользованных занятия с прошлого месяца.', primary: 3, profile: 'overdue_one' },
    { id: 10036, name: 'Семён Калинин', phone: '+7 (915) 337-79-36', guardian: 'Андрей Калинин', birth: '2014-04-21', card: 'FA-10036', memo: 'В декабре часто болел, попросили отложить 3 занятия на январь — согласовано с Ильёй Волковым.', primary: 1, profile: 'overdue_one' },
    { id: 10037, name: 'Надежда Макарова', phone: '+7 (925) 449-81-37', guardian: '', birth: '1990-02-14', card: 'FA-10037', memo: 'Занимается у Анны по утрам. Продлевает абонемент без напоминаний за несколько дней до конца.', primary: 10, secondary: 2, profile: 'loyal' },
    { id: 10038, name: 'Игорь Тарасов', phone: '+7 (985) 561-92-38', guardian: '', birth: '1993-11-10', card: 'FA-10038', memo: 'Ходит на тайский бокс по вторникам и четвергам. Попросил заказать новые щитки размера L.', primary: 7, profile: 'loyal' },
    { id: 10039, name: 'Софья Захарова', phone: '+7 (916) 673-04-39', guardian: 'Виктория Захарова', birth: '2017-07-26', card: 'FA-10039', memo: 'Записана в группу с Марией. Рисует с удовольствием, немного стесняется отвечать при новых детях.', primary: 9, profile: 'loyal' },
    { id: 10040, name: 'Роман Ковалёв', phone: '+7 (926) 785-16-40', guardian: '', birth: '1985-05-05', card: 'FA-10040', memo: 'Абонемент заморожен — травма плеча, врач рекомендовал паузу на 10 дней. Созвониться перед возвращением.', primary: 6, profile: 'frozen' },
    { id: 10041, name: 'Алёна Никитина', phone: '+7 (903) 897-28-41', guardian: '', birth: '1998-01-19', card: 'FA-10041', memo: 'Купила абонемент заранее — старт со 2-го числа, сразу после праздников. Скидка 5% не применялась.', primary: 4, profile: 'planned' },
    { id: 10042, name: 'Фёдор Попов', phone: '+7 (915) 909-39-42', guardian: 'Дарья Попова', birth: '2016-08-30', card: 'FA-10042', memo: 'Шахматы даются легко, выиграл школьный мини-турнир. Мама интересуется летним лагерем.', primary: 5, profile: 'loyal' },
    { id: 10043, name: 'Ева Соловьёва', phone: '+7 (925) 121-43-43', guardian: 'Оксана Соловьёва', birth: '2019-03-11', card: 'FA-10043', memo: 'Младшая группа ГКП. Первую неделю плакала на прощании, сейчас заходит сама с улыбкой.', primary: 8, profile: 'new' },
    { id: 10044, name: 'Виталий Комаров', phone: '+7 (985) 233-57-44', guardian: '', birth: '1980-10-22', card: 'FA-10044', memo: 'Занимается в тренажёрном зале днём. Просил следить за температурой в кардиозоне.', primary: null, profile: 'loyal' },
    { id: 10045, name: 'Таисия Григорьева', phone: '+7 (916) 345-69-45', guardian: 'Мария Григорьева', birth: '2015-12-17', card: 'FA-10045', memo: 'Яркий прогресс в живописи за два месяца. Просила оставить её зимний пейзаж для выставки в холле.', primary: 2, profile: 'loyal' },
    { id: 10046, name: 'Ярослав Богданов', phone: '+7 (926) 457-71-46', guardian: 'Антон Богданов', birth: '2013-02-07', card: 'FA-10046', memo: 'Обожает сборку Lego Mindstorms. Часто остаётся на 10 минут после урока задать вопросы тренеру.', primary: 1, profile: 'loyal' },
    { id: 10047, name: 'Светлана Васильева', phone: '+7 (903) 569-83-47', guardian: '', birth: '1979-06-24', card: 'FA-10047', memo: 'Посещает утреннюю «Группу с Анной». Просила распечатать новый договор на следующий год.', primary: 10, profile: 'loyal' },
    { id: 10048, name: 'Арсений Лазарев', phone: '+7 (915) 681-95-48', guardian: 'Юлия Лазарева', birth: '2014-11-13', card: 'FA-10048', memo: 'Начал ходить на шахматы в конце ноября. Быстро подружился с Кириллом Волковым.', primary: 5, profile: 'new' },
    { id: 10049, name: 'Карина Исаева', phone: '+7 (925) 793-07-49', guardian: '', birth: '1995-04-28', card: 'FA-10049', memo: 'Танцы + зал. Участвует в съёмке ролика для соцсетей студии 20 декабря.', primary: 3, secondary: null, profile: 'loyal' },
    { id: 10050, name: 'Тимур Сафин', phone: '+7 (985) 805-19-50', guardian: '', birth: '1992-09-09', card: 'FA-10050', memo: 'Ушёл в паузу после ноября — переезд в другой район. Оставил тёплый отзыв о тренере Игоре.', primary: 7, profile: 'lapsed' },
    { id: 10051, name: 'Маргарита Киселёва', phone: '+7 (916) 917-21-51', guardian: '', birth: '1991-01-03', card: 'FA-10051', memo: 'Йога дважды в неделю. Иногда опаздывает на 5 минут из-за пробок — просит коврик ближе к двери.', primary: 4, profile: 'today_sale' },
    { id: 10052, name: 'Даниил Родионов', phone: '+7 (926) 139-34-52', guardian: 'Елена Родионова', birth: '2016-05-16', card: 'FA-10052', memo: 'Осталось 2 занятия в ноябрьском абонементе — мама предупредила, что доходят их на этой неделе.', primary: 5, profile: 'overdue_one' },
    { id: 10053, name: 'Ульяна Гусева', phone: '+7 (903) 241-46-53', guardian: 'Анастасия Гусева', birth: '2018-02-22', card: 'FA-10053', memo: 'Группа с Марией. Не забывать прикреплять бейджик с именем на утренниках.', primary: 9, profile: 'loyal' },
    { id: 10054, name: 'Олег Сидоров', phone: '+7 (915) 353-58-54', guardian: '', birth: '1988-07-19', card: 'FA-10054', memo: 'Бокс по вечерам. Надёжный клиент, всегда оплачивает заранее за месяц.', primary: 6, profile: 'loyal' },
    { id: 10055, name: 'Диана Полякова', phone: '+7 (925) 465-62-55', guardian: '', birth: '1996-11-30', card: 'FA-10055', memo: 'Оформила абонемент с отложенным стартом, пока дорабатывает старый абонемент в другом районе.', primary: 10, profile: 'planned' },
    { id: 10056, name: 'Константин Ильин', phone: '+7 (985) 577-74-56', guardian: '', birth: '1983-08-12', card: 'FA-10056', memo: 'Тайский бокс по выходным и четвергам. Просил напомнить о покупке бинтов при следующем визите.', primary: 7, profile: 'loyal' },
    { id: 10057, name: 'Аделина Мартынова', phone: '+7 (916) 689-86-57', guardian: 'Гульназ Мартынова', birth: '2017-03-04', card: 'FA-10057', memo: 'Ходит на танцы с подругой Софией. Очень артистичная, любит выступать в первом ряду.', primary: 3, profile: 'loyal' },
    { id: 10058, name: 'Владимир Ершов', phone: '+7 (926) 701-98-58', guardian: '', birth: '1978-12-01', card: 'FA-10058', memo: 'Спортзал 4 раза в неделю. Просил уточнить график работы центра на 1–3 января.', primary: null, profile: 'loyal' },
    { id: 10059, name: 'Злата Быкова', phone: '+7 (903) 813-11-59', guardian: 'Екатерина Быкова', birth: '2019-06-07', card: 'FA-10059', memo: 'ГКП. Оплата прошла наличными через маму. Заморозка была в ноябре на время отпуска.', primary: 8, profile: 'frozen' },
    { id: 10060, name: 'Илья Королёв', phone: '+7 (915) 925-23-60', guardian: 'Татьяна Королёва', birth: '2015-10-14', card: 'FA-10060', memo: 'Пробовал робототехнику, не подошло по расписанию со школой. Ждём открытия субботней вечерней группы.', primary: 1, profile: 'lapsed' },
    { id: 10061, name: 'Елизавета Моисеева', phone: '+7 (925) 147-35-61', guardian: '', birth: '1994-03-27', card: 'FA-10061', memo: 'Взяла абонемент в «Группу с Анной» на пробу, пришла с Юлией Антоновой.', primary: 10, profile: 'new' },
    { id: 10062, name: 'Сергей Власов', phone: '+7 (985) 259-47-62', guardian: '', birth: '1990-05-09', card: 'FA-10062', memo: 'Стабильно ходит на бокс. Прошлый месяц отходил все 12 занятий без единого пропуска.', primary: 6, profile: 'loyal' },
    { id: 10063, name: 'Арина Филиппова', phone: '+7 (916) 361-59-63', guardian: 'Ольга Филиппова', birth: '2016-09-18', card: 'FA-10063', memo: 'Осталось 3 занятия по живописи — из-за новогодней ёлки пропустили две среды.', primary: 2, profile: 'overdue_one' },
    { id: 10064, name: 'Борис Никифоров', phone: '+7 (926) 473-61-64', guardian: '', birth: '1987-02-26', card: 'FA-10064', memo: 'Сменился график смен, перешёл на утренние посещения зала. На прошлой неделе хвалил новые коврики.', primary: null, profile: 'new' },
    { id: 10065, name: 'Валерия Субботина', phone: '+7 (903) 585-73-65', guardian: '', birth: '1997-07-04', card: 'FA-10065', memo: 'Тайский бокс дважды в неделю. Приходит строго вовремя, оплата только безнал.', primary: 7, profile: 'today_sale' },
    { id: 10066, name: 'Степан Щербаков', phone: '+7 (915) 697-85-66', guardian: 'Надежда Щербакова', birth: '2018-11-08', card: 'FA-10066', memo: 'Группа с Марией. Любит рисовать динозавров и машины, очень аккуратно убирает кисточки.', primary: 9, profile: 'new' },
    { id: 10067, name: 'Оксана Чернова', phone: '+7 (925) 709-97-67', guardian: '', birth: '1985-10-15', card: 'FA-10067', memo: 'Ушла в декабре в отпуск на месяц — предупредила, что продлит в середине января.', primary: 4, profile: 'lapsed' },
    { id: 10068, name: 'Егор Абрамов', phone: '+7 (985) 811-09-68', guardian: 'Иван Абрамов', birth: '2014-06-03', card: 'FA-10068', memo: 'Регулярный участник группы робототехники. Сегодня папа оплатил следующий месяц.', primary: 1, profile: 'today_sale' },
    { id: 10069, name: 'Людмила Колесникова', phone: '+7 (916) 923-12-69', guardian: '', birth: '1981-04-08', card: 'FA-10069', memo: 'Ходит в «Группу с Анной» с октября. Заморозила карту на 6 дней из-за визита к родственникам.', primary: 10, profile: 'frozen' },
    { id: 10070, name: 'Григорий Овчинников', phone: '+7 (926) 135-24-70', guardian: '', birth: '1993-12-19', card: 'FA-10070', memo: 'Планирует начать бокс с 3 числа — оплатил абонемент заранее, чтобы зафиксировать цену декабря.', primary: 6, profile: 'planned' },
    { id: 10071, name: 'Нина Прохорова', phone: '+7 (903) 247-36-71', guardian: 'Ирина Прохорова', birth: '2017-08-14', card: 'FA-10071', memo: 'Занимается в ГКП по будням. Сразу освоилась, помогает воспитателю накрывать стол для творчества.', primary: 8, profile: 'today_sale' },
    { id: 10072, name: 'Павел Дорофеев', phone: '+7 (915) 359-48-72', guardian: '', birth: '1995-01-23', card: 'FA-10072', memo: 'Перешёл на зал после закрытия соседнего клуба. Доволен чистотой и графиком работы до 22:00.', primary: null, profile: 'new' },
  ]

  for (const c of roster) {
    db.clients.push({
      id: c.id, name: c.name, phone: c.phone, guardian: c.guardian,
      memo: c.memo, birth: c.birth, card: c.card, active: 1,
    })
  }

  // Countdown test clients (strictly isolated — zero historical passes piled onto them!)
  const countdownClients: [number, string, string, string, number | null, number | null, number, number][] = [
    [10017, 'Сергей Тестов', '+7 (000) 100-20-17', 'МИН-3', 2, 8, 3200, 21],
    [10018, 'Мария Тестова', '+7 (000) 100-20-18', 'МИН-2', null, null, 4800, 22],
    [10019, 'Дмитрий Тестов', '+7 (000) 100-20-19', 'МИН-1', null, null, 4800, 23],
  ]
  for (const [cid, name, phone, card] of countdownClients) {
    db.clients.push({
      id: cid, name, phone, guardian: '',
      memo: 'Тестовый абонемент с обратным отсчётом по минутам.',
      birth: `199${cid % 10}-05-15`, card, active: 1,
    })
  }

  // Closed shifts for the past 65 days (offset -7 uses id=1 already inserted)
  const shiftNotes = [
    'Касса сведена, терминал закрыт, замечаний нет.',
    'Все ключи на месте, зал проветрен, свет выключен.',
    'Проверили воду в кулере — хватит ещё на 2 дня.',
    'Отличная посещаемость вечером, родители хвалили открытый урок.',
    'Поправили замок в раздевалке № 1, закрывается плавно.',
    'Привезли свежие полотенца и бумагу для студии живописи.',
    'Сверка эквайринга прошла ровно, размен 3 000 ₽ оставлен в кассе.',
    'Передала Марии список звонков на утро по продлению абонементов.',
    'Напомнили двум клиентам о завершении срока на этой неделе.',
    'Уборка проведена полностью, коврики протёрты антисептиком.',
    'Записали 2 новых семьи на пробное занятие в субботу.',
    'День прошёл спокойно, без отмен и задержек.',
    'Пополнили аптечку и стаканчики у кулера.',
    'Закрыли смену чуть позже — задержка после детского дня рождения.',
    'Проверили остаток чековой ленты, поставили новый рулон.',
    'Тренеры сдали журналы посещений, все отметки внесены.',
    'Обновили объявление на доске в холле по расписанию на каникулы.',
    'Отправили напоминания в мессенджер по завтрашним группам.',
  ]
  const shiftByDay = new Map<string, number>([[day(-7), 1], [today, 2]])
  let histShiftId = 100
  for (let offset = -65; offset <= -1; offset++) {
    if (offset === -7) continue
    const dStr = day(offset)
    const sid = histShiftId++
    shiftByDay.set(dStr, sid)
    const opener = (Math.abs(offset) % 3) + 1
    const closer = Math.abs(offset) % 2 === 0 ? opener : ((Math.abs(offset) + 1) % 3) + 1
    let close_status: 'ok' | 'issue' = 'ok'
    let close_note = shiftNotes[Math.abs(offset * 3 + 5) % shiftNotes.length]
    if (offset === -5) {
      close_status = 'issue'
      close_note = 'Расхождение по кассе 200 ₽ — ошибочно выдана лишняя сдача, служебная записка в папке.'
    } else if (offset === -22) {
      close_status = 'issue'
      close_note = 'Терминал завис на 15 минут вечером, две оплаты сверены вручную по выписке банка.'
    } else if (offset === -41) {
      close_status = 'issue'
      close_note = 'Перегорела лампа в раздевалке № 2, заявку отправили электрику на завтра.'
    }
    db.shifts.push({
      id: sid,
      opened: `${dStr}T08:00`,
      closed: `${dStr}T22:00`,
      opened_by: opener,
      closed_by: closer,
      close_status,
      close_note,
    })
  }

  let passId = 1
  let visitId = 1

  const addPassWithVisits = (
    cid: number,
    club: number | null,
    startOff: number,
    daysLen: number,
    quota: number | null,
    amount: number,
    payment: 'cash' | 'card',
    targetVisits: number,
    soldTime?: string,
    frozen?: string | null,
    frozenUntil?: string | null,
  ) => {
    const start = day(startOff)
    const finish = day(startOff + daysLen - 1)
    const soldOff = Math.max(-65, Math.min(0, startOff))
    const soldDay = day(soldOff)
    const shiftId = soldDay === today ? 2 : (shiftByDay.get(soldDay) ?? 1)
    const hhmm = soldTime ?? `${String(9 + Math.floor(rand() * 10)).padStart(2, '0')}:${String(Math.floor(rand() * 60)).padStart(2, '0')}`
    const pid = passId++
    db.passes.push({
      id: pid, client: cid, club, shift: shiftId,
      sold: `${soldDay}T${hhmm}`, start, finish,
      frozen: frozen ?? null, frozen_until: frozenUntil ?? null,
      quota, amount, payment,
    })

    // Generate realistic visits strictly inside [start, min(finish, today - 1)] and respecting quota
    const lastOff = Math.min(startOff + daysLen - 1, -1)
    if (targetVisits <= 0 || startOff > lastOff) return pid
    const cap = quota === null ? targetVisits : Math.min(targetVisits, quota)

    const candidateDays: number[] = []
    for (let dOff = startOff; dOff <= lastOff; dOff++) {
      const ds = day(dOff)
      if (frozen && frozenUntil && ds >= frozen && ds <= frozenUntil) continue
      const k = `${club ?? 'gym'}|${ds}`
      if (lessonsByClubDay.has(k) || club === null) candidateDays.push(dOff)
    }
    const pool = candidateDays.length ? candidateDays : Array.from({ length: lastOff - startOff + 1 }, (_, i) => startOff + i)
    const count = Math.min(cap, pool.length)
    // Pick evenly spaced days with tiny jitter so visits look natural
    const used = new Set<number>()
    for (let i = 0; i < count; i++) {
      const ideal = Math.floor((i + 0.5) * pool.length / count)
      let idx = Math.max(0, Math.min(pool.length - 1, ideal + (rand() < 0.35 ? -1 : rand() > 0.7 ? 1 : 0)))
      while (used.has(idx) && idx < pool.length - 1) idx++
      while (used.has(idx) && idx > 0) idx--
      used.add(idx)
    }
    const chosen = [...used].sort((a, b) => a - b)
    for (const idx of chosen) {
      const dOff = pool[idx]
      const ds = day(dOff)
      const lessons = lessonsByClubDay.get(`${club ?? 'gym'}|${ds}`)
      const lesson = lessons && lessons.length ? lessons[0] : null
      const hh = lesson ? lesson.start : `${String(8 + Math.floor(rand() * 12)).padStart(2, '0')}:${String(Math.floor(rand() * 60)).padStart(2, '0')}`
      db.visits.push({
        id: visitId++, pass: pid, lesson: lesson ? lesson.id : null,
        day: ds, recorded: `${ds}T${hh}`,
      })
    }
    return pid
  }

  const todayHours = ['09:15', '10:42', '11:20', '12:18', '14:35', '15:40', '16:12', '17:15', '18:05', '19:20']
  let todaySaleIdx = 0

  roster.forEach((c, idx) => {
    const spec = specFor(c.primary)
    const pay: 'cash' | 'card' = rand() < 0.73 ? 'card' : 'cash'
    const anchor = (idx * 7) % 18 // spread renewal dates organically across the month

    switch (c.profile) {
      case 'today_sale': {
        // Past pass (ended yesterday/recently) + fresh renewal sold today
        const prevEnd = -1 - (idx % 3)
        const prevStart = prevEnd - 29
        if (prevStart >= -65) {
          const prevVisits = spec.quota === null ? 9 + (idx % 5) : spec.quota
          addPassWithVisits(c.id, c.primary, prevStart, 30, spec.quota, spec.amount, pay, prevVisits)
        }
        const olderStart = prevStart - 30
        if (olderStart >= -65) {
          const olderVisits = spec.quota === null ? 8 + (idx % 4) : spec.quota
          addPassWithVisits(c.id, c.primary, olderStart, 30, spec.quota, spec.amount, pay, olderVisits)
        }
        addPassWithVisits(c.id, c.primary, 0, 30, spec.quota, spec.amount, pay, 0, todayHours[todaySaleIdx++ % todayHours.length])
        break
      }
      case 'loyal': {
        // Clean chain: 1 or 2 past passes + 1 active pass covering today
        const curStart = -5 - anchor // between -22 and -5
        const prevStart = curStart - 30
        if (prevStart >= -65) {
          const olderStart = prevStart - 30
          if (olderStart >= -65) {
            addPassWithVisits(c.id, c.primary, olderStart, 30, spec.quota, spec.amount, pay, spec.quota ?? 10)
          }
          addPassWithVisits(c.id, c.primary, prevStart, 30, spec.quota, spec.amount, pay, spec.quota ?? (10 + (idx % 5)))
        }
        const elapsedRatio = Math.min(0.85, Math.max(0.15, Math.abs(curStart) / 30))
        const curVisits = spec.quota === null
          ? Math.max(1, Math.round(12 * elapsedRatio))
          : Math.max(1, Math.min(spec.quota - 1, Math.round(spec.quota * elapsedRatio)))
        addPassWithVisits(c.id, c.primary, curStart, 30, spec.quota, spec.amount, pay, curVisits)
        break
      }
      case 'loyal_soon': {
        // Previous pass cleanly finished + current pass ending within 0..4 days
        const curStart = -29 + (idx % 5) // ends in 0..4 days
        const prevStart = curStart - 30
        if (prevStart >= -65) {
          addPassWithVisits(c.id, c.primary, prevStart, 30, spec.quota, spec.amount, pay, spec.quota ?? 12)
        }
        const curVisits = spec.quota === null ? 11 : spec.quota - 1
        addPassWithVisits(c.id, c.primary, curStart, 30, spec.quota, spec.amount, pay, curVisits)
        break
      }
      case 'new': {
        const curStart = -3 - (idx % 12)
        const curVisits = spec.quota === null ? 3 + (idx % 3) : Math.max(1, Math.min(3, spec.quota - 2))
        addPassWithVisits(c.id, c.primary, curStart, 30, spec.quota, spec.amount, pay, curVisits)
        break
      }
      case 'frozen': {
        const curStart = -18 - (idx % 6)
        const prevStart = curStart - 30
        if (prevStart >= -65) {
          addPassWithVisits(c.id, c.primary, prevStart, 30, spec.quota, spec.amount, pay, spec.quota ?? 9)
        }
        const fFrom = day(-3)
        const fTo = day(6)
        addPassWithVisits(c.id, c.primary, curStart, 40, spec.quota, spec.amount, pay, spec.quota === null ? 5 : 3, undefined, fFrom, fTo)
        break
      }
      case 'planned': {
        const prevStart = -36 - (idx % 5)
        addPassWithVisits(c.id, c.primary, prevStart, 30, spec.quota, spec.amount, pay, spec.quota ?? 10)
        addPassWithVisits(c.id, c.primary, 2 + (idx % 3), 30, spec.quota, spec.amount, pay, 0)
        break
      }
      case 'lapsed': {
        const oldStart = -54 + (idx % 10)
        addPassWithVisits(c.id, c.primary, oldStart, 30, spec.quota, spec.amount, pay, spec.quota === null ? 6 : Math.max(4, spec.quota - 1))
        break
      }
      case 'overdue_one': {
        // Exactly ONE expired group pass with 1..3 leftover visits (cleanly demonstrates «После срока»)
        const leftoverById: Record<number, number> = { 10015: 1, 10035: 2, 10036: 3, 10052: 2, 10063: 3 }
        const leftover = leftoverById[c.id] ?? (1 + (idx % 3))
        const curStart = -38 + (idx % 4)
        if (c.primary !== null) {
          const prevStart = Math.max(-65, curStart - 30)
          const prevDays = curStart - prevStart
          if (prevDays >= 14) {
            addPassWithVisits(c.id, c.primary, prevStart, prevDays, spec.quota, spec.amount, pay, spec.quota ?? 8)
          }
        }
        const used = spec.quota === null ? 4 : Math.max(1, spec.quota - leftover)
        addPassWithVisits(c.id, c.primary, curStart, 30, spec.quota, spec.amount, pay, used)
        break
      }
    }

    // Optional single secondary direction for a small handful of clients (never more than 2 directions total!)
    if (c.secondary !== undefined) {
      const sSpec = specFor(c.secondary)
      const sStart = -14 - (idx % 8)
      const sVisits = sSpec.quota === null ? 4 : Math.min(4, sSpec.quota - 2)
      addPassWithVisits(c.id, c.secondary, sStart, 30, sSpec.quota, sSpec.amount, pay, sVisits)
    }
  })

  // Isolated countdown passes for demo timer clients (no extra passes!)
  for (const [cid, , , , club, quota, cost, soldMin] of countdownClients) {
    db.passes.push({
      id: passId++, client: cid, club, shift: 2,
      sold: `${today}T08:${String(soldMin).padStart(2, '0')}`,
      start: today, finish: today, frozen: null, frozen_until: null,
      quota, amount: cost, payment: 'card',
    })
  }

  // Spread a realistic set of visits for today across working hours
  const todayActivePasses = db.passes.filter(p => p.start <= today && p.finish >= today && !p.frozen && p.client < 10017 && (p.quota === null || p.quota > 0))
  const todayVisitTimes = ['09:05', '10:04', '10:12', '11:08', '12:15', '13:20', '15:05', '16:04', '16:11', '17:32', '18:06', '18:14', '19:28']
  const usedTodayClients = new Set<number>()
  todayVisitTimes.forEach((hhmm, idx) => {
    const p = todayActivePasses.find((x, j) => j >= idx && !usedTodayClients.has(x.client)) ?? todayActivePasses[idx % todayActivePasses.length]
    if (!p) return
    usedTodayClients.add(p.client)
    db.visits.push({ id: visitId++, pass: p.id, lesson: null, day: today, recorded: `${today}T${hhmm}` })
  })

  // Rich operational notes across the full 2-month history + upcoming 18 days
  const notesData: [number, string, number][] = [
    // Today & upcoming
    [0, 'Позвонить маме Артёма Михайлова по поводу продления на январь', 0],
    [0, 'Заказать акриловые краски и плотную бумагу А3 для студии живописи', 0],
    [0, 'Проверить инвентарь и резинки в зале № 1 перед вечерним боксом', 1],
    [0, 'Уточнить у Павла Соколова дату оплаты абонемента в зал', 0],
    [1, 'Распечатать расписание на новогодние каникулы и повесить у входа', 0],
    [1, 'Сверить список гостей на детский день рождения 2 числа', 0],
    [2, 'Сокращённый день до 17:00 — закрыть кассу и отключить оборудование', 0],
    [4, 'Позвонить Алёне Никитиной — напомнить о старте йоги со 2-го числа', 0],
    [5, 'Подготовить зал к открытому уроку по танцам', 0],
    [7, 'Заказать 6 бутылей питьевой воды в АкваПлюс', 0],
    [9, 'Подготовить призы для мини-турнира по шахматам', 0],
    [12, 'Связаться с Михаилом Петровым — возвращается из командировки', 0],
    [14, 'Встреча с преподавателями: обсудить график на февраль', 0],
    [16, 'Продлить договор на вывоз мусора и поставку расходников', 0],
    [18, 'Проверить сроки годности средств в аптечке', 0],
    // Recent week
    [-1, 'Отправить родителям фотоотчёт с новогоднего мастер-класса', 1],
    [-1, 'Сдать инкассацию и сверить выписку по эквайрингу', 1],
    [-2, 'Перезвонить Ирине Беловой — согласовать торт и аниматора', 1],
    [-2, 'Докупить стаканчики и салфетки к кулеру', 1],
    [-3, 'Уточнить расписание преподавателей на первую неделю января', 1],
    [-3, 'Оксана Чернова предупредила о паузе на месяц — пометили в карточке', 1],
    [-4, 'Забрать распечатанные сертификаты из типографии «Принт»', 1],
    [-4, 'Помыть зеркала и протереть маты в зале единоборств', 1],
    [-5, 'Разобраться с расхождением 200 ₽ — проверить ленту и камеры', 1],
    [-5, 'Напомнить Семёну Калинину про оставшиеся 3 занятия', 1],
    [-6, 'Снять короткий ролик с занятия по танцам для Telegram-канала', 1],
    [-6, 'Проверить оплату аренды зала за 22 декабря', 1],
    [-7, 'Собрать отзывы от родителей после открытого урока у Марии', 1],
    [-8, 'Обновить прайс-лист на стенде в холле', 1],
    [-9, 'Подготовить новогодние открытки для постоянных клиентов', 1],
    [-10, 'Заказали новые коврики и эспандеры в СпортПро', 1],
    [-11, 'Забрать счёт-фактуру от СпортПро и внести в документы', 1],
    [-12, 'Сверка договоров за ноябрь–декабрь с Марией', 1],
    [-13, 'Проверить остатки гуаши, кистей и палитр после субботней группы', 1],
    [-14, 'Согласовать замену на вечернюю смену в субботу', 1],
    [-15, 'Сеанс одновременной игры по шахматам прошёл отлично — 10 детей', 1],
    [-16, 'Настроить термостат в раздевалке № 2, было прохладно', 1],
    [-17, 'Позвонить в АртЛиния — уточнить доставку холстов', 1],
    [-18, 'Отправить рассылку про подарочные сертификаты к Новому году', 1],
    [-19, 'Встретить курьера с питьевой водой к 13:00', 1],
    [-20, 'Обновить расписание групп на декабрь на сайте и у входа', 1],
    [-21, 'Уточнить у родителей Льва Орлова аллергии перед праздником', 1],
    [-22, 'Отчёт по сбою терминала передан в банк, деньги поступили', 1],
    [-23, 'Починить ручку на двери в малый зал', 1],
    [-24, 'Собрать заявки на зимнюю выставку по робототехнике', 1],
    [-25, 'Провести генеральную уборку после выходных', 1],
    [-26, 'Позвонить новым клиентам после пробных занятий', 1],
    [-27, 'Принять поставку расходников от ЧистыйДом', 1],
    [-28, 'Настроить шаблон договора — добавили пункт о заморозке', 1],
    [-29, 'Сверить табель администраторов за ноябрь', 1],
    [-30, 'Закрытие ноября: выручка выше октября на 14%, поблагодарить команду', 1],
    [-32, 'Подготовить план постов на декабрь для соцсетей', 1],
    [-34, 'Привезти шарики и скатерти к дню рождения Сергея', 1],
    [-35, 'Записали 3 новых учеников на шахматы после школы', 1],
    [-37, 'Проверить вентиляцию в зоне кардио — фильтр почищен', 1],
    [-39, 'Созвониться с Игорем Смирновым насчёт новых щитков', 1],
    [-41, 'Электрик заменил лампу в раздевалке № 2, всё работает', 1],
    [-43, 'Выгрузить отчёт по кассе и отправить бухгалтеру', 1],
    [-45, 'Запланировать открытый урок по живописи на начало декабря', 1],
    [-47, 'Отозвать дубль заявки на аренду зала в субботу', 1],
    [-49, 'Закупить одноразовые бахилы и влажные салфетки на ресепшен', 1],
    [-51, 'Раздать анкеты обратной связи участникам вечерней йоги', 1],
    [-53, 'Проверить наличие сменной обуви у малышей в ГКП', 1],
    [-55, 'Сокращённый день 4 ноября — предупредили все группы заранее', 1],
    [-57, 'Добавить новую рассылку с напоминанием о продлении за 3 дня', 1],
    [-59, 'Провести ревизию канцелярии и бумаги для принтера', 1],
    [-61, 'Установить новую вывеску «Группы» в коридоре', 1],
    [-63, 'Обсудили план открытия дополнительной группы по танцам', 1],
    [-65, 'Начали учёт смен и абонементов в FitAtom — всё заполнено', 1],
  ]
  notesData.forEach(([offset, body, done], i) => {
    db.notes.push({ id: i + 1, day: day(offset), body, done })
  })

  // Rich birthday & event rentals across 2 months
  const rentalsData: [number, string, string, string, string, string][] = [
    [0, 'Ирина Белова', '+7 (916) 442-19-08', '13:00', '15:00', 'День рождения Лизы (6 лет). 8 детей, стол в центре, шарики привезёт папа к 12:30. Предоплата 2 000 ₽.'],
    [2, 'Алексей Мороз', '+7 (926) 519-33-41', '11:00', '13:00', 'Новогодний мини-праздник для класса. 10 детей, без аниматора, своя музыка и угощения.'],
    [6, 'Владислав Громов', '+7 (903) 688-21-54', '14:00', '16:00', 'День рождения Тимура (8 лет). Нужны столы для пиццы и розетка для колонки. Аниматор на 1 час.'],
    [11, 'Светлана Кузина', '+7 (915) 701-44-62', '16:00', '18:00', 'Творческий мастер-класс по росписи пряников. 12 участников, подготовить фартуки и влажные салфетки.'],
    [17, 'Наталья Демидова', '+7 (925) 812-55-73', '13:00', '15:00', 'День рождения Ани (5 лет). Просили не использовать цитрусовые, 7 детей + 4 взрослых.'],
    [-2, 'Ольга Зайцева', '+7 (985) 211-18-90', '14:00', '16:00', 'День рождения Егора (7 лет). 9 детей, квест «Супергерои», оставили залог и всё убрали вовремя.'],
    [-4, 'Екатерина Смирнова', '+7 (916) 334-27-11', '15:00', '17:00', 'Праздничное чаепитие после концерта. 12 гостей, фотограф на час.'],
    [-8, 'Максим Андреев', '+7 (926) 445-39-22', '13:00', '15:00', 'День рождения Никиты (9 лет). 10 ребят, настольные игры + пицца. Оплата картой полностью.'],
    [-11, 'Юлия Котова', '+7 (903) 556-41-33', '11:00', '13:00', 'Детский утренник для двух семей. 6 детей, аниматор «Снегурочка».'],
    [-14, 'Андрей Панов', '+7 (915) 667-53-44', '14:00', '16:00', 'День рождения Алины (6 лет). 8 детей, аквагрим и мыльные пузыри.'],
    [-19, 'Ольга Медведева', '+7 (925) 778-65-55', '13:00', '15:00', 'Мастер-класс по мыловарению. 8 человек, подготовить удлинитель и столы.'],
    [-23, 'Татьяна Волкова', '+7 (985) 889-77-66', '16:00', '18:00', 'День рождения Максима (5 лет). Тихий формат, 7 малышей с родителями.'],
    [-27, 'Дмитрий Орлов', '+7 (916) 990-89-77', '12:00', '14:00', 'Семейная фотосессия с новогодним декором. Без уборки, пришли и ушли вовремя.'],
    [-34, 'Сергей Костин', '+7 (926) 101-12-88', '14:00', '16:00', 'Аренда зала на день рождения Артёма (10 лет). 12 гостей, эстафеты в зале.'],
    [-38, 'Марина Соколова', '+7 (903) 202-23-99', '13:00', '15:00', 'Женский клуб по выходным — лекция о питании. 14 человек, стулья полукругом.'],
    [-44, 'Иван Лебедев', '+7 (915) 303-34-10', '15:00', '17:00', 'День рождения Сони (7 лет). 8 детей, бумажное шоу — после праздника генеральная уборка.'],
    [-50, 'Надежда Тихонова', '+7 (925) 404-45-21', '12:00', '14:00', 'Посиделки родительского комитета + обсуждение подарков.'],
    [-56, 'Павел Фомин', '+7 (985) 505-56-32', '14:00', '16:00', 'День рождения Даши (8 лет). 10 детей, химическое шоу с сухим льдом.'],
    [-62, 'Елена Никитина', '+7 (916) 606-67-43', '13:00', '15:00', 'Праздничное открытие сезона и знакомство родителей ГКП.'],
  ]
  rentalsData.forEach(([offset, customer, phone, start, finish, memo], i) => {
    db.rentals.push({ id: i + 1, day: day(offset), customer, phone, start, finish, memo })
  })

  // Realistic incoming invoices over 2 months
  const invoicesData: [number, string, string, number, string][] = [
    [-2, 'А-024', 'АртЛиния', 2850, 'Кисти синтетика № 4–10, бумага акварельная А3 (5 пачек), палитры'],
    [-5, 'В-118', 'АкваПлюс', 1950, 'Питьевая вода 19 л (6 бутылей) + одноразовые стаканчики'],
    [-8, 'П-041', 'ПринтМастер', 4200, 'Подарочные сертификаты (50 шт.), конверты и новогодние листовки'],
    [-11, 'С-089', 'СпортПро', 8400, 'Коврики для йоги (4 шт.), фитнес-резинки, скакалки и бинты'],
    [-14, 'Х-057', 'ЧистыйДом', 3100, 'Антисептик для ковриков, жидкое мыло, бумажные полотенца, бахилы'],
    [-17, 'К-012', 'КанцОпт', 1650, 'Бумага А4 для принтера (4 пачки), файлы, скоросшиватели, маркеры'],
    [-19, 'А-019', 'АртЛиния', 3450, 'Акрил художественный, гуашь 12 цветов, холсты на картоне 30×40'],
    [-22, 'В-112', 'АкваПлюс', 1800, 'Питьевая вода 19 л (5 бутылей), помпа ручная'],
    [-25, 'Т-033', 'ТехноМир', 5600, 'Батарейки AA/AAA, датчики расстояния и кабели для робототехники'],
    [-27, 'Х-049', 'ЧистыйДом', 2200, 'Расходники для уборки, губки, салфетки микрофибра, пакеты для мусора'],
    [-31, 'Э-018', 'ЭнергоСвет', 1290, 'Светодиодные лампы E27 тёплого света для раздевалок (6 шт.)'],
    [-34, 'А-014', 'АртЛиния', 3150, 'Пастель сухая, карандаши цветные 24 цв., точилки, стаканы-непроливайки'],
    [-37, 'С-076', 'СпортПро', 6900, 'Перчатки боксёрские учебные (2 пары) и лапы тренерские'],
    [-40, 'В-104', 'АкваПлюс', 1800, 'Питьевая вода 19 л (5 бутылей) в основной зал и холл'],
    [-43, 'П-029', 'ПринтМастер', 2400, 'Печать бланков договоров (200 шт.) и журналов посещений'],
    [-46, 'Д-015', 'ДетскийМир', 3980, 'Настольные игры, пластилин, цветной картон и клей-карандаши для ГКП'],
    [-49, 'К-008', 'КанцОпт', 1420, 'Чековая лента 57 мм (20 рулонов), стикеры, ручки для ресепшена'],
    [-52, 'Х-038', 'ЧистыйДом', 2650, 'Средства для мытья зеркал и полов, дезинфицирующие салфетки'],
    [-56, 'В-095', 'АкваПлюс', 1800, 'Питьевая вода 19 л (5 бутылей)'],
    [-59, 'С-064', 'СпортПро', 5200, 'Кубики для йоги (8 шт.) и ремни для растяжки'],
    [-63, 'А-009', 'АртЛиния', 4100, 'Стартовый набор красок, мольберты настольные (2 шт.)'],
  ]
  invoicesData.forEach(([offset, number, company, amount, memo], i) => {
    db.invoices.push({ id: i + 1, day: day(offset), number, company, amount, memo })
  })

  return {
    revision: 0,
    clients: sortDesc(db.clients),
    clubs: sortDesc(db.clubs),
    club_rules: sortDesc(db.club_rules),
    lessons: sortDesc(db.lessons),
    notes: sortDesc(db.notes),
    rentals: sortDesc(db.rentals),
    admins: sortDesc(db.admins),
    shifts: sortDesc(db.shifts),
    work_shifts: sortDesc(db.work_shifts),
    holidays: [...db.holidays].sort((a, b) => b.day.localeCompare(a.day)),
    passes: sortDesc(db.passes),
    visits: sortDesc(db.visits),
    invoices: sortDesc(db.invoices),
  }
}

function cleanName(s: string) {
  return s.toLowerCase().trim().replace(/\s+/g, ' ')
}

function materializeMockRules(db: Database, from: string, to: string, onlyRule?: number) {
  const rules = db.club_rules.filter(r => onlyRule === undefined || r.id === onlyRule)
  if (!rules.length || from > to) return
  let nextLessonId = nextId(db.lessons)
  for (let d = from; d <= to; d = shiftDay(d, 1)) {
    const wd = weekdayNumber(d)
    for (const rule of rules) {
      if (rule.weekday !== wd) continue
      const club = db.clubs.find(c => c.id === rule.club)
      if (!club || club.active === 0) continue
      if (db.lessons.some(l => l.day === d && (l.rule === rule.id || (l.club === rule.club && l.start === rule.start)))) continue
      const candidate: Lesson = {
        id: nextLessonId,
        cancelled: 0,
        club: rule.club,
        rule: rule.id,
        day: d,
        start: rule.start,
        finish: rule.finish,
        name: club.name,
        teacher: rule.teacher,
        icon: club.icon,
        capacity: rule.capacity,
      }
      try {
        checkSlot(db, candidate)
        db.lessons.push(candidate)
        nextLessonId++
      } catch {
        // skip conflicting day gracefully
      }
    }
  }
}

function checkRuleConflict(db: Database, rule: Omit<ClubRule, 'id'>) {
  const overlaps = db.club_rules.filter(r => r.weekday === rule.weekday && r.start < rule.finish && r.finish > rule.start)
  if (overlaps.some(r => cleanName(r.teacher) === cleanName(rule.teacher))) throw new Error('Преподаватель занят в этот день недели')
  if (overlaps.some(r => r.club === rule.club)) throw new Error('У группы уже есть занятие в это время в этот день недели')
}

function checkSlot(db:Database, item:Lesson) {
  const clean=cleanName
  const overlaps=(r:Lesson)=>r.day===item.day && r.start<item.finish && r.finish>item.start
  if(item.finish<=item.start) throw new Error('Укажите время окончания позже начала')
  const lessons=db.lessons.filter(l=>!l.cancelled && l.id!==item.id && overlaps(l))
  if(lessons.some(l=>clean(item.teacher)===clean(l.teacher))) throw new Error('Преподаватель занят в это время')
  if(item.club!==null&&lessons.some(l=>l.club===item.club)) throw new Error('У группы уже есть занятие в это время')
}

const mem = new Map<boolean, Database>()

function getStore(demo: boolean): Database {
  const existing = mem.get(demo)
  if (existing) return existing
  const created = demo ? seedDemo(iso()) : emptyDb()
  mem.set(demo, created)
  return created
}

type PersonInput = { name: string; phone: string; guardian: string; birth?: string; card?: string }
type ActivityInput = { name: string; teacher: string; icon: string; capacity: number }

export async function mockCenter(demo: boolean, action?: Command, _revision?: number): Promise<Database> {
  const db = getStore(demo)
  if (!action) return structuredClone(db)

  const today = iso()
  const now = nowStamp()

  switch (action.type) {
    case 'open_shift': {
      if (db.shifts.some(s => !s.closed)) throw new Error('Смена уже открыта')
      const admin = action.admin === null || action.admin === undefined ? null : Number(action.admin)
      db.shifts.unshift({ id: nextId(db.shifts), opened: now, closed: null, opened_by: admin, closed_by: null, close_status: '', close_note: '' })
      break
    }
    case 'close_shift': {
      const open = db.shifts.find(s => !s.closed)
      if (!open) throw new Error('Нет открытой смены')
      const admin = action.admin === null || action.admin === undefined ? open.opened_by : Number(action.admin)
      open.closed = now
      open.closed_by = admin
      open.close_status = action.close_status === 'issue' ? 'issue' : action.close_status === 'ok' ? 'ok' : ''
      open.close_note = String(action.close_note ?? '').trim()
      break
    }
    case 'admin': {
      const id = action.id as number | undefined
      const name = String(action.name ?? '').trim()
      if (!name) throw new Error('Заполните имя администратора')
      const phone = String(action.phone ?? '').trim()
      const color = Math.abs(Number(action.color ?? 0)) % 5
      const active = action.active === false ? 0 : 1
      const existing = id ? db.admins.find(a => a.id === id) : undefined
      if (existing) {
        existing.name = name
        existing.phone = phone
        existing.color = color
        existing.active = active
      } else {
        db.admins.unshift({ id: nextId(db.admins), name, phone, color, active })
      }
      break
    }
    case 'delete_admin': {
      const id = Number(action.id)
      const used = db.work_shifts.some(w => w.admin === id) || db.shifts.some(s => s.opened_by === id || s.closed_by === id)
      if (used) {
        const a = db.admins.find(x => x.id === id)
        if (a) a.active = 0
      } else {
        db.admins = db.admins.filter(x => x.id !== id)
      }
      break
    }
    case 'work_shift': {
      const id = action.id as number | undefined
      const day = String(action.day)
      const admin = Number(action.admin)
      const start = String(action.start)
      const finish = String(action.finish)
      const kind = (['full', 'morning', 'evening', 'custom'].includes(String(action.kind)) ? String(action.kind) : 'custom') as 'full' | 'morning' | 'evening' | 'custom'
      const note = String(action.note ?? '').trim()
      if (!db.admins.some(a => a.id === admin)) throw new Error('Администратор не найден')
      if (finish <= start) throw new Error('Укажите время окончания позже начала')
      const existing = id ? db.work_shifts.find(w => w.id === id) : undefined
      if (existing) {
        Object.assign(existing, { day, admin, start, finish, kind, note })
      } else {
        db.work_shifts.unshift({ id: nextId(db.work_shifts), day, admin, start, finish, kind, note })
      }
      break
    }
    case 'delete_work_shift': {
      db.work_shifts = db.work_shifts.filter(w => w.id !== action.id)
      break
    }
    case 'set_holiday': {
      const day = String(action.day)
      const title = String(action.title ?? '').trim()
      if (!title) throw new Error('Укажите название праздника')
      const closed = action.closed ? 1 : 0
      const existing = db.holidays.find(h => h.day === day)
      if (existing) {
        existing.title = title
        existing.closed = closed
      } else {
        db.holidays.unshift({ day, title, closed })
      }
      break
    }
    case 'delete_holiday': {
      const day = String(action.day)
      db.holidays = db.holidays.filter(h => h.day !== day)
      break
    }
    case 'note': {
      const id = action.id as number | undefined
      const body = String(action.body ?? '').trim()
      if (!body) throw new Error('Заполните обязательные поля')
      const day = String(action.day)
      const existing = id ? db.notes.find(n => n.id === id) : undefined
      if (existing) {
        existing.day = day
        existing.body = body
      } else {
        db.notes.unshift({ id: nextId(db.notes), day, body, done: 0 })
      }
      break
    }
    case 'toggle_note': {
      const note = db.notes.find(n => n.id === action.id)
      if (note) note.done = 1 - note.done
      break
    }
    case 'delete_note': {
      db.notes = db.notes.filter(n => n.id !== action.id)
      break
    }
    case 'rental': {
      const id = action.id as number | undefined
      const item = {
        id: id ?? nextId(db.rentals),
        day: String(action.day),
        start: String(action.start),
        finish: String(action.finish),
        customer: String(action.customer ?? '').trim(),
        phone: String(action.phone ?? '').trim(),
        memo: String(action.memo ?? '').trim(),
      }
      if (!item.customer) throw new Error('Заполните обязательные поля')
      if (item.finish <= item.start) throw new Error('Укажите время окончания позже начала')
      const idx = id ? db.rentals.findIndex(r => r.id === id) : -1
      if (idx >= 0) db.rentals[idx] = item
      else db.rentals.unshift(item)
      break
    }
    case 'delete_rental': {
      db.rentals = db.rentals.filter(r => r.id !== action.id)
      break
    }
    case 'client': {
      const id = action.id as number | undefined
      const p = action.person as PersonInput
      const name = p.name.trim()
      if (!name) throw new Error('Заполните обязательные поля')
      const existing = id ? db.clients.find(c => c.id === id) : undefined
      if (existing) {
        existing.name = name
        existing.phone = p.phone.trim()
        existing.guardian = p.guardian.trim()
        existing.birth = (p.birth ?? '').trim()
        existing.card = (p.card ?? '').trim()
      } else {
        db.clients.unshift({ id: nextId(db.clients, 10001), name, phone: p.phone.trim(), guardian: p.guardian.trim(), memo: '', birth: (p.birth ?? '').trim(), card: (p.card ?? '').trim(), active: 1 })
      }
      break
    }
    case 'delete_client': {
      const id = Number(action.id)
      const existing = db.clients.find(c => c.id === id)
      if (!existing) throw new Error('Клиент не найден')
      const used = db.passes.some(p => p.client === id)
      if (used) existing.active = 0
      else db.clients = db.clients.filter(c => c.id !== id)
      break
    }
    case 'memo': {
      const client = db.clients.find(c => c.id === action.id)
      if (client) client.memo = String(action.body ?? '').trim()
      break
    }
    case 'club': {
      const id = action.id as number | undefined
      const a = action.activity as ActivityInput
      const name = a.name.trim()
      if (db.clubs.some(c => c.name === name && c.active === 0 && c.id !== id)) {
        throw new Error('Группа с таким названием уже была и сохранена в архиве')
      }
      if (db.clubs.some(c => c.name === name && c.id !== id)) {
        throw new Error('Группа с таким названием уже есть')
      }
      const prev = id ? db.clubs.find(c => c.id === id) : undefined
      const item = { id: id ?? nextId(db.clubs), name, teacher: a.teacher.trim(), icon: a.icon, capacity: Number(a.capacity), active: prev?.active ?? 1 }
      const idx = id ? db.clubs.findIndex(c => c.id === id) : -1
      if (idx >= 0) db.clubs[idx] = item
      else db.clubs.unshift(item)
      break
    }
    case 'delete_club': {
      const id = Number(action.id)
      const club = db.clubs.find(c => c.id === id)
      if (!club) throw new Error('Группа не найдена')
      db.club_rules = db.club_rules.filter(r => r.club !== id)
      const visitedLessons = new Set(db.visits.map(v => v.lesson))
      db.lessons = db.lessons.filter(l => !(l.club === id && l.day >= today && !visitedLessons.has(l.id)))
      const used = db.passes.some(p => p.club === id) || db.lessons.some(l => l.club === id && visitedLessons.has(l.id))
      if (used) {
        club.active = 0
      } else {
        db.lessons = db.lessons.filter(l => l.club !== id)
        db.clubs = db.clubs.filter(c => c.id !== id)
      }
      break
    }
    case 'add_club_rule': {
      const clubId = Number(action.club)
      const club = db.clubs.find(c => c.id === clubId && c.active !== 0)
      if (!club) throw new Error('Группа не найдена')
      const weekdays = [...new Set((action.weekdays as number[]).map(Number).filter(w => w >= 1 && w <= 7))].sort((a, b) => a - b)
      if (!weekdays.length) throw new Error('Выберите хотя бы один день недели')
      const start = String(action.start)
      const finish = String(action.finish)
      if (finish <= start) throw new Error('Укажите время окончания позже начала')
      const teacher = String(action.teacher ?? '').trim()
      const capacity = Number(action.capacity)
      if (!teacher) throw new Error('Заполните обязательные поля')
      const scope = String(action.scope)
      if (scope === 'all') {
        for (const wd of weekdays) {
          checkRuleConflict(db, { club: clubId, weekday: wd, start, finish, teacher, capacity })
        }
        const to = shiftDay(today, RULE_HORIZON_DAYS)
        for (const wd of weekdays) {
          const rule: ClubRule = { id: nextId(db.club_rules), club: clubId, weekday: wd, start, finish, teacher, capacity }
          db.club_rules.unshift(rule)
          materializeMockRules(db, today, to, rule.id)
        }
        db.lessons = sortDesc(db.lessons)
      } else if (scope === 'week') {
        const monday = weekBounds(String(action.day)).start
        let added = 0
        let lastErr: unknown
        for (const wd of weekdays) {
          const targetDay = shiftDay(monday, wd - 1)
          if (db.lessons.some(l => l.day === targetDay && l.club === clubId && l.start === start)) continue
          const candidate: Lesson = {
            id: nextId(db.lessons),
            cancelled: 0,
            club: clubId,
            rule: null,
            day: targetDay,
            start,
            finish,
            name: club.name,
            teacher,
            icon: club.icon,
            capacity,
          }
          try {
            checkSlot(db, candidate)
            db.lessons.unshift(candidate)
            added++
          } catch (e) {
            lastErr = e
          }
        }
        if (!added && lastErr) throw lastErr
      } else {
        throw new Error('Укажите режим расписания')
      }
      break
    }
    case 'delete_club_rule': {
      const id = Number(action.id)
      if (!db.club_rules.some(r => r.id === id)) throw new Error('Правило расписания не найдено')
      db.lessons = db.lessons.filter(l => !(l.rule === id && l.day >= today && !db.visits.some(v => v.lesson === l.id)))
      for (const l of db.lessons) {
        if (l.rule === id) l.rule = null
      }
      db.club_rules = db.club_rules.filter(r => r.id !== id)
      break
    }
    case 'lesson': {
      const id = action.id as number | undefined
      const a = action.activity as ActivityInput
      const prev = db.lessons.find(l => l.id === id)
      const item: Lesson = {
        id: id ?? nextId(db.lessons),
        cancelled: prev?.cancelled ?? 0,
        club: (action.club as number | null) ?? null,
        rule: prev?.rule ?? null,
        day: String(action.day),
        start: String(action.start),
        finish: String(action.finish),
        name: a.name.trim(),
        teacher: a.teacher.trim(),
        icon: a.icon,
        capacity: Number(a.capacity),
      }
      if(db.visits.some(v=>v.lesson===id)) throw new Error('Сначала отмените отметки о посещении')
      checkSlot(db,item)
      const idx = id ? db.lessons.findIndex(l => l.id === id) : -1
      if (idx >= 0) db.lessons[idx] = item
      else db.lessons.unshift(item)
      break
    }
    case 'set_lesson_cancelled': {
      const lesson=db.lessons.find(l=>l.id===action.id)
      if(!lesson) throw new Error('Занятие не найдено')
      if(db.visits.some(v=>v.lesson===lesson.id)) throw new Error('Сначала отмените отметки о посещении')
      if(!action.cancelled) checkSlot(db,lesson)
      lesson.cancelled=action.cancelled?1:0
      break
    }
    case 'delete_lesson': {
      if(db.visits.some(v=>v.lesson===action.id)) throw new Error('Нельзя удалить занятие с посещениями')
      db.lessons = db.lessons.filter(l => l.id !== action.id)
      break
    }
    case 'sale': {
      const open = db.shifts.find(s => !s.closed)
      if (!open) throw new Error('Перед продажей откройте смену')
      let clientId = action.client as number | null | undefined
      if (!clientId) {
        const p = action.person as PersonInput
        clientId = nextId(db.clients, 10001)
        db.clients.unshift({ id: clientId, name: p.name.trim(), phone: p.phone.trim(), guardian: p.guardian.trim(), memo: '', birth: (p.birth ?? '').trim(), card: (p.card ?? '').trim(), active: 1 })
      }
      const start = String(action.start)
      const days = Number(action.days)
      const club = (action.club as number | null) ?? null
      const quota = (action.quota as number | null) ?? null
      if (club === null && quota !== null) throw new Error('Абонемент в спортзал оформляется только по сроку, без лимита посещений')
      if (club !== null && quota === null) throw new Error('Для группы укажите количество посещений')
      db.passes.unshift({
        id: nextId(db.passes),
        client: clientId,
        club,
        shift: open.id,
        sold: now,
        start,
        finish: shiftDay(start, days - 1),
        frozen: null,
        frozen_until: null,
        quota,
        amount: Number(action.amount),
        payment: action.payment === 'cash' ? 'cash' : 'card',
      })
      break
    }
    case 'freeze': {
      const pass = db.passes.find(p => p.id === action.id)
      if (!pass) break
      const from = typeof action.from === 'string' ? action.from : null
      const to = typeof action.to === 'string' ? action.to : null
      const hasFreeze = !!pass.frozen && (!pass.frozen_until || today <= pass.frozen_until)
      if (from && to) {
        if (hasFreeze) throw new Error('Абонемент уже заморожен')
        if (pass.start > today || pass.finish < today) throw new Error('Можно заморозить только действующий абонемент')
        if (from > to) throw new Error('Дата окончания раньше даты начала')
        if (from < pass.start) throw new Error('Дата начала раньше старта абонемента')
        if (from > pass.finish) throw new Error('Дата начала позже окончания абонемента')
        const days = Math.round((parse(to).getTime() - parse(from).getTime()) / 86400000) + 1
        if (days < 1 || days > 365) throw new Error('Можно заморозить не более чем на 365 дней')
        pass.frozen = from
        pass.frozen_until = to
        pass.finish = shiftDay(pass.finish, days)
      } else if (!from && !to) {
        if (!pass.frozen) throw new Error('Укажите даты заморозки')
        if (pass.frozen_until) {
          const reserved = Math.round((parse(pass.frozen_until).getTime() - parse(pass.frozen).getTime()) / 86400000) + 1
          const used = today < pass.frozen ? 0 : today <= pass.frozen_until
            ? Math.round((parse(today).getTime() - parse(pass.frozen).getTime()) / 86400000)
            : reserved
          pass.finish = shiftDay(pass.finish, used - reserved)
        } else {
          const elapsed = Math.max(0, Math.round((parse(today).getTime() - parse(pass.frozen).getTime()) / 86400000))
          pass.finish = shiftDay(pass.finish, elapsed)
        }
        pass.frozen = null
        pass.frozen_until = null
      } else {
        throw new Error('Укажите обе даты заморозки')
      }
      break
    }
    case 'visit': {
      const lessonId = (action.lesson as number | null) ?? null
      const lesson = lessonId ? db.lessons.find(l => l.id === lessonId) : undefined
      const pass=db.passes.find(p=>p.id===action.pass)
      const day=lesson?.day??today
      if(lessonId!==null&&!lesson) throw new Error('Занятие не найдено')
      if(lesson?.cancelled) throw new Error('Занятие отменено')
      if(day!==today) throw new Error('Отметить можно только сегодняшнее занятие')
      const passStatusNow=pass?status(db,pass,day):''
      const canUseOverdue=!!pass&&passStatusNow==='Истёк'&&pass.quota!==null&&db.visits.filter(v=>v.pass===pass.id).length<pass.quota
      if(!pass||(lesson&&pass.club!==lesson.club)||(passStatusNow!=='Активен'&&!canUseOverdue)){
        throw new Error('Нет подходящего абонемента или закончились занятия')
      }
      if(lesson){
        const lessonClients=new Set(db.visits.filter(v=>v.lesson===lesson.id).map(v=>db.passes.find(p=>p.id===v.pass)?.client).filter(Boolean))
        if(lessonClients.size>=lesson.capacity&&!lessonClients.has(pass.client)) throw new Error('Все места заняты')
      }
      if(!lesson&&pass.club&&db.lessons.some(l=>l.club===pass.club&&l.day===today&&!l.cancelled)){
        throw new Error('Выберите сегодняшнее занятие группы')
      }
      const dailyCount=db.visits.filter(v=>{
        if(v.day!==day) return false
        const other=db.passes.find(p=>p.id===v.pass)
        return other&&other.client===pass.client&&other.club===pass.club
      }).length
      if(dailyCount>=24) throw new Error('Достигнут лимит: не более 24 отметок за день')
      db.visits.unshift({
        id: nextId(db.visits),
        pass: pass.id,
        lesson: lessonId,
        day,
        recorded: now,
      })
      break
    }
    case 'undo_visit': {
      db.visits = db.visits.filter(v => v.id !== action.id)
      break
    }
    case 'invoice': {
      db.invoices.unshift({
        id: nextId(db.invoices),
        day: String(action.day),
        company: String(action.company ?? '').trim(),
        number: String(action.number ?? '').trim(),
        amount: Number(action.amount),
        memo: String(action.memo ?? '').trim(),
      })
      break
    }
  }

  db.revision += 1
  return structuredClone(db)
}

const mockBackups = new Map<boolean, { item: BackupItem; snapshot: Database }[]>()

function mockBackupState(demo: boolean): BackupState {
  const list = mockBackups.get(demo) ?? []
  return {
    folder: 'Документы/FitAtom/Backups (браузерный предпросмотр)',
    demo,
    items: list.map(entry => entry.item),
  }
}

export async function mockListBackups(demo: boolean): Promise<BackupState> {
  return mockBackupState(demo)
}

export async function mockCreateBackup(demo: boolean, safety = false): Promise<{ item: BackupItem; state: BackupState }> {
  const db = getStore(demo)
  const snapshot = structuredClone(db)
  const json = JSON.stringify(snapshot)
  const prefix = demo ? 'demo' : 'center'
  const stamp = nowStamp().replace(/[-:T]/g, '').slice(0, 15)
  const ms = String(new Date().getMilliseconds()).padStart(3, '0')
  const name = `${prefix}${safety ? '-before-restore' : ''}-${stamp.slice(0, 8)}-${stamp.slice(8)}-${ms}.sqlite3`
  const item: BackupItem = {
    name,
    path: `Документы/FitAtom/Backups/${name}`,
    created: nowStamp(),
    size: json.length,
    safety,
  }
  const list = mockBackups.get(demo) ?? []
  list.unshift({ item, snapshot })
  mockBackups.set(demo, list)
  return { item, state: mockBackupState(demo) }
}

export async function mockRestoreBackup(demo: boolean, name: string): Promise<{ db: Database; state: BackupState }> {
  const list = mockBackups.get(demo) ?? []
  const target = list.find(entry => entry.item.name === name)
  if (!target) throw new Error('Выбранная копия не найдена')
  await mockCreateBackup(demo, true)
  const restored = structuredClone(target.snapshot)
  mem.set(demo, restored)
  return { db: structuredClone(restored), state: mockBackupState(demo) }
}
