import { useTranslation } from 'react-i18next';
import { Header, SortableList, Toggle } from '../../components/ui';
import { reorder } from '../../db/actions';
import type { ProgressDisplay } from '../../domain/types';
import { useNav } from '../../nav';
import { useStore } from '../../store';

// SPEC 5.6
export function SortScreen() {
  const { t } = useTranslation();
  const s = useStore();
  const nav = useNav();
  return (
    <>
      <Header title={t('sort.title')} onBack={nav.back} />
      <main className="content form">
        <label className="field row">
          <span>{t('sort.progressDisplay')}</span>
          <select value={s.settings.progressDisplay} onChange={(e) => s.setSettings({ progressDisplay: e.target.value as ProgressDisplay })}>
            {(['fill', 'fillPercent', 'off'] as const).map((x) => <option key={x} value={x}>{t(`sort.progress.${x}`)}</option>)}
          </select>
        </label>
        <Toggle label={t('sort.hideCompleted')} checked={s.settings.hideCompleted} onChange={(v) => s.setSettings({ hideCompleted: v })} />
        <Toggle label={t('sort.hideFailed')} checked={s.settings.hideFailed} onChange={(v) => s.setSettings({ hideFailed: v })} />
        <Toggle label={t('sort.hideSkipped')} checked={s.settings.hideSkipped} onChange={(v) => s.setSettings({ hideSkipped: v })} />
        <h2>{t('sort.habits')}</h2>
        <SortableList
          items={s.habits}
          keyOf={(h) => h.id}
          render={(h) => <span className={h.archived ? 'muted' : ''}>{h.icon} {h.name}{h.archived && ` (${t('editor.archived')})`}</span>}
          onReorder={(items) => s.run(() => reorder('habits', items))}
        />
        {s.groups.length > 0 && (
          <>
            <h2>{t('settings.groups')}</h2>
            <SortableList
              items={s.groups}
              keyOf={(g) => g.id}
              render={(g) => <span>{g.name}</span>}
              onReorder={(items) => s.run(() => reorder('groups', items))}
            />
          </>
        )}
      </main>
    </>
  );
}
