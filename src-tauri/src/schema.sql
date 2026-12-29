CREATE TABLE IF NOT EXISTS meta (
    id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL,
    rule_horizon TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    color INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
);
CREATE TABLE IF NOT EXISTS shifts (
    id INTEGER PRIMARY KEY, opened TEXT NOT NULL, closed TEXT,
    opened_by INTEGER REFERENCES admins,
    closed_by INTEGER REFERENCES admins,
    close_status TEXT NOT NULL DEFAULT '',
    close_note TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS one_shift ON shifts((1)) WHERE closed IS NULL;
CREATE TABLE IF NOT EXISTS work_shifts (
    id INTEGER PRIMARY KEY,
    day TEXT NOT NULL,
    admin INTEGER NOT NULL REFERENCES admins,
    start TEXT NOT NULL,
    finish TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('full','morning','evening','custom')),
    note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS work_shift_day ON work_shifts(day,start);
CREATE TABLE IF NOT EXISTS holidays (
    day TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT 'Праздничный день',
    closed INTEGER NOT NULL DEFAULT 0 CHECK(closed IN (0,1))
);
CREATE TABLE IF NOT EXISTS clients (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL,
    guardian TEXT NOT NULL, memo TEXT NOT NULL DEFAULT '',
    birth TEXT NOT NULL DEFAULT '', card TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
);
CREATE TABLE IF NOT EXISTS clubs (
    id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, teacher TEXT NOT NULL,
    room TEXT NOT NULL, icon TEXT NOT NULL, capacity INTEGER NOT NULL,
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
);
CREATE TABLE IF NOT EXISTS club_rules (
    id INTEGER PRIMARY KEY,
    club INTEGER NOT NULL REFERENCES clubs ON DELETE CASCADE,
    weekday INTEGER NOT NULL CHECK(weekday BETWEEN 1 AND 7),
    start TEXT NOT NULL, finish TEXT NOT NULL,
    teacher TEXT NOT NULL, room TEXT NOT NULL, capacity INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS rule_weekday ON club_rules(weekday,start);
CREATE TABLE IF NOT EXISTS lessons (
    id INTEGER PRIMARY KEY, club INTEGER REFERENCES clubs, day TEXT NOT NULL,
    start TEXT NOT NULL, finish TEXT NOT NULL, name TEXT NOT NULL,
    teacher TEXT NOT NULL, room TEXT NOT NULL, icon TEXT NOT NULL, capacity INTEGER NOT NULL,
    cancelled INTEGER NOT NULL DEFAULT 0 CHECK(cancelled IN (0,1)),
    rule INTEGER
);
CREATE TABLE IF NOT EXISTS passes (
    id INTEGER PRIMARY KEY, client INTEGER NOT NULL REFERENCES clients,
    club INTEGER REFERENCES clubs, shift INTEGER NOT NULL REFERENCES shifts,
    sold TEXT NOT NULL, start TEXT NOT NULL, finish TEXT NOT NULL, frozen TEXT, frozen_until TEXT,
    quota INTEGER, amount INTEGER NOT NULL CHECK(amount>0),
    payment TEXT NOT NULL CHECK(payment IN ('cash','card'))
);
CREATE INDEX IF NOT EXISTS owner_passes ON passes(client,club);
CREATE TABLE IF NOT EXISTS visits (
    id INTEGER PRIMARY KEY, pass INTEGER NOT NULL REFERENCES passes,
    lesson INTEGER REFERENCES lessons, day TEXT NOT NULL, recorded TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS visit_pass ON visits(pass);
CREATE INDEX IF NOT EXISTS visit_lesson ON visits(lesson,day);
CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY, day TEXT NOT NULL, body TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS rentals (
    id INTEGER PRIMARY KEY, day TEXT NOT NULL, start TEXT NOT NULL, finish TEXT NOT NULL,
    room TEXT NOT NULL, customer TEXT NOT NULL, phone TEXT NOT NULL, memo TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS rental_calendar ON rentals(day,start);
CREATE INDEX IF NOT EXISTS lesson_calendar ON lessons(day,start);
CREATE TABLE IF NOT EXISTS invoices (
    id INTEGER PRIMARY KEY, day TEXT NOT NULL, number TEXT NOT NULL,
    company TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0),
    memo TEXT NOT NULL, UNIQUE(company,number,day)
);
