import { describeDate, getReminderDate, LUNAR_MONTHS, nextOccurrence, parseLocalDate } from '../shared/calendar';
import { useState, type FormEvent } from 'react';
import { isReminded } from '../shared/receipts';
import type { CalendarStatus, ImportantEvent, Person, ReminderReceipts, Tone } from '../shared/types';
import { dayOptions, draftProblem, hasDate, monthOptions, normalizeReminder, titleForKind, UNSET, withCalendar, withMonth } from './event-form';
import { Icon } from './icons';
import { Avatar, dateText, errorMessage, Modal } from './ui';

/** A new day starts without a date: defaulting to today saved wrong dates and showed a reminder that had "already passed". */
export const newEvent = (): ImportantEvent => ({
  id: crypto.randomUUID(), title: '生日', kind: 'birthday', calendar: 'solar', month: UNSET, day: UNSET,
  isLeapMonth: false, leapMonthPolicy: 'regular', leapDayPolicy: 'feb28', reminder: { enabled: true, channel: 'system', daysBefore: 7, time: '09:00' },
});

export const inCalendar = (event: ImportantEvent) => event.reminder.enabled && event.reminder.channel === 'calendar';

const tones: { value: Tone; name: string }[] = [{ value: 'sage', name: '鼠尾草绿' }, { value: 'rose', name: '蔷薇粉' }, { value: 'sand', name: '暖沙色' }, { value: 'blue', name: '雾蓝色' }, { value: 'lavender', name: '浅紫色' }];

function ReminderPreview({ event, receipts, onOverride }: {event: ImportantEvent; receipts?: ReminderReceipts; onOverride: (date?: string) => void}) {
  const now = new Date();
  if (!hasDate(event)) return <p className="field-help">选好月和日后，这里会显示下次提醒时间。</p>;
  try {
    const occurrence = nextOccurrence(event, now);
    if (!occurrence) return <p className="field-help">支持范围内没有下一次日期。</p>;
    const trigger = getReminderDate(event, occurrence);
    const label = (date: Date) => `${dateText(date, date.getFullYear() !== now.getFullYear())} ${date.toTimeString().slice(0, 5)}`;
    const overridden = event.sameDayOverrideDate === occurrence.date;
    // A calendar rings on its own; only this app's notifications are limited to one per year.
    const sent = (candidate: ImportantEvent, day = occurrence) => event.reminder.channel === 'system' && isReminded(candidate, day, receipts);
    const reminded = sent(event);
    if (trigger > now && !reminded) return <div className="date-rules"><p>下次提醒　{label(trigger)}</p>{overridden && <button type="button" className="text-button" onClick={() => onOverride()}>取消本次当天提醒</button>}</div>;
    let following = occurrence;
    let nextTime: Date | undefined;
    while (!nextTime) {
      const after = parseLocalDate(following.date);
      after.setDate(after.getDate() + 1);
      const later = nextOccurrence(event, after);
      if (!later) break;
      following = later;
      const time = getReminderDate(event, later);
      if (time > now && !sent(event, later)) nextTime = time;
    }
    const sameDayEvent = {...event, sameDayOverrideDate: occurrence.date};
    const sameDay = getReminderDate(sameDayEvent, occurrence);
    return <div className="date-rules"><p>{reminded ? '这次的提醒已经发出，改时间也不会再发。' : `本次提醒时间已过（${label(trigger)}）。`}</p>{nextTime && <p>下次提醒　{label(nextTime)}</p>}
      {sameDay > now && !sent(sameDayEvent) && <button type="button" className="text-button" onClick={() => onOverride(occurrence.date)}>{reminded ? `当天 ${event.reminder.time} 再提醒一次` : `仅这次改为当天 ${event.reminder.time} 提醒`}</button>}</div>;
  } catch { return <p className="field-help">请填写有效日期和时间后查看下次提醒。</p>; }
}

