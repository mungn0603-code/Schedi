import "npm:fake-indexeddb@6.2.5/auto";
import Dexie from "npm:dexie@4.4.6";
import { addDays, differenceInCalendarDays, endOfMonth, format, getDay, isValid, parseISO, startOfMonth } from "npm:date-fns@4.4.0";
//#region src/domain/sync.ts
var SYNC_TABLES = [
	"habits",
	"plans",
	"logs",
	"dayMarks",
	"groups",
	"vacations",
	"settings",
	"events"
];
var DEVICE_FIELDS = { settings: ["pushDeviceId"] };
var formatHlc = ({ ms, c }, node) => `${String(ms).padStart(13, "0")}-${c.toString(36).padStart(4, "0")}-${node}`;
function parseHlc(s) {
	const [ms, c] = s.split("-");
	return {
		ms: Number(ms),
		c: parseInt(c, 36)
	};
}
function tick(clock, now) {
	return now > clock.ms ? {
		ms: now,
		c: 0
	} : {
		ms: clock.ms,
		c: clock.c + 1
	};
}
function observe(clock, hlc) {
	const r = parseHlc(hlc);
	if (r.ms > clock.ms || r.ms === clock.ms && r.c > clock.c) return r;
	return clock;
}
var keyToId = (key) => Array.isArray(key) ? key.join("|") : String(key);
var idToKey = (tbl, id) => tbl === "dayMarks" ? id.split("|") : id;
var same$1 = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function diffFields(tbl, before, after) {
	const skip = DEVICE_FIELDS[tbl] ?? [];
	const set = {};
	for (const k of /* @__PURE__ */ new Set([...Object.keys(before ?? {}), ...Object.keys(after)])) {
		if (skip.includes(k)) continue;
		const v = after[k] === void 0 ? null : after[k];
		const was = before?.[k] === void 0 ? null : before[k];
		if (before === void 0 ? v !== null : !same$1(v, was)) set[k] = v;
	}
	return Object.keys(set).length ? set : null;
}
var stripNulls = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null));
function localValue(row, pending, current) {
	let v = row.deleted_ts === null ? { ...row.data } : void 0;
	for (const c of pending) if (c.del) v = void 0;
	else if (c.set) v = stripNulls({
		...v,
		...c.set
	});
	if (!v) return void 0;
	for (const k of DEVICE_FIELDS[row.tbl] ?? []) if (current?.[k] !== void 0) v[k] = current[k];
	else delete v[k];
	return v;
}
var KEEP_IF_NEW = { settings: ["geminiApiKey"] };
function unsyncedFields(row, current) {
	if (row.deleted_ts !== null || !current) return null;
	const set = {};
	for (const k of KEEP_IF_NEW[row.tbl] ?? []) if (row.field_ts[k] === void 0 && current[k] !== void 0) set[k] = current[k];
	return Object.keys(set).length ? set : null;
}
function maxHlc(rows) {
	let m = null;
	for (const r of rows) for (const t of [...Object.values(r.field_ts), r.deleted_ts]) if (t && (m === null || t > m)) m = t;
	return m;
}
//#endregion
//#region src/db/sync.ts
var LS = {
	user: "schedi.sync.user",
	clock: "schedi.sync.clock",
	node: "schedi.sync.node",
	seq: "schedi.sync.seq"
};
var mem = /* @__PURE__ */ new Map();
var get = (k) => {
	try {
		return localStorage.getItem(k);
	} catch {
		return mem.get(k) ?? null;
	}
};
var put = (k, v) => {
	if (v === null) mem.delete(k);
	else mem.set(k, v);
	try {
		if (v === null) localStorage.removeItem(k);
		else localStorage.setItem(k, v);
	} catch {}
};
var syncUser = () => get(LS.user);
var setSyncUser = (id) => put(LS.user, id);
function node() {
	let n = get(LS.node);
	if (!n) put(LS.node, n = crypto.randomUUID().slice(0, 8));
	return n;
}
var clock = (() => {
	try {
		return JSON.parse(get(LS.clock) ?? "");
	} catch {
		return {
			ms: 0,
			c: 0
		};
	}
})();
function nextHlc(now = Date.now()) {
	clock = tick(clock, now);
	put(LS.clock, JSON.stringify(clock));
	return formatHlc(clock, node());
}
function seeHlc(hlc) {
	if (!hlc) return;
	clock = observe(clock, hlc);
	put(LS.clock, JSON.stringify(clock));
}
var onChange = () => {};
var REMOTE = "__schedi_remote";
var synced = new Set(SYNC_TABLES);
async function keysOf(t, req) {
	if (req.type === "delete") return req.keys;
	if (req.type === "deleteRange") return (await t.query({
		trans: req.trans,
		query: {
			index: t.schema.primaryKey,
			range: req.range
		},
		values: false
	})).result;
	if (req.keys) return req.keys;
	if (req.values?.length) return req.values.map((v) => t.schema.primaryKey.extractKey(v));
	return req.type === "put" ? req.updates?.keys ?? [] : [];
}
var trackChanges = {
	stack: "dbcore",
	name: "trackChanges",
	level: -10,
	create: (down) => ({
		...down,
		transaction: (stores, mode, opts) => down.transaction(mode === "readwrite" && stores.some((s) => synced.has(s)) && !stores.includes("outbox") ? [...stores, "outbox"] : stores, mode, opts),
		table: (name) => {
			const t = down.table(name);
			if (!synced.has(name)) return t;
			const tbl = name;
			return {
				...t,
				mutate: async (req) => {
					if (!syncUser() || req.trans[REMOTE]) return t.mutate(req);
					const keys = await keysOf(t, req);
					const before = keys.length ? await t.getMany({
						trans: req.trans,
						keys
					}) : [];
					const res = await t.mutate(req);
					const ks = keys.length ? keys : res.results ?? [];
					const after = ks.length ? await t.getMany({
						trans: req.trans,
						keys: ks
					}) : [];
					const changes = [];
					ks.forEach((k, i) => {
						const id = keyToId(k);
						const b = keys.length ? before[i] : void 0;
						if (after[i] === void 0) {
							if (b !== void 0) changes.push({
								tbl,
								id,
								hlc: nextHlc(),
								del: true
							});
						} else {
							const set = diffFields(tbl, b, after[i]);
							if (set) changes.push({
								tbl,
								id,
								hlc: nextHlc(),
								set
							});
						}
					});
					if (changes.length) {
						await down.table("outbox").mutate({
							type: "add",
							trans: req.trans,
							values: changes
						});
						queueMicrotask(onChange);
					}
					return res;
				}
			};
		}
	})
};
async function applyRemote(db, rows) {
	if (!rows.length) return;
	const tables = [...new Set(rows.map((r) => r.tbl))];
	await db.transaction("rw", [...tables, "outbox"], async (tx) => {
		tx.idbtrans[REMOTE] = true;
		const pending = await db.outbox.orderBy("seq").toArray();
		for (const r of rows) {
			const key = idToKey(r.tbl, r.id);
			const cur = await db.table(r.tbl).get(key);
			const v = localValue(r, pending.filter((c) => c.tbl === r.tbl && c.id === r.id), cur);
			const keep = v ? unsyncedFields(r, cur) : null;
			if (v && keep) {
				Object.assign(v, keep);
				await db.outbox.add({
					tbl: r.tbl,
					id: r.id,
					hlc: nextHlc(),
					set: keep
				});
			}
			if (v) await db.table(r.tbl).put(v);
			else if (cur) await db.table(r.tbl).delete(key);
		}
	});
	seeHlc(maxHlc(rows));
}
async function clearLocal(db) {
	await db.transaction("rw", [
		...SYNC_TABLES,
		"timers",
		"outbox"
	], async (tx) => {
		tx.idbtrans[REMOTE] = true;
		for (const t of [
			...SYNC_TABLES,
			"timers",
			"outbox"
		]) await db.table(t).clear();
	});
}
//#endregion
//#region src/db/db.ts
var db = new Dexie("habits");
db.version(1).stores({
	habits: "id, order",
	plans: "id, habitId",
	logs: "id, habitId, timestamp",
	dayMarks: "[habitId+date], habitId",
	groups: "id, order",
	vacations: "id",
	settings: "id",
	achievements: "id, habitId",
	timers: "habitId"
});
db.version(2).stores({ events: "id, ts" });
db.version(3).stores({ achievements: null }).upgrade(async (tx) => {
	const drop = (keys) => (row) => {
		for (const k of keys) delete row[k];
	};
	await tx.table("habits").toCollection().modify(drop([
		"secondaryGroupIds",
		"templateId",
		"fromTodo"
	]));
	await tx.table("groups").toCollection().modify(drop(["notificationsEnabled"]));
	await tx.table("settings").toCollection().modify(drop([
		"statsSectionOrder",
		"progressDisplay",
		"recommendPrefs"
	]));
});
db.version(4).stores({ chats: "id, ts" });
db.version(5).stores({ chats: null });
db.version(6).stores({ outbox: "++seq" });
db.use(trackChanges);
var DEFAULT_SETTINGS = {
	language: navigator.language.startsWith("ko") ? "ko" : "en",
	theme: "dark",
	accentColor: "orange",
	dayStartsAt: "04:00",
	weekStartsOn: 1,
	hideCompleted: false,
	hideFailed: false,
	hideSkipped: false,
	sortMode: "doneLast",
	collapseDoneGroups: false,
	todoHideCompleted: false,
	todoHideFailed: false,
	todoHideSkipped: false,
	rowChart: "none"
};
var uid = () => crypto.randomUUID();
//#endregion
//#region src/domain/date.ts
var FMT = "yyyy-MM-dd";
var toMinutes = (hhmm) => {
	const [h, m] = hhmm.split(":").map(Number);
	return h * 60 + m;
};
function logicalDate(ts, dayStartsAt) {
	const d = new Date(ts);
	if (d.getHours() * 60 + d.getMinutes() < toMinutes(dayStartsAt)) d.setDate(d.getDate() - 1);
	return format(d, FMT);
}
function timestampFor(date, dayStartsAt, today, now) {
	if (date === today) return now;
	const d = parseISO(date);
	d.setMinutes(toMinutes(dayStartsAt) + 720);
	return d.getTime();
}
var daysUntil = (from, to) => differenceInCalendarDays(parseISO(to), parseISO(from));
var addDays$1 = (date, n) => format(addDays(parseISO(date), n), FMT);
var dayOfWeek = (date) => getDay(parseISO(date));
var dayOfMonth = (date) => Number(date.slice(8, 10));
function periodOf(date, interval, weekStartsOn) {
	if (interval === "day") return {
		start: date,
		end: date
	};
	if (interval === "week") {
		const start = addDays$1(date, -((dayOfWeek(date) - weekStartsOn + 7) % 7));
		return {
			start,
			end: addDays$1(start, 6)
		};
	}
	const d = parseISO(date);
	return {
		start: format(startOfMonth(d), FMT),
		end: format(endOfMonth(d), FMT)
	};
}
function* eachDay(start, end) {
	for (let d = start; d <= end; d = addDays$1(d, 1)) yield d;
}
//#endregion
//#region src/db/load.ts
async function loadData() {
	const [habits, plans, logs, dayMarks, groups, vacations, timers, events, s] = await Promise.all([
		db.habits.orderBy("order").toArray(),
		db.plans.toArray(),
		db.logs.orderBy("timestamp").toArray(),
		db.dayMarks.toArray(),
		db.groups.orderBy("order").toArray(),
		db.vacations.toArray(),
		db.timers.toArray(),
		db.events.orderBy("ts").toArray(),
		db.settings.get("app")
	]);
	return {
		habits,
		plans,
		logs,
		dayMarks,
		groups,
		vacations,
		timers,
		events,
		settings: {
			...DEFAULT_SETTINGS,
			...s
		}
	};
}
function indexData(d) {
	const byId = /* @__PURE__ */ new Map();
	for (const habit of d.habits) byId.set(habit.id, {
		habit,
		plans: [],
		logs: [],
		marks: []
	});
	for (const p of d.plans) byId.get(p.habitId)?.plans.push(p);
	for (const l of d.logs) byId.get(l.habitId)?.logs.push(l);
	for (const m of d.dayMarks) byId.get(m.habitId)?.marks.push(m);
	return byId;
}
var makeCtx = (s, now) => ({
	dayStartsAt: s.dayStartsAt,
	weekStartsOn: s.weekStartsOn,
	today: logicalDate(now, s.dayStartsAt)
});
//#endregion
//#region src/domain/status.ts
function planAt(plans, date) {
	const sorted = [...plans].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
	let p = sorted[0];
	for (const q of sorted) if (q.effectiveFrom <= date) p = q;
	return p;
}
function ruleIncludes(rule, date) {
	if (rule.kind === "daily") return true;
	if (rule.kind === "weekdays") return rule.days.includes(dayOfWeek(date));
	return rule.days.includes(dayOfMonth(date));
}
function scheduled(habit, plans, date) {
	if (date < habit.startsOn || habit.endsOn && date > habit.endsOn) return false;
	return ruleIncludes(planAt(plans, date).rule, date);
}
var isDue = (hd, date) => !hd.habit.archived && scheduled(hd.habit, hd.plans, date);
var onVacation = (vacations, habitId, date) => vacations.some((v) => v.start <= date && date <= v.end && (v.habitIds === "all" || v.habitIds.includes(habitId)));
var sumsCache = /* @__PURE__ */ new WeakMap();
function sumsByDate(hd, dayStartsAt) {
	const c = sumsCache.get(hd.logs);
	if (c?.dayStartsAt === dayStartsAt) return c.m;
	const m = /* @__PURE__ */ new Map();
	sumsCache.set(hd.logs, {
		dayStartsAt,
		m
	});
	for (const l of hd.logs) {
		const d = logicalDate(l.timestamp, dayStartsAt);
		m.set(d, (m.get(d) ?? 0) + l.value);
	}
	return m;
}
function spanOf(hd, date, plan, weekStartsOn) {
	const h = hd.habit;
	return h.type === "todo" ? {
		start: h.startsOn,
		end: h.endsOn ?? h.startsOn
	} : periodOf(date, plan.goal.interval, weekStartsOn);
}
function statusOf(hd, vacations, ctx, p, sums) {
	const todo = hd.habit.type === "todo";
	let sum = 0;
	if (todo) for (const v of sums.values()) sum += v;
	else for (const d of eachDay(p.start, p.end)) sum += sums.get(d) ?? 0;
	const mk = (status) => ({
		...p,
		sum,
		status
	});
	if (p.dueDays.every((d) => onVacation(vacations, hd.habit.id, d))) return mk("skipped");
	const marks = todo ? hd.marks : hd.marks.filter((m) => p.start <= m.date && m.date <= p.end);
	if (marks.some((m) => m.mark === "skipped")) return mk("skipped");
	if (marks.some((m) => m.mark === "failed")) return mk("failed");
	const goal = p.plan.goal.value;
	const ended = p.end < ctx.today;
	if (hd.habit.type === "bad") return mk(sum >= goal ? "missed" : ended ? "completed" : "pending");
	return mk(sum >= goal ? "completed" : ended ? "missed" : "pending");
}
function periods(hd, vacations, ctx, until = ctx.today) {
	if (!hd.plans.length) return [];
	const map = /* @__PURE__ */ new Map();
	const last = hd.habit.endsOn && hd.habit.endsOn < until ? hd.habit.endsOn : until;
	for (const d of eachDay(hd.habit.startsOn, last)) {
		if (!scheduled(hd.habit, hd.plans, d)) continue;
		const plan = planAt(hd.plans, d);
		const { start, end } = spanOf(hd, d, plan, ctx.weekStartsOn);
		const p = map.get(start);
		if (p) p.dueDays.push(d);
		else map.set(start, {
			start,
			end,
			plan,
			dueDays: [d]
		});
	}
	const sums = sumsByDate(hd, ctx.dayStartsAt);
	return [...map.values()].map((p) => statusOf(hd, vacations, ctx, p, sums));
}
function periodAt(hd, vacations, ctx, date) {
	if (!hd.plans.length || !scheduled(hd.habit, hd.plans, date)) return null;
	const plan = planAt(hd.plans, date);
	const { start, end } = spanOf(hd, date, plan, ctx.weekStartsOn);
	return statusOf(hd, vacations, ctx, {
		start,
		end,
		plan,
		dueDays: [...eachDay(start, end)].filter((d) => scheduled(hd.habit, hd.plans, d))
	}, sumsByDate(hd, ctx.dayStartsAt));
}
function streak(ps) {
	let n = 0;
	for (let i = ps.length - 1; i >= 0; i--) {
		const s = ps[i].status;
		if (s === "skipped" || s === "pending") continue;
		if (s !== "completed") break;
		n++;
	}
	return n;
}
function successRate(ps) {
	const c = ps.filter((p) => p.status === "completed").length;
	const m = ps.filter((p) => p.status === "missed" || p.status === "failed").length;
	return c + m ? c / (c + m) : null;
}
var lastLogDate = (hd, dayStartsAt) => {
	const l = hd.logs.at(-1);
	return l ? logicalDate(l.timestamp, dayStartsAt) : null;
};
//#endregion
//#region src/domain/steps.ts
var OPEN = "· ";
var DONE = "✓ ";
var MAX_MEMO$1 = 1e3;
var MAX_STEPS = 6;
var MAX_STEP = 40;
var memoLines = (memo) => memo.split("\n").map((l) => l.startsWith(OPEN) ? {
	text: l.slice(2),
	step: true,
	done: false
} : l.startsWith(DONE) ? {
	text: l.slice(2),
	step: true,
	done: true
} : {
	text: l,
	step: false,
	done: false
});
var toggleStep = (memo, i) => memo.split("\n").map((l, j) => j !== i ? l : l.startsWith(OPEN) ? DONE + l.slice(2) : l.startsWith(DONE) ? OPEN + l.slice(2) : l).join("\n");
function cleanSteps(raw, memo = "") {
	if (!Array.isArray(raw)) return null;
	const seen = new Set(memoLines(memo).filter((l) => l.step).map((l) => l.text));
	const out = [];
	for (const x of raw) {
		if (typeof x !== "string") continue;
		const s = x.replace(/\s+/g, " ").replace(/^(?:[·✓•\-*]|\d+[.)])\s*/, "").trim().slice(0, MAX_STEP);
		if (!s || seen.has(s)) continue;
		seen.add(s);
		out.push(s);
		if (out.length === MAX_STEPS) break;
	}
	return out.length ? out : null;
}
function appendSteps(memo, steps) {
	let out = memo.trimEnd();
	for (const s of steps) {
		const next = out ? `${out}\n${OPEN}${s}` : OPEN + s;
		if (next.length > 1e3) break;
		out = next;
	}
	return out;
}
//#endregion
//#region src/db/actions.ts
var addLog = (habitId, timestamp, value, note) => db.logs.add({
	id: uid(),
	habitId,
	timestamp,
	value,
	...note ? { note } : {}
});
var deleteLogs = (ids) => db.logs.bulkDelete(ids);
async function setMark(habitId, date, mark, note) {
	if (mark) await db.dayMarks.put({
		habitId,
		date,
		mark,
		...note ? { note } : {}
	});
	else await db.dayMarks.delete([habitId, date]);
}
var same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
async function saveHabit(habit, rule, goal, today) {
	await db.transaction("rw", db.habits, db.plans, async () => {
		await db.habits.put(habit);
		const plans = await db.plans.where("habitId").equals(habit.id).toArray();
		let from = habit.startsOn;
		if (plans.length) {
			if (today > from) from = today;
			const cur = planAt(plans, from);
			if (same(cur.rule, rule) && same(cur.goal, goal)) return;
			await db.plans.bulkDelete(plans.filter((p) => p.effectiveFrom >= from).map((p) => p.id));
		}
		await db.plans.add({
			id: uid(),
			habitId: habit.id,
			effectiveFrom: from,
			rule,
			goal
		});
	});
}
async function duplicateHabit(id, suffix) {
	const h = await db.habits.get(id);
	if (!h) return;
	const copy = {
		...h,
		id: uid(),
		name: `${h.name} ${suffix}`,
		order: h.order + .5,
		createdAt: Date.now()
	};
	const plans = await db.plans.where("habitId").equals(id).toArray();
	await db.transaction("rw", db.habits, db.plans, async () => {
		await db.habits.add(copy);
		await db.plans.bulkAdd(plans.map((p) => ({
			...p,
			id: uid(),
			habitId: copy.id
		})));
	});
	await renumber();
}
async function deleteHabit(id) {
	await db.transaction("rw", [
		db.habits,
		db.plans,
		db.logs,
		db.dayMarks,
		db.timers
	], async () => {
		await db.habits.delete(id);
		for (const t of [
			db.plans,
			db.logs,
			db.dayMarks
		]) await t.where("habitId").equals(id).delete();
		await db.timers.delete(id);
	});
}
async function applyChange(hd, change, today) {
	if (change.due) return postponeTodo(hd.habit.id, change.due);
	const plan = planAt(hd.plans, today);
	const rule = change.days ? change.days.length === 7 ? { kind: "daily" } : {
		kind: "weekdays",
		days: change.days
	} : plan.rule;
	const goal = change.goal ? {
		...plan.goal,
		value: change.goal
	} : plan.goal;
	await saveHabit(change.time ? {
		...hd.habit,
		reminder: {
			enabled: true,
			mode: "custom",
			times: [change.time]
		}
	} : hd.habit, rule, goal, today);
}
var setMemo = (id, memo) => db.habits.update(id, { memo: memo.trim() || void 0 });
function dueTo(h, endsOn) {
	if ((h.endsOn ?? h.startsOn) === h.startsOn) h.startsOn = endsOn;
	h.endsOn = endsOn;
}
var postponeTodo = (id, endsOn) => db.habits.where(":id").equals(id).modify((h) => dueTo(h, endsOn));
var editTodo = (id, p) => db.habits.where(":id").equals(id).modify((h) => {
	if (p.name) h.name = p.name;
	if (p.date) dueTo(h, p.date);
	if (p.start) h.startsOn = p.start;
	if (p.time === null) {
		delete h.dueTime;
		delete h.meeting;
	} else if (p.time) h.dueTime = p.time;
	if (p.meeting !== void 0 && p.time !== null) {
		if (p.meeting) h.meeting = true;
		else delete h.meeting;
	}
});
var addVacation = (start, end) => db.vacations.add({
	id: uid(),
	start,
	end,
	habitIds: "all"
});
var deleteVacation = (id) => db.vacations.delete(id);
var setArchived = (id, archived) => db.habits.update(id, { archived });
async function renumber() {
	const hs = await db.habits.orderBy("order").toArray();
	await db.habits.bulkPut(hs.map((h, i) => ({
		...h,
		order: i
	})));
}
async function addTodos(list, order, now, today) {
	for (const [i, { name, date, start, days, until, time, meeting, routine, memo }] of list.entries()) {
		const rep = !!days?.length;
		await saveHabit({
			id: uid(),
			name,
			...memo ? { memo } : {},
			icon: rep ? routine ? "🔁" : "📅" : "📝",
			color: rep && routine ? "green" : "blue",
			...rep ? {
				type: "good",
				startsOn: start ?? today,
				...until ? { endsOn: until } : {},
				...routine ? {} : { inSchedule: true }
			} : {
				type: "todo",
				startsOn: start ?? date,
				endsOn: date,
				...time ? { dueTime: time } : {},
				...meeting ? { meeting } : {}
			},
			streakEnabled: rep && !!routine,
			excludeFromDailyProgress: false,
			reminder: rep && time ? {
				enabled: true,
				mode: "custom",
				times: [time]
			} : {
				enabled: false,
				mode: "auto",
				times: []
			},
			order: order + i,
			archived: false,
			createdAt: now
		}, rep && days.length < 7 ? {
			kind: "weekdays",
			days
		} : { kind: "daily" }, {
			value: 1,
			unit: "check",
			interval: "day"
		}, today);
	}
}
//#endregion
//#region src/db/runCard.ts
async function runCard(card, d, now, copySuffix) {
	const { byId, ctx, vacations } = d;
	const today = ctx.today;
	if (card.kind === "todos") {
		const orders = d.list.map((hd) => hd.habit.order);
		return addTodos(card.items, orders.length ? Math.max(...orders) + 1 : 0, now, today);
	}
	if (card.kind === "complete") {
		for (const { id } of card.items) {
			const hd = byId.get(id);
			if (!hd) continue;
			const p = periodAt(hd, vacations, ctx, hd.habit.type === "todo" ? hd.habit.startsOn : today);
			if (p && p.status !== "completed") await addLog(id, timestampFor(today, ctx.dayStartsAt, today, now), p.plan.goal.value - p.sum);
		}
		return;
	}
	const memo = "id" in card ? byId.get(card.id)?.habit.memo ?? "" : "";
	const ts = "date" in card ? timestampFor(card.date, ctx.dayStartsAt, today, now) : now;
	switch (card.kind) {
		case "postpone": return postponeTodo(card.id, card.date);
		case "steps": return setMemo(card.id, appendSteps(memo, card.steps));
		case "vacation": return addVacation(card.start, card.end);
		case "deleteVacation": return deleteVacation(card.id);
		case "skip": return setMark(card.id, card.date, "skipped", card.note);
		case "unskip": return setMark(card.id, card.date, null);
		case "undo": {
			const hd = byId.get(card.id);
			if (!hd) return;
			await deleteLogs((hd.habit.type === "todo" ? hd.logs : hd.logs.filter((l) => logicalDate(l.timestamp, ctx.dayStartsAt) === card.date)).map((l) => l.id));
			return setMark(card.id, card.date, null);
		}
		case "log": return addLog(card.id, ts, card.value);
		case "edit": return editTodo(card.id, card.patch);
		case "memo": return setMemo(card.id, `${memo}\n${card.text}`.trim());
		case "step": return setMemo(card.id, toggleStep(memo, card.index));
		case "delete": return deleteHabit(card.id);
		case "duplicate": return duplicateHabit(card.id, copySuffix);
		case "archive": return setArchived(card.id, card.archived);
		case "routine": {
			const hd = byId.get(card.id);
			return hd && applyChange(hd, card.change, today);
		}
	}
}
//#endregion
//#region src/domain/schedule.ts
var isRoutine = (hd) => hd.habit.type !== "todo" && !hd.habit.inSchedule;
//#endregion
//#region src/domain/stats.ts
var UPCOMING_DAYS = 14;
function todoSummary(list, vacations, ctx, from) {
	const { today } = ctx;
	const done = [];
	const missed = [];
	const upcoming = [];
	const sort = (st, x) => st === "completed" ? done.push(x) : st === "missed" || st === "failed" ? missed.push(x) : void 0;
	for (const hd of list) {
		const h = hd.habit;
		if (h.archived) continue;
		if (h.type === "todo") {
			const p = periodAt(hd, vacations, ctx, h.startsOn);
			if (!p || p.status === "skipped") continue;
			const end = h.endsOn ?? h.startsOn;
			if (p.status === "pending") upcoming.push({
				hd,
				period: p,
				end
			});
			else if (p.status === "completed") {
				const d = lastLogDate(hd, ctx.dayStartsAt) ?? end;
				if (d >= from && d <= today) done.push({
					hd,
					period: p,
					end,
					doneOn: d
				});
			} else if (end >= from) missed.push({
				hd,
				period: p,
				end
			});
		} else if (h.inSchedule) {
			for (const p of periods(hd, vacations, ctx)) if (p.end >= from && p.end <= today) sort(p.status, {
				hd,
				period: p,
				end: p.end,
				doneOn: p.end
			});
			for (let i = 0, d = today; i < UPCOMING_DAYS; i++, d = addDays$1(d, 1)) {
				const p = isDue(hd, d) ? periodAt(hd, vacations, ctx, d) : null;
				if (p?.status === "pending") {
					upcoming.push({
						hd,
						period: p,
						end: d
					});
					break;
				}
			}
		}
	}
	done.sort((a, b) => b.doneOn.localeCompare(a.doneOn));
	missed.sort((a, b) => b.end.localeCompare(a.end));
	upcoming.sort((a, b) => a.end.localeCompare(b.end));
	return {
		done,
		missed,
		upcoming
	};
}
//#endregion
//#region src/domain/recap.ts
var MAX_OVERDUE = 10;
var weekKey = (ctx) => periodOf(ctx.today, "week", ctx.weekStartsOn).start;
function weekRecap(list, vacations, ctx) {
	const start = addDays$1(weekKey(ctx), -7);
	const end = ctx.today;
	const inWeek = (d) => start <= d && d <= end;
	const habits = list.filter((hd) => isRoutine(hd) && !hd.habit.archived && hd.plans.length).flatMap((hd) => {
		const ps = periods(hd, vacations, ctx, end).filter((p) => p.dueDays.some(inWeek));
		if (!ps.length) return [];
		const done = ps.filter((p) => p.status === "completed").length;
		const total = done + ps.filter((p) => p.status === "missed" || p.status === "failed").length;
		const skips = hd.marks.filter((m) => m.mark === "skipped" && inWeek(m.date));
		const skipsByDow = [
			0,
			0,
			0,
			0,
			0,
			0,
			0
		];
		for (const m of skips) skipsByDow[dayOfWeek(m.date)]++;
		const plan = planAt(hd.plans, end);
		const r = hd.habit.reminder;
		return [{
			id: hd.habit.id,
			name: hd.habit.name,
			rule: plan.rule,
			...r.enabled && r.mode === "custom" && r.times[0] ? { time: r.times[0] } : {},
			goal: plan.goal.value,
			unit: plan.goal.unit,
			done,
			total,
			rate: total ? done / total : null,
			skipsByDow,
			notes: skips.flatMap((m) => m.note ? [m.note] : [])
		}];
	});
	const td = todoSummary(list, vacations, ctx, start);
	return {
		start,
		end,
		habits,
		todos: {
			done: td.done.length,
			missed: td.missed.length,
			upcoming: td.upcoming.length
		},
		overdue: td.missed.filter((x) => x.hd.habit.type === "todo").slice(0, MAX_OVERDUE).map((x) => ({
			id: x.hd.habit.id,
			name: x.hd.habit.name,
			end: x.end
		}))
	};
}
var KO_DAYS = "일월화수목금토";
var EN_DAYS = [
	"sunday",
	"monday",
	"tuesday",
	"wednesday",
	"thursday",
	"friday",
	"saturday"
];
var word = (body) => new RegExp(`(^|\\s)(?:${body})(?:까지|에는|에|엔)?(?=\\s|$)`, "i");
word("(오늘|today|내일|tomorrow|모레)"), word(`다음\\s?주\\s?([${KO_DAYS}])요일`), word(`([${KO_DAYS}])요일`), word(`(${EN_DAYS.join("|")})`), word("(\\d{1,2})월\\s?(\\d{1,2})일"), word("(\\d{1,2})/(\\d{1,2})");
word("(매일|날마다|every\\s?day|daily)");
new RegExp(`(^|\\s)매주\\s?([${KO_DAYS}]+)(?:요일)?(?:마다)?(?=\\s|$)`);
word("(?:(오전|오후|새벽|저녁|밤)\\s?)?(\\d{1,2})시(?:\\s?(반|\\d{1,2}분))?");
var ISO = /^\d{4}-\d{2}-\d{2}$/;
var realDate = (d) => isValid(parseISO(d)) && format(parseISO(d), "yyyy-MM-dd") === d;
var MAX_NAME$1 = 80;
var MAX_MEMO = 600;
var TIME$1 = /^([01]\d|2[0-3]):[0-5]\d$/;
var str = (v) => typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
function memoOf(x, label) {
	const summary = str(x?.summary);
	const details = Array.isArray(x?.details) ? x.details.map((d) => str(d).replace(/^[·•\-*]\s*/, "")).filter(Boolean) : [];
	const text = [summary && (label ? `${label}: ${summary}` : summary), ...details.map((d) => `· ${d}`)].filter(Boolean).join("\n");
	return text ? { memo: text.slice(0, MAX_MEMO) } : {};
}
function cleanTodos(raw, fallback, summaryLabel = "") {
	if (!Array.isArray(raw)) return [];
	const seen = /* @__PURE__ */ new Set();
	const out = [];
	for (const x of raw.slice(0, 50)) {
		const name = typeof x?.name === "string" ? x.name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME$1) : "";
		const ok = (v) => typeof v === "string" && ISO.test(v) && realDate(v);
		const d = ok(x?.date) ? x.date : fallback;
		const days = Array.isArray(x?.days) ? [...new Set(x.days.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort() : [];
		const key = `${days.length ? days.join("") : d}|${name.toLowerCase()}`;
		if (!name || seen.has(key)) continue;
		seen.add(key);
		const memo = memoOf(x, summaryLabel);
		const time = typeof x?.time === "string" && TIME$1.test(x.time) ? x.time : void 0;
		if (!days.length) {
			out.push({
				name,
				date: d,
				...ok(x?.start) && x.start < d ? { start: x.start } : {},
				...time ? { time } : {},
				...time && x?.meeting === true ? { meeting: true } : {},
				...memo
			});
			continue;
		}
		const start = ok(x?.start) ? x.start : void 0;
		const until = ok(x?.until) && (!start || x.until >= start) ? x.until : void 0;
		out.push({
			name,
			date: until ?? fallback,
			days,
			...start ? { start } : {},
			...until ? { until } : {},
			...time ? { time } : {},
			...x?.routine === true ? { routine: true } : {},
			...memo
		});
	}
	return out.sort((a, b) => a.date.localeCompare(b.date));
}
//#endregion
//#region src/domain/vacationDraft.ts
var MAX_DAYS = 366;
var isDate = (x) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) && isValid(parseISO(x)) && parseISO(x).getDate() === Number(x.slice(8));
function cleanVacation(raw) {
	if (!raw || typeof raw !== "object") return null;
	const { start, end } = raw;
	if (!isDate(start) || !isDate(end)) return null;
	const n = daysUntil(start, end);
	return n >= 0 && n < MAX_DAYS ? {
		start,
		end
	} : null;
}
//#endregion
//#region src/domain/agent.ts
var MAX_RANGE = 31;
var MAX_NAME = 80;
var MAX_VALUE = 1e4;
var TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
var MAX_ITEMS = 60;
var isIso = (v) => typeof v === "string" && cleanVacation({
	start: v,
	end: v
}) !== null;
function scheduleView({ list, vacations, ctx }, start, end) {
	if (end < start) [start, end] = [end, start];
	if (daysUntil(start, end) >= MAX_RANGE) end = addDays$1(start, 30);
	const items = [];
	for (const hd of list) {
		const h = hd.habit;
		if (h.archived) continue;
		if (h.type === "todo") {
			const due = h.endsOn ?? h.startsOn;
			const p = periodAt(hd, vacations, ctx, h.startsOn);
			if (!p) continue;
			if (!(due < start && start <= ctx.today && p.status === "missed") && (due < start || due > end)) continue;
			items.push({
				id: h.id,
				name: h.name,
				date: due,
				dday: daysUntil(ctx.today, due),
				...h.dueTime ? {
					time: h.dueTime,
					meeting: !!h.meeting
				} : {},
				status: p.status
			});
		} else if (h.inSchedule) {
			const time = h.reminder.enabled ? h.reminder.times[0] : void 0;
			for (const d of eachDay(start, end)) {
				if (!isDue(hd, d)) continue;
				items.push({
					id: h.id,
					name: h.name,
					date: d,
					...time ? { time } : {},
					recurring: true,
					status: periodAt(hd, vacations, ctx, d)?.status
				});
			}
		}
	}
	items.sort((a, b) => `${a.date}${a.time ?? ""}`.localeCompare(`${b.date}${b.time ?? ""}`));
	return {
		today: ctx.today,
		start,
		end,
		items: items.slice(0, MAX_ITEMS)
	};
}
function routinesView({ list, vacations, ctx }) {
	return {
		today: ctx.today,
		routines: list.filter((hd) => isRoutine(hd) && !hd.habit.archived && hd.plans.length).map((hd) => {
			const plan = planAt(hd.plans, ctx.today);
			const p = periodAt(hd, vacations, ctx, ctx.today);
			const ps = periods(hd, vacations, ctx);
			const rate = successRate(ps);
			const r = hd.habit.reminder;
			return {
				id: hd.habit.id,
				name: hd.habit.name,
				days: plan.rule.kind === "daily" ? "daily" : plan.rule.days,
				...plan.rule.kind === "monthDays" ? { monthDays: true } : {},
				...r.enabled && r.times[0] ? { time: r.times[0] } : {},
				goal: `${plan.goal.value} ${plan.goal.unit}/${plan.goal.interval}`,
				today: p ? {
					status: p.status,
					done: p.sum
				} : "not scheduled",
				streak: streak(ps),
				...rate === null ? {} : { rate: Math.round(rate * 100) }
			};
		}),
		archived: list.filter((hd) => hd.habit.archived).map((hd) => ({
			id: hd.habit.id,
			name: hd.habit.name
		}))
	};
}
function recapView(d) {
	const r = weekRecap(d.list, d.vacations, d.ctx);
	return {
		...r,
		habits: r.habits.map(({ notes: _notes, ...h }) => h)
	};
}
function toCard(name, args, d, summaryLabel) {
	const today = d.ctx.today;
	const habit = (id) => typeof id === "string" ? d.byId.get(id)?.habit : void 0;
	switch (name) {
		case "add_todos": {
			const items = cleanTodos(args.todos, today, summaryLabel);
			return items.length ? {
				kind: "todos",
				items
			} : { error: "no valid todos" };
		}
		case "complete": {
			const items = (Array.isArray(args.ids) ? [...new Set(args.ids)] : []).flatMap((id) => {
				const h = habit(id);
				return h && !h.archived && h.type !== "bad" ? [{
					id: h.id,
					name: h.name
				}] : [];
			});
			return items.length ? {
				kind: "complete",
				items
			} : { error: "unknown ids. call get_schedule or get_routines first" };
		}
		case "postpone": {
			const h = habit(args.id);
			if (!h || h.type !== "todo") return { error: "unknown todo id. call get_schedule first" };
			if (!isIso(args.date) || args.date < today) return { error: "date must be YYYY-MM-DD, today or later" };
			return {
				kind: "postpone",
				id: h.id,
				name: h.name,
				date: args.date
			};
		}
		case "break_down": {
			const h = habit(args.id);
			if (!h) return { error: "unknown id. call get_schedule first" };
			const steps = cleanSteps(args.steps, h.memo ?? "");
			return steps ? {
				kind: "steps",
				id: h.id,
				name: h.name,
				steps
			} : { error: "no new steps" };
		}
		case "add_vacation": {
			const v = cleanVacation(args);
			return v ? {
				kind: "vacation",
				...v
			} : { error: "invalid dates" };
		}
		case "delete_vacation": {
			const v = d.vacations.find((x) => x.id === args.id);
			return v ? {
				kind: "deleteVacation",
				id: v.id,
				start: v.start,
				end: v.end
			} : { error: "unknown vacation id. call get_vacations first" };
		}
	}
	const hd = typeof args.id === "string" ? d.byId.get(args.id) : void 0;
	if (!hd) return { error: "unknown id. find it in [지금 기록] or call get_schedule / get_routines first" };
	const h = hd.habit;
	const one = {
		id: h.id,
		name: h.name
	};
	const date = args.date === void 0 ? today : isIso(args.date) && args.date <= today ? args.date : null;
	const str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
	switch (name) {
		case "skip":
		case "unskip":
		case "undo": {
			if (!date) return { error: "date must be YYYY-MM-DD, today or earlier" };
			if (name !== "skip") return {
				kind: name,
				...one,
				date
			};
			const note = str(args.note, MAX_NAME);
			return {
				kind: "skip",
				...one,
				date,
				...note ? { note } : {}
			};
		}
		case "log_value": {
			if (!date) return { error: "date must be YYYY-MM-DD, today or earlier" };
			if (planAt(hd.plans, date).goal.unit === "check") return { error: "check-type item. use complete instead" };
			const value = args.value;
			return typeof value === "number" && value > 0 && value <= MAX_VALUE ? {
				kind: "log",
				...one,
				date,
				value: Math.round(value * 100) / 100
			} : { error: "value must be a positive number" };
		}
		case "edit": {
			const patch = {};
			const nm = str(args.name, MAX_NAME);
			if (nm && nm !== h.name) patch.name = nm;
			if (h.type === "todo") {
				if (isIso(args.date)) patch.date = args.date;
				if (isIso(args.start)) patch.start = args.start;
				const end = patch.date ?? h.endsOn ?? h.startsOn;
				if ((patch.start ?? h.startsOn) > end) patch.start = end;
				if (args.time === "" || args.time === null) patch.time = null;
				else if (typeof args.time === "string" && TIME.test(args.time)) patch.time = args.time;
				if (typeof args.meeting === "boolean" && (patch.time ?? h.dueTime)) patch.meeting = args.meeting;
			}
			return Object.keys(patch).length ? {
				kind: "edit",
				...one,
				patch
			} : { error: "nothing to change. routines: only name here, use change_routine for days/time/goal" };
		}
		case "add_memo": {
			const text = str(args.text, MAX_MEMO$1);
			if (!text) return { error: "empty text" };
			return `${h.memo ?? ""}\n${text}`.trim().length > 1e3 ? { error: "memo is full" } : {
				kind: "memo",
				...one,
				text
			};
		}
		case "check_step": {
			const want = str(args.step, MAX_NAME);
			const lines = memoLines(h.memo ?? "").map((l, index) => ({
				...l,
				index
			})).filter((l) => l.step);
			const hit = lines.filter((l) => l.text === want);
			const near = hit.length ? hit : want ? lines.filter((l) => l.text.includes(want) || want.includes(l.text)) : [];
			if (near.length !== 1) return { error: near.length ? "several steps match. ask which one" : "no matching step" };
			return {
				kind: "step",
				...one,
				step: near[0].text,
				index: near[0].index
			};
		}
		case "delete":
		case "duplicate": return {
			kind: name,
			...one
		};
		case "archive": return {
			kind: "archive",
			...one,
			archived: args.archived !== false
		};
		case "change_routine": {
			if (h.type === "todo") return { error: "one-time todo. use edit or postpone" };
			const plan = planAt(hd.plans, today);
			const change = {};
			if (Array.isArray(args.days)) {
				const days = [...new Set(args.days.filter((x) => Number.isInteger(x) && x >= 0 && x <= 6))].sort();
				if (days.length) change.days = days;
			}
			if (typeof args.time === "string" && TIME.test(args.time)) change.time = args.time;
			if (plan.goal.unit !== "check" && Number.isInteger(args.goal) && args.goal >= 1 && args.goal <= 1e3 && args.goal !== plan.goal.value) change.goal = args.goal;
			return Object.keys(change).length ? {
				kind: "routine",
				...one,
				change
			} : { error: "nothing valid to change" };
		}
	}
	return { error: `unknown function ${name}` };
}
function resolveCall(fc, d, summaryLabel) {
	const name = typeof fc.name === "string" ? fc.name : "";
	const args = fc.args && typeof fc.args === "object" ? fc.args : {};
	const base = {
		name,
		...typeof fc.id === "string" ? { id: fc.id } : {}
	};
	if (name === "get_schedule") {
		const start = isIso(args.start) ? args.start : d.ctx.today;
		return {
			...base,
			result: scheduleView(d, start, isIso(args.end) ? args.end : start)
		};
	}
	if (name === "get_routines") return {
		...base,
		result: routinesView(d)
	};
	if (name === "get_recap") return {
		...base,
		result: recapView(d)
	};
	if (name === "get_vacations") return {
		...base,
		result: {
			today: d.ctx.today,
			vacations: d.vacations.map(({ id, name, start, end }) => ({
				id,
				...name ? { name } : {},
				start,
				end
			}))
		}
	};
	const card = toCard(name, args, d, summaryLabel);
	return "error" in card ? {
		...base,
		result: card
	} : {
		...base,
		card
	};
}
//#endregion
//#region src/i18n/en.json
var menu$1 = {
	"note": "Add note",
	"enterValue": "Enter value",
	"duplicate": "Duplicate",
	"copySuffix": "(copy)",
	"skip": "Skip",
	"unskip": "Unskip",
	"skipHint": "Skip only for unavoidable reasons like illness. If you leave it, the day counts as failed once it ends.",
	"edit": "Edit",
	"delete": "Delete",
	"deleteConfirm": "Delete '{{name}}' and all its records?",
	"complete": "Complete",
	"resetDay": "Reset",
	"resetHistory": "Clear history",
	"resetHistoryConfirm": "Clear all records for '{{name}}'? The habit itself is kept.",
	"archive": "Archive",
	"stats": "Statistics",
	"more": "More",
	"skipNote": "Reason for skipping (optional)"
};
var agent$1 = {
	"noKey": "Without a key, only to-dos are organized by on-device rules (lines/commas, today·tomorrow·weekdays·10/3).",
	"placeholder": "Tell me what to do",
	"summaryLabel": "Summary",
	"working": "Organizing…",
	"none": "No to-dos found.",
	"added": "Added {{count}} to-dos.",
	"error": {
		"key": "Invalid API key. Organized with rules instead.",
		"network": "No internet connection. Organized with rules instead.",
		"quota": "Free quota exceeded. Try again later. Organized with rules instead.",
		"busy": "The AI server is busy. Try again shortly. Organized with rules instead.",
		"failed": "AI organizing failed. Organized with rules instead."
	},
	"routine": "Routine",
	"recurring": "Recurring",
	"name": "Schedi AI",
	"greet": "What should I do?",
	"example": "e.g. Add dentist tomorrow 3pm, move the report to Friday, skip workout today",
	"greet_name": "What should I do, {{name}}?",
	"send": "Prepare tasks",
	"thinking": "Preparing tasks…",
	"fail": {
		"key": "Invalid API key. Check Settings → AI.",
		"network": "No internet connection.",
		"quota": "Free quota exceeded. Try again later.",
		"busy": "The AI server is busy. Try again shortly.",
		"failed": "Couldn't get an answer. Try again."
	},
	"card": {
		"cancel": "Cancel",
		"complete": "Mark done: {{names}}",
		"postpone": "Move {{name}} due date to {{date}}",
		"steps": "Add steps to {{name}} notes",
		"vacation": "Add break {{range}} (routines skipped)",
		"deleteVacation": "Delete break {{range}}",
		"skip": "Skip {{name}} on {{date}}",
		"unskip": "Unskip {{name}} on {{date}}",
		"undo": "Clear {{name}} record on {{date}} (undo done)",
		"log": "Log {{value}} for {{name}} on {{date}}",
		"edit": "Edit {{name}}",
		"memo": "Add to {{name}} notes: {{text}}",
		"step": "Toggle step in {{name}}: {{step}}",
		"delete": "Delete {{name}} (records too, cannot be undone)",
		"duplicate": "Duplicate {{name}}",
		"archive": "Archive {{name}} (hidden, records kept)",
		"unarchive": "Unarchive {{name}}",
		"routine": "Change routine {{name}} (from today)"
	},
	"field": {
		"name": "Name → {{v}}",
		"start": "Start → {{v}}",
		"date": "Due → {{v}}",
		"time": "Time → {{v}}",
		"noTime": "Remove time",
		"meeting": "Starts at that time",
		"deadline": "Due by that time",
		"goal": "Goal → {{v}}"
	},
	"run": "Approve and run ({{count}})",
	"ran": "Ran {{count}}."
};
//#endregion
//#region src/i18n/ko.json
var menu = {
	"note": "메모 추가",
	"enterValue": "값 입력",
	"duplicate": "복제",
	"copySuffix": "(복사본)",
	"skip": "건너뛰기",
	"unskip": "건너뛰지 않기",
	"skipHint": "건너뛰기는 아픔 등 불가피한 사정에만 쓰세요. 그냥 두면 하루가 지난 뒤 실패로 남습니다.",
	"edit": "편집",
	"delete": "삭제",
	"deleteConfirm": "'{{name}}'과 모든 기록을 삭제할까요?",
	"complete": "완료",
	"resetDay": "초기화",
	"resetHistory": "기록 초기화",
	"resetHistoryConfirm": "'{{name}}'의 모든 기록을 지울까요? 습관 설정은 남습니다.",
	"archive": "보관",
	"stats": "통계",
	"more": "더 보기",
	"skipNote": "건너뛰는 사유 (선택, 비워 둬도 됩니다)"
};
var agent = {
	"noKey": "키가 없으면 기기 안 규칙으로 할 일만 정리합니다 (줄바꿈·쉼표 구분, 오늘·내일·요일·10/3 인식).",
	"placeholder": "할 일을 지시하세요",
	"summaryLabel": "요약",
	"working": "정리하는 중…",
	"none": "찾은 할 일이 없습니다.",
	"added": "할 일 {{count}}개를 추가했습니다.",
	"error": {
		"key": "API 키가 올바르지 않습니다. 규칙으로 대신 정리했습니다.",
		"network": "인터넷에 연결할 수 없습니다. 규칙으로 대신 정리했습니다.",
		"quota": "무료 사용량을 넘었습니다. 잠시 후 다시 시도하세요. 규칙으로 대신 정리했습니다.",
		"busy": "AI 서버가 붐빕니다. 잠시 후 다시 시도하세요. 규칙으로 대신 정리했습니다.",
		"failed": "AI 정리에 실패했습니다. 규칙으로 대신 정리했습니다."
	},
	"routine": "루틴",
	"recurring": "반복 일정",
	"name": "스케디 AI",
	"greet": "무엇을 할까요?",
	"example": "예) 내일 오후 3시 치과 추가하고, 보고서는 금요일로 미루고, 운동은 오늘 건너뛰기",
	"greet_name": "{{name}}님, 무엇을 할까요?",
	"send": "작업 만들기",
	"thinking": "작업을 정리하는 중…",
	"fail": {
		"key": "API 키가 올바르지 않습니다. 설정 → AI에서 확인하세요.",
		"network": "인터넷에 연결할 수 없습니다.",
		"quota": "무료 사용량을 넘었습니다. 잠시 후 다시 시도하세요.",
		"busy": "AI 서버가 붐빕니다. 잠시 후 다시 시도하세요.",
		"failed": "답을 받지 못했습니다. 다시 시도하세요."
	},
	"card": {
		"cancel": "취소",
		"complete": "완료로 체크: {{names}}",
		"postpone": "{{name}} 마감을 {{date}}로 미루기",
		"steps": "{{name}} 메모에 단계 추가",
		"vacation": "휴가 {{range}} 추가 (그 기간 루틴은 건너뜀)",
		"deleteVacation": "휴가 {{range}} 삭제",
		"skip": "{{name}} {{date}} 건너뛰기",
		"unskip": "{{name}} {{date}} 건너뛰지 않기",
		"undo": "{{name}} {{date}} 기록 지우기 (완료 취소)",
		"log": "{{name}} {{date}}에 {{value}} 기록",
		"edit": "{{name}} 고치기",
		"memo": "{{name}} 메모에 덧붙이기: {{text}}",
		"step": "{{name}} 단계 체크 바꾸기: {{step}}",
		"delete": "{{name}} 삭제 (기록도 함께 지워지고 되돌릴 수 없음)",
		"duplicate": "{{name}} 복제",
		"archive": "{{name}} 보관 (목록에서 숨김, 기록은 남음)",
		"unarchive": "{{name}} 보관 풀기",
		"routine": "{{name}} 루틴 바꾸기 (오늘부터)"
	},
	"field": {
		"name": "이름 → {{v}}",
		"start": "시작일 → {{v}}",
		"date": "마감일 → {{v}}",
		"time": "시각 → {{v}}",
		"noTime": "시각 빼기",
		"meeting": "그 시각에 시작하는 약속",
		"deadline": "그 시각까지 끝낼 마감",
		"goal": "목표 → {{v}}"
	},
	"run": "승인하고 실행 ({{count}})",
	"ran": "{{count}}개 실행했습니다."
};
var SCHEMA = {
	type: "object",
	properties: { todos: {
		type: "array",
		items: {
			type: "object",
			properties: {
				name: {
					type: "string",
					description: "짧은 할 일 이름. 날짜 표현과 \"~해야 해\" 같은 말끝은 뺀다"
				},
				date: {
					type: "string",
					description: "마감일 YYYY-MM-DD"
				},
				start: {
					type: "string",
					description: "시작일 YYYY-MM-DD. \"~부터 ~까지\"처럼 시작 시점을 분명히 말했을 때만"
				},
				days: {
					type: "array",
					items: { type: "integer" },
					description: "반복 요일 (0=일, 1=월 … 6=토). 매일이면 0~6 전부. 반복이 아니면 넣지 않는다"
				},
				until: {
					type: "string",
					description: "반복 종료일 YYYY-MM-DD. \"~까지\"가 있을 때만"
				},
				time: {
					type: "string",
					description: "시각 HH:MM (24시간). 반복이면 시작 시각, 한 번이면 약속 시각 또는 마감 시각. 시각이 있을 때만"
				},
				meeting: {
					type: "boolean",
					description: "반복이 아니고 time이 있을 때: 그 시각에 시작하는 약속·미팅·수업이면 true, \"~까지\" 끝내야 하는 마감이면 false"
				},
				summary: {
					type: "string",
					description: "한 문장 요약. 세부 내용이 없으면 넣지 않는다"
				},
				details: {
					type: "array",
					items: { type: "string" },
					description: "원문 세부 정보를 한 줄에 하나씩 빠짐없이. 날짜가 있는 줄을 먼저 날짜순으로. 없으면 넣지 않는다"
				},
				routine: {
					type: "boolean",
					description: "반복일 때: 스스로 하려는 습관·다짐이면 true, 수업·교육·출근처럼 정해진 주기 일정이면 false"
				}
			},
			required: ["name", "date"]
		}
	} },
	required: ["todos"]
};
function calendar(today, weekStartsOn) {
	const week = periodOf(today, "week", weekStartsOn);
	const next = {
		start: addDays$1(week.start, 7),
		end: addDays$1(week.end, 7)
	};
	const days = [...eachDay(week.start, addDays$1(week.end, 14))].map((d) => `${d} ${format(parseISO(d), "EEE")}`);
	return [`이번 주: ${week.start} ~ ${week.end}. 다음 주: ${next.start} ~ ${next.end}.`, `달력: ${days.join(", ")}`].join("\n");
}
var todoRules = (fallback) => [
	`- "다음 주 X요일"은 반드시 다음 주 범위 안의 X요일. 날짜는 위 달력에서 고른다.`,
	`- 이름은 입력한 언어 그대로, 짧은 명사형으로 정돈한다 (예: "내일 은행 가야 해" → "은행 가기").`,
	`- date는 마감일(그날까지 할 일, 또는 그날 하는 일). 날짜 표현(내일, 금요일까지, 다음 주 화요일, 3일 뒤, 10/3 등)은 오늘 기준 실제 날짜로 바꾼다. 요일만 있으면 오늘 포함 가장 가까운 그 요일.`,
	`- start는 "10/7부터 10/9까지"처럼 시작 시점을 분명히 말했을 때만 넣는다. "금요일까지", "10/9에"처럼 날짜가 하나면 start를 넣지 않는다 (오늘을 시작일로 넣지 않는다).`,
	`- 날짜가 없으면 ${fallback}.`,
	`- "매일", "매주 화, 목", "토요일마다"처럼 반복하는 일이면 days에 요일 번호를 넣고 이름에서 반복 표현은 뺀다. "~까지"는 until, 시작 시점은 start, 시각은 time(시작 시각). date에는 until(없으면 오늘)을 넣는다.`,
	`- 반복이면 routine을 판단한다. 운동·물 마시기·일찍 자기처럼 스스로 하려는 습관이나 다짐이면 true, 수업·교육·강의·출근처럼 밖에서 정해진 주기 일정이면 false.`,
	`- 반복이 아닌 일에 시각이 있으면 time에 넣고 meeting을 판단한다. "3시 미팅", "저녁 7시 약속"처럼 그 시각에 시작하는 일이면 true, "6시까지 제출"처럼 그때까지 끝내야 하면 false.`,
	`- "7~10시"처럼 오전·오후가 없는 시각은 일의 성격으로 판단한다 (예: 퇴근 후 교육은 19:00).`,
	`- name은 행에 보일 짧은 제목. summary는 그 일의 한 문장 요약. details에는 원문의 세부 정보(날짜별 할 일, 시간, 장소, 준비물, 누구와, 하기로 한 것)를 요약하지 말고 한 줄에 하나씩 빠짐없이 적는다. 제목만으로 충분하면 summary와 details를 넣지 않는다.`,
	`- summary·details 안의 날짜는 실제 날짜로 바꿔 "M/D(요일)" 형식으로 쓴다 (예: 10/7(수), 10/7(수) 18:00, 10/7(수) 19:00–21:00, 10/7(수) ~ 10/9(금)). 요일은 입력한 언어로. 올해가 아니면 연도를 앞에 붙인다 (예: 2027/1/5(화)).`,
	`- 할 일이 아닌 말(감정, 인사)은 빼고, 같은 일은 한 번만.`
];
var ID = {
	type: "string",
	description: "get_schedule·get_routines 결과의 id"
};
var DATE = {
	type: "string",
	description: "YYYY-MM-DD"
};
var NONE = {
	type: "object",
	properties: {}
};
var TOOLS = [{ functionDeclarations: [
	{
		name: "get_schedule",
		description: "기간 안의 일정(한 번짜리 할 일·주기 일정)과 상태를 본다. 시작이 오늘 이하이면 못 끝낸 지난 할 일도 온다. 최대 31일",
		parameters: {
			type: "object",
			properties: {
				start: DATE,
				end: DATE
			},
			required: ["start", "end"]
		}
	},
	{
		name: "get_routines",
		description: "루틴 목록: 요일, 시각, 목표, 오늘 상태, 연속 횟수, 달성률(%)",
		parameters: NONE
	},
	{
		name: "get_recap",
		description: "지난주 시작일부터 오늘까지의 회고 숫자: 루틴별 달성, 요일별 건너뜀, 일정 완료·놓침·남음, 놓친 할 일",
		parameters: NONE
	},
	{
		name: "add_todos",
		description: "할 일·주기 일정·루틴(체크형)을 추가한다. 사용자가 확인 카드에서 눌러야 저장된다",
		parameters: {
			type: "object",
			properties: { todos: SCHEMA.properties.todos },
			required: ["todos"]
		}
	},
	{
		name: "complete",
		description: "할 일이나 오늘 루틴을 완료로 체크한다. 사용자 확인 후 저장",
		parameters: {
			type: "object",
			properties: { ids: {
				type: "array",
				items: ID
			} },
			required: ["ids"]
		}
	},
	{
		name: "postpone",
		description: "한 번짜리 할 일의 마감일을 옮긴다. 사용자 확인 후 저장",
		parameters: {
			type: "object",
			properties: {
				id: ID,
				date: {
					...DATE,
					description: "새 마감일 YYYY-MM-DD (오늘 이후)"
				}
			},
			required: ["id", "date"]
		}
	},
	{
		name: "break_down",
		description: "일정 하나를 바로 시작할 수 있는 작은 단계 3~6개로 나눠 메모에 붙인다. 사용자 확인 후 저장",
		parameters: {
			type: "object",
			properties: {
				id: ID,
				steps: {
					type: "array",
					items: { type: "string" },
					description: "하는 순서대로, 한 단계는 20자 안팎. 번호·글머리표 없이"
				}
			},
			required: ["id", "steps"]
		}
	},
	{
		name: "add_vacation",
		description: "쉬는 기간(휴가·여행·방학)을 추가한다. 그 기간 루틴은 건너뜀으로 처리된다. 사용자 확인 후 저장",
		parameters: {
			type: "object",
			properties: {
				start: DATE,
				end: {
					...DATE,
					description: "마지막 날 YYYY-MM-DD (포함)"
				}
			},
			required: ["start", "end"]
		}
	},
	{
		name: "get_vacations",
		description: "등록된 휴가 목록(id, 시작, 끝)",
		parameters: NONE
	},
	{
		name: "delete_vacation",
		description: "휴가 하나를 지운다. 사용자 확인 후 저장",
		parameters: {
			type: "object",
			properties: { id: {
				type: "string",
				description: "get_vacations 결과의 id"
			} },
			required: ["id"]
		}
	},
	{
		name: "skip",
		description: "아픔 등 사정으로 그날 루틴·일정을 건너뛴다(실패로 치지 않음). 사용자 확인 후 저장",
		parameters: {
			type: "object",
			properties: {
				id: ID,
				date: {
					...DATE,
					description: "YYYY-MM-DD. 없으면 오늘. 앞날은 안 됨"
				},
				note: {
					type: "string",
					description: "건너뛴 사유. 말했을 때만"
				}
			},
			required: ["id"]
		}
	},
	{
		name: "unskip",
		description: "건너뛰기를 취소한다. 사용자 확인 후 저장",
		parameters: {
			type: "object",
			properties: {
				id: ID,
				date: {
					...DATE,
					description: "YYYY-MM-DD. 없으면 오늘"
				}
			},
			required: ["id"]
		}
	},
	{
		name: "undo",
		description: "완료를 취소한다: 그날 기록과 건너뛰기 표시를 지운다(할 일은 기록 전부). 사용자 확인 후 저장",
		parameters: {
			type: "object",
			properties: {
				id: ID,
				date: {
					...DATE,
					description: "YYYY-MM-DD. 없으면 오늘"
				}
			},
			required: ["id"]
		}
	},
	{
		name: "log_value",
		description: "횟수·분 같은 양을 기록에 더한다(예: 물 3잔, 독서 20분). 체크형은 complete를 쓴다. 사용자 확인 후 저장",
		parameters: {
			type: "object",
			properties: {
				id: ID,
				value: {
					type: "number",
					description: "더할 양. 목표 단위로"
				},
				date: {
					...DATE,
					description: "YYYY-MM-DD. 없으면 오늘"
				}
			},
			required: ["id", "value"]
		}
	},
	{
		name: "edit",
		description: "이름을 바꾼다. 한 번짜리 할 일은 마감일·시작일·시각·미팅 여부도. 루틴 요일·시각·목표는 change_routine. 바꿀 값만 넣는다. 사용자 확인 후 저장",
		parameters: {
			type: "object",
			properties: {
				id: ID,
				name: { type: "string" },
				date: {
					...DATE,
					description: "새 마감일 YYYY-MM-DD"
				},
				start: {
					...DATE,
					description: "새 시작일 YYYY-MM-DD"
				},
				time: {
					type: "string",
					description: "새 시각 HH:MM. 빈 문자열이면 시각 빼기"
				},
				meeting: {
					type: "boolean",
					description: "그 시각에 시작하는 약속이면 true, 그때까지 끝낼 마감이면 false"
				}
			},
			required: ["id"]
		}
	},
	{
		name: "add_memo",
		description: "메모 끝에 한 줄을 덧붙인다(메모 내용은 볼 수 없다). 사용자 확인 후 저장",
		parameters: {
			type: "object",
			properties: {
				id: ID,
				text: { type: "string" }
			},
			required: ["id", "text"]
		}
	},
	{
		name: "check_step",
		description: "메모 안 단계의 체크를 켜거나 끈다. 사용자가 말한 단계 이름을 그대로 넣으면 앱이 찾는다. 사용자 확인 후 저장",
		parameters: {
			type: "object",
			properties: {
				id: ID,
				step: {
					type: "string",
					description: "단계 이름"
				}
			},
			required: ["id", "step"]
		}
	},
	{
		name: "delete",
		description: "일정·루틴을 기록째 지운다. 되돌릴 수 없다. 사용자 확인 후 저장",
		parameters: {
			type: "object",
			properties: { id: ID },
			required: ["id"]
		}
	},
	{
		name: "archive",
		description: "목록에서 숨긴다(기록은 남음). archived false면 보관을 푼다(get_routines의 archived 목록 id). 사용자 확인 후 저장",
		parameters: {
			type: "object",
			properties: {
				id: ID,
				archived: { type: "boolean" }
			},
			required: ["id"]
		}
	},
	{
		name: "duplicate",
		description: "일정·루틴을 복제한다. 사용자 확인 후 저장",
		parameters: {
			type: "object",
			properties: { id: ID },
			required: ["id"]
		}
	},
	{
		name: "change_routine",
		description: "반복 항목의 요일·알림 시각·하루 목표를 오늘부터 바꾼다(지난 기록 판정은 그대로). 바꿀 값만 넣는다. 사용자 확인 후 저장",
		parameters: {
			type: "object",
			properties: {
				id: ID,
				days: {
					type: "array",
					items: { type: "integer" },
					description: "새 요일 전체 (0=일 … 6=토). 매일이면 0~6"
				},
				time: {
					type: "string",
					description: "새 알림 시각 HH:MM"
				},
				goal: {
					type: "integer",
					description: "새 하루 목표값 (체크형은 바꿀 수 없음)"
				}
			},
			required: ["id"]
		}
	}
] }];
//#endregion
//#region src/server/mcpCore.ts
var noCard = (s) => s.replace(/\.? ?사용자(가 확인 카드에서 눌러야 저장된다| 확인 후 저장)/, "");
var TOOL_DEFS = TOOLS[0].functionDeclarations.map((d) => ({
	name: d.name,
	description: noCard(d.description),
	inputSchema: d.parameters
}));
var INSTRUCTIONS = [
	"Schedi는 일정·루틴 관리 앱이다. 도구 결과의 today(사용자 시간대의 오늘)와 calendar(이번 주·다음 주와 날짜별 요일)를 기준으로 날짜를 계산한다. 아직 결과가 없으면 get_schedule부터 부른다.",
	"먼저 get_schedule·get_routines로 id를 찾은 뒤 바꾸는 도구를 부른다. 바꾸는 도구는 부르면 바로 저장된다.",
	"add_todos 규칙:",
	...todoRules("today")
].join("\n");
var queue = Promise.resolve();
var serial = (fn) => {
	const p = queue.then(fn, fn);
	queue = p.catch(() => {});
	return p;
};
function shiftMs(ts, tz) {
	const p = new Intl.DateTimeFormat("en-US", {
		timeZone: tz,
		hourCycle: "h23",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit"
	}).formatToParts(new Date(ts));
	const g = (t) => Number(p.find((x) => x.type === t).value);
	return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - Math.floor(ts / 1e3) * 1e3 + new Date(ts).getTimezoneOffset() * 6e4;
}
var moveLogs = (rows, f) => rows.map((r) => r.tbl === "logs" && typeof r.data.timestamp === "number" ? {
	...r,
	data: {
		...r.data,
		timestamp: f(r.data.timestamp)
	}
} : r);
function callTool(userId, rows, name, args, realNow) {
	return serial(async () => {
		setSyncUser(null);
		await clearLocal(db);
		try {
			const tz = rows.find((r) => r.tbl === "settings")?.data.timeZone ?? "Asia/Seoul";
			const there = (ts) => ts + shiftMs(ts, tz);
			const back = (ts) => ts - shiftMs(ts - shiftMs(ts, tz), tz);
			const now = there(realNow);
			await applyRemote(db, moveLogs(rows, there));
			const d = await loadData();
			const byId = indexData(d);
			const data = {
				list: [...byId.values()],
				vacations: d.vacations,
				ctx: makeCtx(d.settings, now),
				byId
			};
			const cal = calendar(data.ctx.today, data.ctx.weekStartsOn);
			const t = d.settings.language === "en" ? {
				agent: agent$1,
				menu: menu$1
			} : {
				agent,
				menu
			};
			const call = resolveCall({
				name,
				args,
				id: "1"
			}, data, t.agent.summaryLabel);
			if (!call.card) return {
				result: {
					today: data.ctx.today,
					calendar: cal,
					...wrap(call.result)
				},
				changes: []
			};
			setSyncUser(userId);
			await runCard(call.card, data, now, t.menu.copySuffix);
			const changes = (await db.outbox.orderBy("seq").toArray()).map(({ seq: _, ...c }) => c.tbl === "logs" && typeof c.set?.timestamp === "number" ? {
				...c,
				set: {
					...c.set,
					timestamp: back(c.set.timestamp)
				}
			} : c);
			return {
				result: {
					today: data.ctx.today,
					saved: call.card
				},
				changes
			};
		} finally {
			setSyncUser(null);
			await clearLocal(db);
		}
	});
}
var wrap = (r) => r && typeof r === "object" && !Array.isArray(r) ? r : { result: r };
async function selfTest() {
	const plan = (habitId) => ({
		id: `p-${habitId}`,
		habitId,
		effectiveFrom: "2026-06-01",
		rule: { kind: "daily" },
		goal: {
			value: 1,
			unit: "check",
			interval: "day"
		}
	});
	const habit = (id, o) => ({
		id,
		name: id,
		icon: "",
		color: "",
		type: "good",
		startsOn: "2026-06-01",
		streakEnabled: true,
		excludeFromDailyProgress: false,
		reminder: {
			enabled: false,
			mode: "custom",
			times: []
		},
		order: 0,
		archived: false,
		createdAt: 0,
		...o
	});
	const row = (tbl, id, data) => ({
		tbl,
		id,
		data,
		field_ts: { id: "0000000000001-0000-a" },
		deleted_ts: null,
		seq: 1
	});
	const rows = [
		row("habits", "todo", habit("todo", {
			type: "todo",
			endsOn: "2026-06-12"
		})),
		row("habits", "run", habit("run", { name: "달리기" })),
		row("plans", "p-todo", plan("todo")),
		row("plans", "p-run", plan("run")),
		row("logs", "l1", {
			id: "l1",
			habitId: "run",
			timestamp: Date.UTC(2026, 5, 8, 23, 0),
			value: 1
		}),
		row("settings", "app", {
			id: "app",
			dayStartsAt: "04:00",
			weekStartsOn: 1,
			language: "ko",
			timeZone: "Asia/Seoul"
		})
	];
	const now = Date.UTC(2026, 5, 10, 1, 0);
	const out = [];
	for (const [name, args] of [
		["get_schedule", {
			start: "2026-06-10",
			end: "2026-06-12"
		}],
		["get_routines", {}],
		["complete", { ids: ["todo", "run"] }],
		["add_todos", { todos: [{
			name: "치과",
			date: "2026-06-11",
			time: "15:00",
			meeting: true
		}] }],
		["postpone", {
			id: "todo",
			date: "2026-06-01"
		}]
	]) {
		const r = await callTool("selftest", rows, name, args, now);
		out.push({
			name,
			result: r.result,
			changes: r.changes.map(({ hlc: _, ...c }) => c)
		});
	}
	return JSON.parse(JSON.stringify(out).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "uuid"));
}
//#endregion
export { INSTRUCTIONS, TOOL_DEFS, callTool, selfTest, shiftMs };
