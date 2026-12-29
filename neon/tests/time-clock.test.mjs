// The staff time clock's rules, tested on an in-memory Postgres built from the real migrations.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { as, createNeonDatabase, HASH } from "./neon-database.mjs";

let db, admin, staff, tablet, maria, jose;
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const call = async (user, sql, params) => (await as(db, user, () => one(`select ${sql} as r`, params))).r;
const check = (who, pin) => call(tablet, "public.time_clock_check($1, $2)", [who, pin]);
const record = (who, pin, action) => call(tablet, "public.time_clock_record($1, $2, $3)", [who, pin, action]);
const save = (user, rows) => call(user, "public.save_staff_members($1)", [JSON.stringify(rows)]);
/** Moves everything recorded so far back in time, as if the hours had really passed. */
const pass = (time) =>
  db.exec(`update public.staff_shifts set clock_in = clock_in - interval '${time}', clock_out = clock_out - interval '${time}';
           update public.staff_shift_breaks set started_at = started_at - interval '${time}', ended_at = ended_at - interval '${time}';`);
const ago = (hours) => new Date(Date.now() - hours * 3_600_000).toISOString();
const saveShift = (id, who, from, to, reason = "Forgot to clock out") => call(admin, "public.save_shift($1, $2, $3, $4, $5)", [id, who, from, to, reason]);

beforeAll(async () => {
  ({ db, admin, staff, tablet } = await createNeonDatabase());
  const list = (await db.query("select id, name, job from public.staff_members order by sort_order")).rows;
  expect(list).toHaveLength(6);
  [maria, jose] = list.map((m) => m.id);
}, 120_000);

beforeEach(async () => {
  await db.exec("delete from public.staff_shifts; delete from private.staff_pins; update public.staff_members set is_active = true, has_pin = false");
  const list = (await db.query("select id, name, job from public.staff_members order by sort_order limit 6")).rows;
  await save(admin, list.map((m, i) => ({ ...m, pin: i === 0 ? "2580" : i === 1 ? "1357" : null })));
});

describe("clocking in and out", () => {
  it("counts a shift without its break", async () => {
    expect(await check(maria, "2580")).toMatchObject({ ok: true, status: "out" });
    expect(await record(maria, "2580", "in")).toMatchObject({ ok: true, action: "in" });
    await pass("4 hours");
    await record(maria, "2580", "break_start");
    expect(await check(maria, "2580")).toMatchObject({ status: "break", worked_minutes: 240 });
    await pass("30 minutes");
    await record(maria, "2580", "break_end");
    await pass("3 hours");
    expect(await record(maria, "2580", "out")).toMatchObject({ ok: true, worked_minutes: 420 });
    expect((await check(maria, "2580")).status).toBe("out");
  });
  it("refuses steps out of order, and a second tap", async () => {
    await expect(record(maria, "2580", "out")).rejects.toThrow(/already changed/);
    await record(maria, "2580", "in");
    await expect(record(maria, "2580", "in")).rejects.toThrow(/already changed/);
    await record(maria, "2580", "break_start");
    await expect(record(maria, "2580", "out")).rejects.toThrow(/already changed/);
  });
  it("lets someone who forgot to clock out start again the next day", async () => {
    await record(maria, "2580", "in");
    await pass("20 hours");
    expect((await check(maria, "2580")).status).toBe("out");
    await record(maria, "2580", "in");
  });
});

describe("PINs", () => {
  it("counts wrong tries, locks after 5, and refuses even the right PIN while locked", async () => {
    expect(await check(maria, "0001")).toEqual({ ok: false, reason: "wrong_pin", tries_left: 4 });
    for (let i = 0; i < 3; i++) await record(maria, "0001", "in");
    expect(await check(maria, "0001")).toEqual({ ok: false, reason: "locked", locked_seconds: 30 });
    expect(await check(maria, "2580")).toMatchObject({ ok: false, reason: "locked" });
    expect(await record(maria, "2580", "in")).toMatchObject({ ok: false, reason: "locked" });
    expect(await check(jose, "1357")).toMatchObject({ ok: true });
    await db.exec("update private.staff_pins set locked_until = now() - interval '1 second'");
    for (let i = 0; i < 4; i++) await check(maria, "0001");
    expect(await check(maria, "0001")).toMatchObject({ reason: "locked", locked_seconds: 60 });
  });
  it("belongs to one person, and a new one clears the lock", async () => {
    expect(await check(maria, "1357")).toMatchObject({ reason: "wrong_pin" });
    for (let i = 0; i < 4; i++) await check(maria, "0001");
    await save(admin, [{ id: maria, name: "Maria Santos", pin: "8642" }]);
    expect(await check(maria, "8642")).toMatchObject({ ok: true });
    expect(await check(maria, "2580")).toMatchObject({ ok: false });
  });
  it("says so when nobody has set one", async () => {
    const other = await one("select id from public.staff_members where not has_pin limit 1");
    expect(await check(other.id, "")).toEqual({ ok: false, reason: "no_pin" });
  });
  it("must be 4 digits, and may be a simple one", async () => {
    for (const pin of ["12", "abcd", "12345"]) await expect(save(admin, [{ id: maria, name: "Maria Santos", pin }])).rejects.toThrow(/4 digits/);
    for (const pin of ["1234", "7777"]) {
      await save(admin, [{ id: maria, name: "Maria Santos", pin }]);
      expect(await check(maria, pin)).toMatchObject({ ok: true });
    }
    await expect(save(staff, [{ id: maria, name: "Maria Santos", pin: "1234" }])).rejects.toThrow(/administrator/);
  });
  it("is never stored or logged as typed", async () => {
    const pins = JSON.stringify((await db.query("select * from private.staff_pins")).rows);
    const logs = JSON.stringify((await db.query("select old_data, new_data, record_label from public.audit_logs")).rows);
    expect(pins).not.toContain('"2580"');
    expect(logs).not.toContain("2580");
  });
});

