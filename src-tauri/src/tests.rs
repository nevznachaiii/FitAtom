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
fn demo_is_seeded_once_and_work_is_empty() -> Result<()> {
    for demo in [true, false] {
        let mut c = Connection::open_in_memory()?;
        let data = run(&mut c, demo, None, None)?;
        assert_eq!(data, run(&mut c, demo, None, None)?);
        for key in [
            "notes", "rentals", "clients", "passes", "visits", "shifts", "lessons", "clubs",
            "invoices",
        ] {
            assert_eq!(data[key].as_array().unwrap().is_empty(), !demo);
        }
    }
    Ok(())
}

#[test]
fn rental_is_independent_and_conflicts_both_ways() -> Result<()> {
    let mut c = Connection::open_in_memory()?;
    let mut rental = json!({"type":"rental","day":"2027-01-02","start":"12:00","finish":"14:00",
        "room":"Белый зал","customer":"Тест","phone":"+70000000000","memo":""});
    let mut lesson = json!({"type":"lesson","day":"2027-01-02","start":"13:30","finish":"15:00",
        "activity":{"name":"Рисование","teacher":"Анна","room":"БЕЛЫЙ   ЗАЛ","icon":"art","capacity":5}});
    let data = change(&mut c, rental.clone())?;
    assert_eq!(data["clients"], json!([]));
    assert_eq!(data["notes"], json!([]));
    assert_eq!(data["rentals"][0]["day"], "2027-01-02");
    assert!(change(&mut c, rental.clone()).is_err());
    assert!(change(&mut c, lesson.clone()).is_err());
    lesson["start"] = json!("14:00");
    change(&mut c, lesson)?;
    rental["id"] = json!(1);
    rental["memo"] = json!("новый комментарий");
    change(&mut c, rental.clone())?;
    rental["finish"] = json!("14:01");
    assert!(change(&mut c, rental.clone()).is_err());
    rental["id"] = Value::Null;
    rental["room"] = json!("Студия");
    change(&mut c, rental.clone())?;
    rental["day"] = json!("2028-01-02");
    change(&mut c, rental)?;
    let data = change(&mut c, json!({"type":"delete_rental","id":1}))?;
    assert_eq!(data["rentals"].as_array().unwrap().len(), 2);
    Ok(())
}

#[test]
fn sale_is_atomic_and_visits_use_quota() -> Result<()> {
    let mut c = Connection::open_in_memory()?;
    let mut sale = json!({"type":"sale","person":{"name":"Мария","phone":"1234567890","guardian":""},
          "days":30,"start":chrono::Local::now().date_naive(),"quota":1,"amount":500,"payment":"card"});
    assert!(change(&mut c, sale.clone()).is_err());
    change(&mut c, json!({"type":"open_shift"}))?;
    sale["club"] = json!(999);
    assert!(change(&mut c, sale.clone()).is_err());
    let data = run(&mut c, false, None, None)?;
    assert_eq!(data["clients"], json!([]));
    sale["club"] = Value::Null;
    let data = change(&mut c, sale.clone())?;
    assert_eq!(data["passes"][0]["shift"], 1);
    sale["client"] = json!(10001);
    assert!(change(&mut c, sale).is_err());
    let freeze = json!({"type":"freeze","id":1});
    let visit = json!({"type":"visit","pass":1});
    change(&mut c, freeze.clone())?;
    assert!(change(&mut c, visit.clone()).is_err());
    change(&mut c, freeze)?;
    change(&mut c, visit.clone())?;
    assert!(change(&mut c, visit.clone()).is_err());
    change(&mut c, json!({"type":"undo_visit","id":1}))?;
    change(&mut c, visit)?;
    change(&mut c, json!({"type":"close_shift"}))?;
    assert!(change(&mut c, json!({"type":"close_shift"})).is_err());
    Ok(())
}
