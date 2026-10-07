import { format } from 'date-fns';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { COLORS, colorOf } from '../../components/palette';
import { Fold, Header, Toggle } from '../../components/ui';
import { addGroup, deleteGroup, deleteHabit, deleteVacation, resetAll, saveGroup, saveGroupOrder, setArchived } from '../../db/actions';
import { backupStale, downloadBackup, importData } from '../../db/backup';
import type { Settings } from '../../domain/types';
import type { GroupDraft } from '../../domain/groupPlan';
import { isRoutine } from '../../domain/schedule';
import { planAt } from '../../domain/status';
import { calendarAdded, calendarToken, deleteCalendar, feedHttpsUrl, feedUrl, markCalendarAdded } from '../../services/calendar';
import { aiOf, DEFAULT_MODEL, MODEL_CHOICES, suggestGroups, type AgentError } from '../../services/gemini';
import { disablePush, enablePush, pushSupported } from '../../services/push';
import { deleteAccount } from '../../services/sync';
import { useSignedIn } from '../../components/useSignedIn';
import { useStore } from '../../store';
import { AccountSection } from './AccountSection';
import { GroupSuggest } from './GroupSuggest';
import { McpSection } from './McpSection';
import { VacationSheet } from './VacationSheet';

export function SettingsScreen() {
  const { t, i18n } = useTranslation();
  const s = useStore();
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  const [vacSheet, setVacSheet] = useState(false);
  const [colorOpen, setColorOpen] = useState(false);
  const [, setCalTick] = useState(0); // 캘린더에 추가한 표시는 localStorage에 있어 누른 뒤 다시 그린다
  const [keyInput, setKeyInput] = useState('');
  const [groupPlan, setGroupPlan] = useState<GroupDraft[] | null>(null);
  const [groupBusy, setGroupBusy] = useState(false);
  // 그룹 끌어 옮기기 (ADR-0050): 끄는 행은 손가락을 따라가고 나머지는 한 칸씩 미끄러진다. 놓으면 저장
  const [gDrag, setGDrag] = useState<{ id: string; from: number; y0: number; dy: number; h: number } | null>(null);
  const [settle, setSettle] = useState<{ id: string; off: number } | null>(null); // 놓은 뒤 남은 거리만큼 제자리로
  const [pending, setPending] = useState<string[] | null>(null); // 저장이 끝날 때까지 보여 줄 순서
  const shownGroups = pending ? pending.flatMap((id) => s.groups.filter((g) => g.id === id)) : s.groups;
  const gTo = gDrag ? Math.max(0, Math.min(shownGroups.length - 1, gDrag.from + Math.round(gDrag.dy / gDrag.h))) : -1;
  const shiftOf = (i: number, id: string) => {
    if (!gDrag) return settle?.id === id ? settle.off : 0;
    if (id === gDrag.id) return gDrag.dy;
    if (i > gDrag.from && i <= gTo) return -gDrag.h;
    if (i < gDrag.from && i >= gTo) return gDrag.h;
    return 0;
  };
  useEffect(() => {
    if (!settle) return;
    let r = requestAnimationFrame(() => (r = requestAnimationFrame(() => setSettle(null))));
    return () => cancelAnimationFrame(r);
  }, [settle]);
  const dropGroup = async () => {
    if (!gDrag) return;
    const ids = shownGroups.map((g) => g.id).filter((x) => x !== gDrag.id);
    ids.splice(gTo, 0, gDrag.id);
    setSettle({ id: gDrag.id, off: gDrag.dy - (gTo - gDrag.from) * gDrag.h });
    setGDrag(null);
    if (gTo === gDrag.from) return;
    setPending(ids);
    await s.run(() => saveGroupOrder(ids));
    setPending(null);
  };
  const ai = aiOf(s.settings);
  const routines = s.list.filter((hd) => isRoutine(hd) && !hd.habit.archived).map((hd) => hd.habit);

  // AI 그룹 정리 (ADR-0039): 루틴 이름·요일·시각만 보낸다
  const askGroups = async () => {
    if (!ai) return;
    setMsg('');
    setGroupBusy(true);
    try {
      const input = routines.map((h) => {
        const rule = planAt(s.byId.get(h.id)!.plans, s.ctx.today).rule;
        const r = h.reminder;
        return {
          id: h.id,
          name: h.name,
          days: rule.kind === 'weekdays' ? rule.days : ('daily' as const),
          ...(r.enabled && r.mode === 'custom' && r.times[0] ? { time: r.times[0] } : {}),
        };
      });
      setGroupPlan(await suggestGroups(ai, input, i18n.language));
    } catch (e) {
      setMsg(t(`ai.error.${typeof e === 'string' ? (e as AgentError) : 'failed'}`));
    } finally {
      setGroupBusy(false);
    }
  };
  const st = s.settings;
  const set = (p: Partial<Settings>) => s.setSettings(p);

  const doExport = async () => {
    const now = Date.now();
    await downloadBackup(now);
    await set({ lastBackupAt: now });
  };

  const doImport = async (f: File) => {
    if (!confirm(t('settings.importConfirm'))) return;
    try {
      await s.run(async () => importData(JSON.parse(await f.text())));
      setMsg(t('settings.importDone'));
    } catch {
      setMsg(t('settings.importFail'));
    }
  };

  // 2단계 확인. 알림 서버에 남은 예약도 먼저 지운다 (ADR-0036)
  const doReset = async () => {
    if (!confirm(t('settings.resetConfirm1')) || !confirm(t('settings.resetConfirm2'))) return;
    if (st.pushDeviceId) await disablePush(st.pushDeviceId).catch(() => {});
    if (st.calendarToken) await deleteCalendar(st.calendarToken).catch(() => {});
    await s.run(resetAll);
    setMsg(t('settings.resetDone'));
  };

  // 로그인했으면 계정에 저장되므로 백업 파일이 필요 없다 (ADR-0069)
  const account = useSignedIn();
  const stale = !account && backupStale(st.lastBackupAt, s.now);

  const doDeleteAccount = async () => {
    if (!confirm(t('account.deleteConfirm1')) || !confirm(t('account.deleteConfirm2'))) return;
    try {
      await deleteAccount();
      setMsg(t('account.deleted'));
    } catch {
      setMsg(t('account.deleteFail'));
    }
  };

  return (
    <>
      <Header title={t('settings.title')} />
      <main className="content form">
        <AccountSection />

        <h2>{t('settings.general')}</h2>
        <label className="field row">
          <span>{t('settings.nickname')}</span>
          <input
            key={st.nickname ?? ''}
            defaultValue={st.nickname ?? ''}
            maxLength={20}
            placeholder={t('tour.namePlaceholder')}
            onBlur={(e) => {
              const v = e.target.value.trim() || undefined;
              if (v !== st.nickname) set({ nickname: v });
            }}
          />
        </label>
        <label className="field row">
          <span>{t('settings.language')}</span>
          <select value={st.language} onChange={(e) => set({ language: e.target.value as Settings['language'] })}>
            <option value="ko">한국어</option>
            <option value="en">English</option>
          </select>
        </label>
        <label className="field row">
          <span>{t('settings.theme')}</span>
          <select value={st.theme} onChange={(e) => set({ theme: e.target.value as Settings['theme'] })}>
            {(['dark', 'light', 'system'] as const).map((x) => <option key={x} value={x}>{t(`settings.themes.${x}`)}</option>)}
          </select>
        </label>
        {/* 지금 색 하나만, 누르면 팔레트가 뜬다 */}
        <div className="field row">
          <span>{t('settings.accent')}</span>
          <button className="swatch-now" style={{ background: colorOf(st.accentColor) }} onClick={() => setColorOpen(!colorOpen)} aria-expanded={colorOpen} aria-label={t('settings.accent')} />
        </div>
        <Fold open={colorOpen}>
          <div className="swatches pop">
            {Object.entries(COLORS).map(([k, c]) => (
              <button key={k} className={st.accentColor === k ? 'on' : ''} style={{ background: c }} onClick={() => { set({ accentColor: k }); setColorOpen(false); }} aria-label={k} />
            ))}
          </div>
        </Fold>
        <label className="field row">
          <span>{t('settings.dayStartsAt')}</span>
          <input type="time" value={st.dayStartsAt} onChange={(e) => e.target.value && set({ dayStartsAt: e.target.value })} />
        </label>
        <label className="field row">
          <span>{t('settings.weekStartsOn')}</span>
          <select value={st.weekStartsOn} onChange={(e) => set({ weekStartsOn: Number(e.target.value) })}>
            {[0, 1, 2, 3, 4, 5, 6].map((d) => <option key={d} value={d}>{t(`dowLong.${d}`)}</option>)}
          </select>
        </label>

        <button className="btn wide" onClick={() => set({ tutorialDone: false })}>{t('settings.tutorial')}</button>

        {/* AI (ADR-0038). 키는 기기에만, 백업 제외 */}
        <h2>{t('ai.title')}</h2>
        {st.geminiApiKey ? (
          <div className="field row">
            <span>{t('ai.keySaved')}</span>
            <button className="text-btn danger" onClick={() => confirm(t('ai.removeKeyConfirm')) && set({ geminiApiKey: undefined })}>
              {t('ai.removeKey')}
            </button>
          </div>
        ) : (
          <>
            <p className="hint">
              <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">aistudio.google.com/apikey</a>
              {t('ai.step1')}
            </p>
            <form
              className="quick-add"
              onSubmit={(e) => {
                e.preventDefault();
                set({ geminiApiKey: keyInput.trim() });
                setKeyInput('');
              }}
            >
              <input type="password" autoComplete="off" placeholder={t('ai.keyPlaceholder')} value={keyInput} onChange={(e) => setKeyInput(e.target.value)} />
              <button className="btn primary" disabled={!keyInput.trim()}>{t('common.save')}</button>
            </form>
          </>
        )}
        <div className="field">
          <span>{t('ai.model')}</span>
          <div className="segmented">
            {MODEL_CHOICES.map((m) => (
              <button key={m.id} className={(st.aiModel || DEFAULT_MODEL) === m.id ? 'on' : ''} onClick={() => {
                if (m.id === 'gemini-3.1-pro-preview' && st.aiModel !== m.id) alert(t('ai.proWarning'));
                set({ aiModel: m.id === DEFAULT_MODEL ? undefined : m.id });
              }}>
                {t(m.label)}
              </button>
            ))}
          </div>
        </div>
        <p className="hint">{t('ai.privacy')}</p>

        <McpSection />

        <h2>{t('push.title')}</h2>
        {!pushSupported() ? (
          <p className="muted">{t('push.unsupported')}</p>
        ) : (
          <>
            <Toggle
              label={t('push.enable')}
              checked={!!st.pushDeviceId}
              onChange={async (on) => {
                setMsg('');
                try {
                  if (on) await set({ pushDeviceId: await enablePush() });
                  else {
                    if (st.pushDeviceId) await disablePush(st.pushDeviceId);
                    await set({ pushDeviceId: undefined });
                  }
                } catch {
                  setMsg(t('push.denied'));
                }
              }}
            />
            <p className="hint">{t('push.hint')}</p>
          </>
        )}

        <h2>{t('calendar.title')}</h2>
        {st.calendarToken ? (
          <>
            <div className="btn-row">
              {/* 같은 주소도 다시 추가하면 iPhone에 구독이 하나 더 생긴다. 한 번 추가한 뒤에는 묻고 연다 (ADR-0076) */}
              <a
                className={calendarAdded(st.calendarToken) ? 'btn' : 'btn primary'}
                href={feedUrl(st.calendarToken)}
                onClick={(e) => {
                  if (calendarAdded(st.calendarToken!) && !confirm(t('calendar.againConfirm'))) return e.preventDefault();
                  markCalendarAdded(st.calendarToken!);
                  setCalTick((n) => n + 1);
                }}
              >
                {t(calendarAdded(st.calendarToken) ? 'calendar.again' : 'calendar.subscribe')}
              </a>
              <button className="btn" onClick={() => navigator.clipboard?.writeText(feedHttpsUrl(st.calendarToken!)).then(() => setMsg(t('calendar.copied')), () => {})}>
                {t('calendar.copy')}
              </button>
              <button className="text-btn danger" onClick={async () => {
                if (!confirm(t('calendar.offConfirm'))) return;
                await deleteCalendar(st.calendarToken!).catch(() => {});
                await set({ calendarToken: undefined });
              }}>{t('calendar.off')}</button>
            </div>
            <p className="hint">{t('calendar.howTo')}</p>
          </>
        ) : (
          <button className="btn wide" onClick={() => set({ calendarToken: calendarToken() })}>{t('calendar.on')}</button>
        )}
        <p className="hint">{t('calendar.hint')}</p>

        <h2>{t('settings.groups')}</h2>
        {!s.groups.length && <p className="muted">{t('settings.noGroups')}</p>}
        <ul className="stat-list">
          {shownGroups.map((g, i) => (
            <li
              key={g.id}
              className={`group-row${gDrag?.id === g.id ? ' dragging' : ''}${settle ? ' still' : ''}`}
              style={{ transform: `translateY(${shiftOf(i, g.id)}px)` }}
            >
              <span
                className="drag-handle"
                aria-label={t('list.dragHandle', { name: g.name })}
                onPointerDown={(e) => {
                  if (pending) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setGDrag({ id: g.id, from: i, y0: e.clientY, dy: 0, h: e.currentTarget.parentElement!.offsetHeight });
                }}
                onPointerMove={(e) => gDrag?.id === g.id && setGDrag({ ...gDrag, dy: e.clientY - gDrag.y0 })}
                onPointerUp={dropGroup}
                onPointerCancel={() => { setGDrag(null); setSettle(null); }}
              >
                ≡
              </span>
              <button className="group-name" onClick={() => {
                const name = prompt(t('settings.groupName'), g.name)?.trim();
                if (name) s.run(() => saveGroup({ ...g, name }));
              }}>{g.name}</button>
              <span className="inline">
                <button className="text-btn danger" onClick={() => {
                  if (confirm(t('settings.groupDeleteConfirm', { name: g.name }))) s.run(() => deleteGroup(g.id));
                }}>{t('menu.delete')}</button>
              </span>
            </li>
          ))}
        </ul>
        <div className="btn-row">
          <button className="btn primary" onClick={() => {
            const name = prompt(t('settings.groupName'))?.trim();
            if (name) s.run(() => addGroup(name, s.groups.length ? Math.max(...s.groups.map((g) => g.order)) + 1 : 0));
          }}>{t('settings.groupAdd')}</button>
          <button className="btn" data-tour="group-ai" disabled={!ai || routines.length < 2 || groupBusy} onClick={askGroups}>
            {groupBusy ? t('agent.working') : t('groupAi.button')}
          </button>
        </div>
        {!ai && <p className="hint">{t('ai.needKey')}</p>}
        <p className="hint">{t('settings.groupsHint')}</p>

        <h2>{t('settings.vacation')}</h2>
        <p className="hint">{t('settings.vacationHint')}</p>
        <ul className="stat-list">
          {s.vacations.map((v) => (
            <li key={v.id}>
              <span>{v.start} ~ {v.end}</span>
              <button className="text-btn danger" onClick={() => s.run(() => deleteVacation(v.id))}>{t('menu.delete')}</button>
            </li>
          ))}
        </ul>
        {!s.vacations.length && <p className="muted">{t('settings.noVacations')}</p>}
        <button className="btn primary wide" data-tour="vacation-new" onClick={() => setVacSheet(true)}>{t('settings.vacationNew')}</button>

        <h2>{t('settings.archived')}</h2>
        {!s.habits.some((h) => h.archived) && <p className="muted">{t('settings.noArchived')}</p>}
        <ul className="stat-list">
          {s.habits.filter((h) => h.archived).map((h) => (
            <li key={h.id}>
              <span>{h.icon} {h.name}</span>
              <span className="inline">
                <button className="text-btn" onClick={() => s.run(() => setArchived(h.id, false))}>{t('settings.restore')}</button>
                <button className="text-btn danger" onClick={() => {
                  if (confirm(t('menu.deleteConfirm', { name: h.name }))) s.run(() => deleteHabit(h.id));
                }}>{t('menu.delete')}</button>
              </span>
            </li>
          ))}
        </ul>

        <h2>{t('settings.data')}</h2>
        {account ? (
          <p className="hint">{t('settings.accountBackup')}</p>
        ) : (
          <>
            {stale && <p className="warn">{t(st.lastBackupAt ? 'settings.backupWarn' : 'settings.backupNever')}</p>}
            <p className="muted">
              {t('settings.lastBackup')}: {st.lastBackupAt ? format(st.lastBackupAt, 'yyyy-MM-dd HH:mm') : t('settings.never')}
            </p>
            <div className="btn-row">
              <button className="btn" onClick={doExport}>{t('settings.export')}</button>
              <button className="btn" onClick={() => file.current?.click()}>{t('settings.import')}</button>
            </div>
          </>
        )}
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) doImport(f);
        }} />
        {msg && <p className="muted">{msg}</p>}

        {/* 되돌릴 수 없는 동작은 맨 아래 따로 (ADR-0042) */}
        <h2 className="danger-title">{t('settings.danger')}</h2>
        <button className="btn danger wide" onClick={doReset}>{t('settings.reset')}</button>
        {account && <button className="btn danger wide" onClick={doDeleteAccount}>{t('account.delete')}</button>}

      </main>
      {vacSheet && <VacationSheet onClose={() => setVacSheet(false)} />}
      {groupPlan && <GroupSuggest plan={groupPlan} routines={routines} onClose={() => setGroupPlan(null)} />}
    </>
  );
}