describe("who can do what", () => {
  const all = async (sql) => (await db.query(sql)).rows.map((r) => r.name);
  it("gives the tablet nothing but the time clock", async () => {
    await db.exec("insert into public.customers (full_name, phone) values ('Real Guest', '09170000000')");
    const visible = [];
    // The website's own published content is open to everyone.
    const open = ["event_types", "event_packages", "product_categories", "products", "business_settings", "site_content", "gallery_images", "testimonials", "announcements"];
    for (const name of await all("select tablename as name from pg_tables where schemaname = 'public'")) {
      if (open.includes(name)) continue;
      const rows = await as(db, tablet, () => db.query(`select * from public.${name}`).then((r) => r.rows, () => []));
      if (rows.length) visible.push([name, rows.length]);
    }
    expect(visible).toEqual([["profiles", 1]]); // its own account
    const access = await call(tablet, "public.my_access()");
    expect(access).toMatchObject({ is_staff: false, is_admin: false });
    await expect(call(tablet, "public.dashboard_overview()")).rejects.toThrow();
    await expect(as(db, tablet, () => db.query("insert into public.customers (full_name, phone) values ('x x', '09170000001')"))).rejects.toThrow();
    await expect(as(db, tablet, () => db.query("update public.profiles set is_time_clock = false"))).rejects.toThrow(/permission denied/);
    await expect(as(db, tablet, () => db.query("update public.profiles set role = 'admin' where id = $1", [tablet]))).rejects.toThrow();
  });
  it("keeps the clock to the tablet, and hours to administrators", async () => {
    for (const user of [admin, staff, null]) {
      await expect(call(user, "public.time_clock_board()")).rejects.toThrow();
      await expect(call(user, "public.time_clock_record($1, '2580', 'in')", [maria])).rejects.toThrow();
    }
    await record(maria, "2580", "in");
    const seen = async (user) => (await as(db, user, () => db.query("select * from public.staff_shifts"))).rows.length;
    expect(await seen(admin)).toBe(1);
    expect(await seen(staff)).toBe(0);
    expect(await seen(tablet)).toBe(0);
    await expect(seen(null)).rejects.toThrow(/permission denied/);
    for (const user of [staff, tablet, null]) {
      await expect(save(user, [])).rejects.toThrow();
      await expect(call(user, "public.approve_shifts('{}')")).rejects.toThrow();
      await expect(call(user, "public.save_shift(null, $1, now() - interval '2 hours', now(), 'reason')", [maria])).rejects.toThrow();
      await expect(call(user, "public.delete_shift($1, 'reason')", [maria])).rejects.toThrow();
      await expect(call(user, "public.set_cut_off_start('2027-01-04')")).rejects.toThrow();
      await expect(call(user, "public.admin_create_time_clock_account('t2@x.test', 'T2', $1)", [HASH])).rejects.toThrow();
    }
    await expect(as(db, admin, () => db.query("update public.staff_shifts set clock_out = now()"))).rejects.toThrow(/permission denied/);
    await expect(as(db, admin, () => db.query("select * from private.staff_pins"))).rejects.toThrow(/permission denied/);
  });
  it("leaves staff and administrators as they were, and never makes the tablet one", async () => {
    expect(await call(staff, "public.my_access()")).toMatchObject({ is_staff: true, is_admin: false });
    expect(await call(admin, "public.my_access()")).toMatchObject({ is_staff: true, is_admin: true });
    await expect(as(db, admin, () => db.query("update public.profiles set role = 'admin' where id = $1", [tablet]))).rejects.toThrow(/time_clock/);
  });
});