export function PersonEditor({ person, eventId, receipts, calendar, preview = false, onClose, onSave, onDelete }: { person: Person | null; eventId?: string; receipts?: Record<string, ReminderReceipts>; calendar?: CalendarStatus; preview?: boolean; onClose: () => void; onSave: (person: Person) => Promise<void>; onDelete: (personId: string) => Promise<void> }) {
  const [draft, setDraft] = useState<Person>(() => person ? structuredClone(person) : { id: crypto.randomUUID(), name: '', relationship: '', notes: '', tone: 'sage', events: [newEvent()] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [openEvent, setOpenEvent] = useState<string | undefined>(eventId ?? draft.events[0]?.id);
  const [customReminderIds, setCustomReminderIds] = useState(() => new Set(draft.events.filter(event => ![0, 7, 15].includes(event.reminder.daysBefore)).map(event => event.id)));
  const [removal, setRemoval] = useState<{ kind: 'person' } | { kind: 'event'; id: string } | null>(null);
  const [original] = useState(() => JSON.stringify(draft));
  const [discard, setDiscard] = useState(false);
  function closeEditor() {
    if (discard) setDiscard(false);
    else if (removal) setRemoval(null);
    else if (!preview && JSON.stringify(draft) !== original) setDiscard(true);
    else onClose();
  }
  const update = (patch: Partial<Person>) => setDraft(current => ({ ...current, ...patch }));
  const eventUpdate = (id: string, patch: Partial<ImportantEvent>) => setDraft(current => ({ ...current, events: current.events.map(event => event.id === id ? { ...event, ...patch } : event) }));
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || preview) return;
    const problem = draftProblem(draft);
    if (problem) { setError(problem.message); if (problem.eventId) setOpenEvent(problem.eventId); return; }
    setBusy(true); setError('');
    try { await onSave({ ...draft, name: draft.name.trim(), relationship: draft.relationship.trim(), events: draft.events.map(item => normalizeReminder({ ...item, title: item.title.trim() })) }); }
    catch (failure) { setError(errorMessage(failure)); setBusy(false); }
  };
  const connected = !!calendar && calendar.state !== 'off';
  /** Days already saved as calendar days: these are the ones standing in the 「岁岁」 calendar. */
  const written = (id?: string) => connected && !!person?.events.some(event => (!id || event.id === id) && inCalendar(event));
  const removing = removal?.kind === 'event' ? draft.events.filter(event => event.id === removal.id) : draft.events;
  const removalNote = [written(removal?.kind === 'event' ? removal.id : undefined) && (calendar?.state === 'ok' ? removal?.kind === 'event' ? '保存后，「岁岁」日历里这个日子今天及以后的日程会一起删掉，过去的保留。' : '「岁岁」日历里 TA 今天及以后的日程会一起删掉，过去的保留。' : '岁岁现在改不了日历，里面的旧日程可能还会提醒，等能更新日历了才会删掉。'), removing.some(event => event.calendarExport) && '以前用文件导入日历的日程不会自动删除，请在「日历」里自己删。'].filter(Boolean).join('');
  const removeEvent = (id: string) => { const remaining = draft.events.filter(event => event.id !== id); update({ events: remaining }); setOpenEvent(remaining[0]?.id); setRemoval(null); };
  const confirmRemoval = async () => {
    if (!removal || busy) return;
    if (removal.kind === 'event') { removeEvent(removal.id); return; }
    setBusy(true); setError('');
    try { await onDelete(draft.id); } catch (failure) { setError(errorMessage(failure)); setBusy(false); }
  };
  return <Modal title={discard ? '放弃未保存的修改？' : removal ? '确认移除' : person ? '亲友资料' : '添加亲友'} className="drawer-backdrop" onClose={closeEditor} busy={busy} footer={preview ? <button className="button secondary" onClick={onClose}>关闭示例</button> : discard ? <><button className="button secondary" onClick={() => setDiscard(false)}>继续编辑</button><button className="button danger" onClick={onClose}>放弃修改</button></> : removal ? <><button className="button quiet" onClick={() => setRemoval(null)} disabled={busy}>保留资料</button><button className="button danger" onClick={() => void confirmRemoval()} disabled={busy}>{busy ? '正在移除…' : removal.kind === 'person' ? '移除这位亲友' : '从草稿移除日子'}</button></> : <><div>{person ? <button className="remove-person-button" disabled={busy} onClick={() => { setError(''); setRemoval({ kind: 'person' }); }}>移除这位亲友</button> : <span className="footer-hint"><Icon name="shield" size={15}/>{calendar && draft.events.some(inCalendar) ? '姓名、日子和喜好第一行会写进日历' : '只保存在这台电脑'}</span>}</div><button className="button primary" type="submit" form="person-form" disabled={busy}>{busy ? '正在保存…' : '保存资料'}<Icon name="check" size={17}/></button></>}>
    {discard ? <p>关闭后，本次填写的内容不会保存。</p> : removal ? <div className="removal-confirmation"><Icon name="info" size={28}/><h3>{removal.kind === 'person' ? `移除「${draft.name}」？` : `移除「${draft.events.find(event => event.id === removal.id)?.title || '这个日子'}」？`}</h3><p>{removal.kind === 'person' ? '这位亲友的资料、备注和日子会从本机列表移除。建议先导出备份，方便以后恢复。' : '这个日子将从编辑中的资料移除；点击「保存资料」后才会生效。'}</p>{removalNote && <div className="notice amber"><Icon name="calendar" size={18}/><p>{removalNote}</p></div>}{error && <div className="notice error" role="alert"><p>{error}</p></div>}</div> : <form id="person-form" onSubmit={save} noValidate><fieldset disabled={preview}>
      <div className="form-grid">
        <label className="field"><span>姓名 <em>*</em></span><input value={draft.name} onChange={e => update({ name: e.target.value })} placeholder="怎么称呼 TA" autoComplete="off" maxLength={80} required disabled={busy}/></label>
        <label className="field"><span>关系 <small>选填</small></span><input value={draft.relationship} onChange={e => update({ relationship: e.target.value })} placeholder="亲人、朋友、爱人…" list="relationship-options" maxLength={40} disabled={busy}/><datalist id="relationship-options"><option value="亲人"/><option value="朋友"/><option value="爱人"/><option value="同事"/></datalist></label>
      </div>
      <fieldset className="tone-field" disabled={busy}><legend>头像颜色</legend><Avatar person={{ name: draft.name || '友', tone: draft.tone }} size="sm"/>{tones.map(tone => <button key={tone.value} type="button" className={`tone-choice tone-${tone.value}${draft.tone === tone.value ? ' selected' : ''}`} aria-label={tone.name} aria-pressed={draft.tone === tone.value} title={tone.name} onClick={() => update({ tone: tone.value })}>{draft.tone === tone.value && <Icon name="check" size={14}/>}</button>)}</fieldset>
      <label className="field"><span>TA 的喜好 <small>选填，第一行会显示在列表{calendar ? '、系统通知和日历里' : '和系统通知里'}</small></span><textarea rows={3} value={draft.notes} onChange={e => update({ notes: e.target.value })} placeholder="口味、忌口、聊天时提过的小心愿……第二行起只留在这里。" maxLength={10000} disabled={busy}/></label>
      <div className="form-section-heading"><h3>日子 <span>{draft.events.length}</span></h3><button className="text-button" type="button" disabled={busy} onClick={() => { const next = newEvent(); update({ events: [...draft.events, next] }); setOpenEvent(next.id); }}><Icon name="plus" size={16}/>添加日子</button></div>
      </fieldset>
      {!draft.events.length && <div className="empty-events">可以先记下这个人，之后再补充日子。</div>}
      {draft.events.map((event, index) => <section key={event.id} className={`event-form ${openEvent === event.id ? 'expanded' : ''}`}>
        <button className="event-form-heading" type="button" onClick={() => setOpenEvent(openEvent === event.id ? undefined : event.id)} aria-expanded={openEvent === event.id}><span className="event-number">{String(index + 1).padStart(2, '0')}</span><strong>{event.title || '新的日子'}</strong><span className="muted">{hasDate(event) ? describeDate(event) : '还没选日期'}</span><Icon name="chevron" size={16}/></button>
        <div className="event-form-fields" hidden={openEvent !== event.id}>
          <fieldset disabled={busy || preview}>
            <div className="form-grid event-name-row"><label className="field"><span>类型</span><select value={event.kind} onChange={e => { const kind = e.target.value as ImportantEvent['kind']; eventUpdate(event.id, { kind, title: titleForKind(event.title, kind) }); }}><option value="birthday">生日</option><option value="anniversary">纪念日</option><option value="custom">其他日子</option></select></label><label className="field"><span>日子名称</span><input value={event.title} onChange={e => eventUpdate(event.id, { title: e.target.value })} maxLength={80} placeholder="例如：相识纪念日" required/></label></div>
            <div className="calendar-switch" role="group" aria-label={`第 ${index + 1} 个日子的历法`}><button type="button" aria-pressed={event.calendar === 'solar'} className={event.calendar === 'solar' ? 'active' : ''} onClick={() => eventUpdate(event.id, withCalendar(event, 'solar'))}>公历</button><button type="button" aria-pressed={event.calendar === 'lunar'} className={event.calendar === 'lunar' ? 'active' : ''} onClick={() => eventUpdate(event.id, withCalendar(event, 'lunar'))}>农历</button></div>
            <div className="date-fields"><label className="field"><span>月</span><select value={event.month} onChange={e => eventUpdate(event.id, withMonth(event, Number(e.target.value)))}><option value={UNSET} disabled>请选择</option>{monthOptions(event.calendar).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label><label className="field"><span>日</span><select value={event.day} onChange={e => eventUpdate(event.id, { day: Number(e.target.value) })}><option value={UNSET} disabled>请选择</option>{dayOptions(event.calendar, event.month).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label><label className="field"><span>{event.kind === 'birthday' ? '出生年份' : '年份'} <small>选填</small></span><input type="number" value={event.year ?? ''} onChange={e => eventUpdate(event.id, { year: e.target.value === '' ? undefined : Number(e.target.value) })} placeholder="不知道可留空" min={1900} max={2100} step={1}/></label></div>
            {event.calendar === 'lunar' && <div className="date-rules"><label className="checkbox-line"><input type="checkbox" checked={event.isLeapMonth} disabled={event.month === UNSET} onChange={e => eventUpdate(event.id, { isLeapMonth: e.target.checked })}/>{event.month === UNSET ? '这是闰月的日子' : `这是闰${LUNAR_MONTHS[event.month - 1]}月的日子`}</label>{event.isLeapMonth && <label className="field"><span>当年没有这个闰月时</span><select value={event.leapMonthPolicy} onChange={e => eventUpdate(event.id, { leapMonthPolicy: e.target.value as ImportantEvent['leapMonthPolicy'] })}><option value="regular">使用普通同名月份</option><option value="skip">跳过该年</option></select></label>}{event.day === 30 && <p className="field-help">当年该月只有二十九时，使用当月最后一天。</p>}<p className="field-help">每年按中国农历换算成对应的公历日期。</p></div>}
            {event.calendar === 'solar' && event.month === 2 && event.day === 29 && <label className="field date-rules"><span>平年没有 2 月 29 日时</span><select value={event.leapDayPolicy} onChange={e => eventUpdate(event.id, { leapDayPolicy: e.target.value as ImportantEvent['leapDayPolicy'] })}><option value="feb28">在 2 月 28 日记得</option><option value="mar1">在 3 月 1 日记得</option></select></label>}
            <div className="reminder-heading"><h4><Icon name="bell" size={16}/>提醒我</h4><label className="toggle"><input aria-label={`开启${event.title || '日子'}提醒`} type="checkbox" checked={event.reminder.enabled} onChange={e => eventUpdate(event.id, { reminder: { ...event.reminder, enabled: e.target.checked } })}/><span/></label></div>
            {event.reminder.enabled ? <>
              <div className="channel-options" role="group" aria-label="提醒方式"><button type="button" className={event.reminder.channel === 'system' ? 'selected' : ''} aria-pressed={event.reminder.channel === 'system'} onClick={() => eventUpdate(event.id, { reminder: { ...event.reminder, channel: 'system' } })}><span className="radio-dot"/><span className="channel-text"><strong>系统通知</strong><small>岁岁开着才会提醒</small></span></button><button type="button" className={event.reminder.channel === 'calendar' ? 'selected' : ''} aria-pressed={event.reminder.channel === 'calendar'} onClick={() => eventUpdate(event.id, { reminder: { ...event.reminder, channel: 'calendar' } })}><span className="radio-dot"/><span className="channel-text"><strong>添加到日历</strong><small>{calendar ? '退出也提醒，手机也能响' : '导入后由日历提醒'}</small></span></button></div>
              <div className="form-grid"><label className="field"><span>提前多久</span><select value={customReminderIds.has(event.id) ? 'custom' : String(event.reminder.daysBefore)} onChange={e => { const isCustom = e.target.value === 'custom'; setCustomReminderIds(current => { const next = new Set(current); if (isCustom) next.add(event.id); else next.delete(event.id); return next; }); eventUpdate(event.id, { reminder: { ...event.reminder, daysBefore: isCustom ? 3 : Number(e.target.value) }, sameDayOverrideDate: undefined }); }}><option value="7">提前 7 天</option><option value="15">提前 15 天</option><option value="0">当天</option><option value="custom">自定义天数</option></select></label><label className="field"><span>提醒时间</span><input type="time" value={event.reminder.time} onChange={e => eventUpdate(event.id, { reminder: { ...event.reminder, time: e.target.value } })} required/></label></div>
              {customReminderIds.has(event.id) && <label className="field"><span>提前天数 <small>0–365 天</small></span><input type="number" min={0} max={365} step={1} value={Number.isNaN(event.reminder.daysBefore) ? '' : event.reminder.daysBefore} onChange={e => eventUpdate(event.id, { reminder: { ...event.reminder, daysBefore: e.target.value === '' ? Number.NaN : Number(e.target.value) }, sameDayOverrideDate: undefined })} required/></label>}
              <ReminderPreview event={event} receipts={receipts?.[event.id]} onOverride={date => eventUpdate(event.id, {sameDayOverrideDate: date})}/>
              <p className="field-help">{event.reminder.channel === 'system' ? '按电脑本地时间提醒一次。完全退出应用后，不会继续提醒。' : calendar ? `保存后写进 Mac 的「日历」${connected ? '' : '，第一次会先请你允许'}。以后在这里改，日历也会跟着变；日历用 iCloud、手机也打开了 iCloud 日历的话，手机也会响。` : '保存后，点击日子旁的日历按钮导出文件；仍需在日历中确认导入。'}</p>
            </> : <p className="field-help">只记住这个日子，不发送系统通知，也不生成日历提醒。</p>}
            {written(event.id) && !inCalendar(event) && (calendar?.state === 'ok' ? <p className="field-help">保存后，「岁岁」日历里这个日子今天及以后的日程会删掉，过去的保留。</p> : <div className="notice amber"><Icon name="info" size={16}/><p>岁岁现在改不了日历，里面的旧日程可能还会提醒{event.reminder.enabled ? '，到时候可能响两次' : ''}。请先回首页，按顶部的提示处理好日历，再来改。</p></div>)}
            {event.calendarExport && <div className="notice amber"><Icon name="info" size={16}/><p>{calendar ? `这个日子以前导出过文件（到 ${event.calendarExport.throughYear} 年）。用文件导入的日程不归岁岁管，不要了请在「日历」里自己删掉，不然旧的还会响。` : `这个日子曾导出至 ${event.calendarExport.throughYear} 年。修改日期、切换方式或关闭提醒，都不会自动修改日历里的旧日程，请在日历中检查。`}</p></div>}
            <button className="remove-event-button" type="button" onClick={() => { if (person?.events.some(existing => existing.id === event.id)) { setError(''); setRemoval({ kind: 'event', id: event.id }); } else removeEvent(event.id); }}>{person?.events.some(existing => existing.id === event.id) ? '移除这个日子' : '取消这个新日子'}</button>
          </fieldset>
        </div>
      </section>)}
      {error && <div className="notice error" role="alert"><Icon name="info" size={18}/><p>{error}</p></div>}
    </form>}
  </Modal>;
}