describe("corrections and approval", () => {
  it("fixes a missed clock-out, ends its break, and keeps the old times on record", async () => {
    await record(maria, "2580", "in");
    await pass("4 hours");
    await record(maria, "2580", "break_start");
    await pass("20 hours");
    const { id } = await one("select id from public.staff_shifts");
    expect(await call(admin, "public.approve_shifts($1)", [[id]])).toBe(0);
    await saveShift(id, null, ago(24), ago(16));
    expect((await one("select count(*)::int as n from public.staff_shift_breaks where ended_at is null")).n).toBe(0);
    expect(await call(admin, "public.approve_shifts($1)", [[id]])).toBe(1);
    await saveShift(id, null, ago(24), ago(15), "Stayed later");
    expect((await one("select approved_at from public.staff_shifts")).approved_at).toBeNull();
    const log = await one("select record_label, old_data from public.audit_logs where table_name = 'staff_shifts' order by id limit 1");
    expect(log.record_label).toBe("Maria Santos");
    expect(log.old_data.clock_out).toBeNull();
  });
  it("adds a missing shift, and refuses impossible times", async () => {
    await saveShift(null, maria, ago(10), ago(2), "Tablet was off");
    await expect(saveShift(null, maria, ago(3), ago(1))).rejects.toThrow(/overlap/);
    await saveShift(null, jose, ago(3), ago(1));
    await expect(saveShift(null, maria, ago(1), ago(-1))).rejects.toThrow(/not happened/);
    await expect(saveShift(null, maria, ago(40), ago(20))).rejects.toThrow(/16 hours/);
    await expect(saveShift(null, maria, ago(20), ago(22))).rejects.toThrow(/after/);
    await expect(saveShift(null, maria, ago(1.5), ago(1), " ")).rejects.toThrow(/reason/);
  });
  it("records each approval once, with who gave it", async () => {
    const id = await saveShift(null, maria, ago(10), ago(2));
    await call(admin, "public.approve_shifts($1)", [[id]]);
    expect(await call(admin, "public.approve_shifts($1)", [[id]])).toBe(0);
    const logs = (await db.query("select * from public.audit_logs where record_id = $1 and changed_fields = array['approved_at']", [id])).rows;
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ actor_id: admin, record_label: "Maria Santos", action: "update", old_data: { approved_at: null } });
    expect(logs[0].new_data.approved_at).toBeTruthy();
  });
  it("removes a shift only with a reason", async () => {
    await record(maria, "2580", "in");
    const { id } = await one("select id from public.staff_shifts");
    await expect(call(admin, "public.delete_shift($1, '')", [id])).rejects.toThrow(/reason/);
    await call(admin, "public.delete_shift($1, 'Clocked in by mistake')", [id]);
    expect((await one("select count(*)::int as n from public.staff_shifts")).n).toBe(0);
  });
});

describe("the staff list", () => {
  it("renames, adds and hides people, and keeps their hours", async () => {
    await saveShift(null, maria, ago(10), ago(2));
    await save(admin, [{ id: maria, name: "  Mary   Santos ", job: "Head server" }, { id: "", name: "New Person", pin: "9753" }]);
    expect((await one("select m.name from public.staff_shifts s join public.staff_members m on m.id = s.staff_member_id")).name).toBe("Mary Santos");
    const added = await one("select * from public.staff_members where name = 'New Person'");
    expect(added.has_pin).toBe(true);
    await save(admin, [{ id: added.id, name: "New Person", is_active: false }]);
    const board = await call(tablet, "public.time_clock_board()");
    expect(board.staff.map((s) => s.name)).toContain("Mary Santos");
    expect(board.staff.map((s) => s.name)).not.toContain("New Person");
    await db.exec("delete from public.staff_shifts");
    await db.query("delete from public.staff_members where id = $1", [added.id]);
    await save(admin, [{ id: maria, name: "Maria Santos", job: "Server" }]);
  });
  it("records a change of job, and nothing when nothing changed", async () => {
    await save(admin, [{ id: maria, name: "Maria Santos", job: "Server" }]);
    const count = async () => (await one("select count(*)::int as n from public.audit_logs where record_id = $1", [maria])).n;
    const before = await count();
    await save(admin, [{ id: maria, name: "Maria Santos", job: "Server" }]);
    expect(await count()).toBe(before);
    await save(admin, [{ id: maria, name: "Maria Santos", job: "Head server" }]);
    const log = await one("select * from public.audit_logs where record_id = $1 order by id desc limit 1", [maria]);
    expect(log).toMatchObject({ changed_fields: ["job"], old_data: { job: "Server" }, new_data: { job: "Head server" } });
    await save(admin, [{ id: maria, name: "Maria Santos", job: "Server" }]);
  });
  it("refuses repeated names, and hiding someone who is clocked in", async () => {
    await expect(save(admin, [{ id: maria, name: "jose reyes" }])).rejects.toThrow(/twice/);
    await record(maria, "2580", "in");
    await expect(save(admin, [{ id: maria, name: "Maria Santos", is_active: false }])).rejects.toThrow(/still clocked in/);
  });
});
