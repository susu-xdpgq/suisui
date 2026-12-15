import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppData, AppInfo, CalendarStatus, ImportantEvent, Occurrence, Person, ReminderReceipts } from '../shared/types';
import { describeDate, formatLocalDate, getOccurrences, getReminderDate, LUNAR_DAYS, LUNAR_MONTHS, nextOccurrence, parseLocalDate } from '../shared/calendar';
import { firstLine } from '../shared/notice';
import { isReminded } from '../shared/receipts';
import brandMark from '../../../design/assets/app-icon/sprite-16.png';
import { CalendarDialog, placeInText, type CalendarView } from './CalendarDialog';
import { Icon, type IconName } from './icons';
import { PersonEditor, inCalendar, newEvent } from './PersonEditor';
import { Avatar, DateLabel, dateText, errorMessage, Modal } from './ui';

type Page = 'upcoming' | 'people' | 'settings';
type Entry = { person: Person; event: ImportantEvent; occurrence: Occurrence };
type Confirmation = { type: 'calendar'; entry: Entry } | { type: 'import' };
const EMPTY_DATA: AppData = { schemaVersion: 1, people: [], notificationHistory: {} };
/** The one warm colour is reserved for days this close. */
const SOON_DAYS = 7;
const PAGES: { page: Page; title: string; icon: IconName }[] = [{ page: 'upcoming', title: '接下来', icon: 'calendar' }, { page: 'people', title: '亲友', icon: 'people' }, { page: 'settings', title: '设置', icon: 'settings' }];

function safeOccurrence(event: ImportantEvent, now: Date) {
  try { return nextOccurrence(event, now); } catch { return null; }
}

function makeExamples(): Person[] {
  const shifted = (days: number) => { const date = new Date(); date.setDate(date.getDate() + days); return { month: date.getMonth() + 1, day: date.getDate() }; };
  return [
    { id: crypto.randomUUID(), name: '小满（示例）', relationship: '朋友', notes: '喜欢抹茶和手冲咖啡，最近在学拍胶片。\n这是虚构的示例资料。', tone: 'rose', events: [{ ...newEvent(), ...shifted(3), year: 1998, reminder: { enabled: true, channel: 'calendar', daysBefore: 7, time: '09:00' } }] },
    { id: crypto.randomUUID(), name: '妈妈（示例）', relationship: '亲人', notes: '爱养花，喜欢清淡口味。她说，常回家坐坐就很好。\n这是虚构的示例资料。', tone: 'sage', events: [{ ...newEvent(), ...shifted(12), reminder: { enabled: true, channel: 'calendar', daysBefore: 15, time: '09:00' } }, { ...newEvent(), title: '一起旅行纪念日', kind: 'anniversary', ...shifted(60), year: 2022 }] },
    { id: crypto.randomUUID(), name: '阿远（示例）', relationship: '爱人', notes: '不吃香菜。喜欢山、海，还有不赶时间的散步。\n这是虚构的示例资料。', tone: 'blue', events: [{ ...newEvent(), title: '相识纪念日', kind: 'anniversary', ...shifted(21), year: 2021 }] },
    { id: crypto.randomUUID(), name: '林阿姨（示例）', relationship: '亲人', notes: '生日习惯过农历，喜欢茉莉花茶。\n这是虚构的示例资料。', tone: 'sand', events: [{ ...newEvent(), calendar: 'lunar', month: 11, day: 6, reminder: { enabled: true, channel: 'calendar', daysBefore: 7, time: '09:00' } }] },
    { id: crypto.randomUUID(), name: '陈一（示例）', relationship: '朋友', notes: '喜欢徒步与黑胶唱片。\n这是虚构的示例资料。', tone: 'lavender', events: [{ ...newEvent(), ...shifted(46) }] },
  ];
}

const lunarText = (event: ImportantEvent) => `农历${event.isLeapMonth ? '闰' : ''}${LUNAR_MONTHS[event.month - 1]}月${LUNAR_DAYS[event.day - 1]}`;

/** 生日 · 28 岁 · 农历冬月初六 — the solar date already shows in the date block. */
function eventMeta({ event, occurrence }: Entry) {
  return [event.title, occurrence.age !== undefined ? `${occurrence.age}${event.kind === 'birthday' ? ' 岁' : ' 周年'}` : '', event.calendar === 'lunar' ? lunarText(event) : ''].filter(Boolean).join(' · ');
}

function leadText({ event, occurrence }: Entry) {
  if (!event.reminder.daysBefore) return '当天';
  return event.sameDayOverrideDate === occurrence.date ? '这次改为当天' : `提前 ${event.reminder.daysBefore} 天`;
}

function reminderText(entry: Entry, missed: boolean, receipts?: ReminderReceipts, calendar?: CalendarStatus) {
  if (!entry.event.reminder.enabled) return '不提醒';
  if (entry.event.reminder.channel === 'calendar') {
    if (!calendar) return `添加到日历，${leadText(entry)}`;
    if (calendar.state === 'missing') return '找不到「岁岁」日历';
    if (calendar.state === 'off') return entry.event.calendarExport ? `已导出日历文件，${leadText(entry)}` : '还没加进日历';
    return `日历提醒，${leadText(entry)}`;
  }
  return `系统通知，${missed ? '提醒时间已过，没有发出' : isReminded(entry.event, entry.occurrence, receipts) ? '这次已经提醒过' : leadText(entry)}`;
}

function Adjusted({ occurrence }: { occurrence: Occurrence }) {
  return occurrence.adjusted ? <span title={occurrence.adjustmentNote}> · 已按规则调整</span> : null;
}

/** Shape-only preview rows for the empty state: dates are real (today + n), everything else is a grey bar. */
function SkeletonRows({ now }: { now: Date }) {
  return <div className="rows skeleton" aria-hidden="true">{[[3, 56, 84, 260], [12, 72, 120, 200], [25, 48, 60, 300]].map(([offset, name, meta, note]) => { const date = new Date(now); date.setDate(date.getDate() + offset); return <div className="event-row" key={offset}><div className="event-main"><span className="date-block"><b>{date.getDate()}</b><small>{date.toLocaleDateString('zh-CN', { weekday: 'short' })}</small></span><span className="avatar avatar-sm"/><span className="event-text"><span className="event-line1"><i style={{ width: name }}/><i style={{ width: meta }}/></span><span className="event-line2"><i style={{ width: note }}/></span></span><span className="days-left"><i style={{ width: 40 }}/></span></div><span className="channel-slot"/></div>; })}</div>;
}

export function App() {
  const [storedData, setData] = useState<AppData>(EMPTY_DATA);
  const [examples, setExamples] = useState<Person[] | null>(null);
  const [eventId, setEventId] = useState<string>();
  const [calendarFile, setCalendarFile] = useState('');
  const data = examples ? {...EMPTY_DATA, people: examples} : storedData;
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [infoRefreshError, setInfoRefreshError] = useState('');
  const infoRequest = useRef(0);
  const [page, setPage] = useState<Page>('upcoming');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [relationship, setRelationship] = useState('全部');
  const [editor, setEditor] = useState<Person | null | undefined>(undefined);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const [calendarView, setCalendarView] = useState<CalendarView | null>(null);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [now, setNow] = useState(() => new Date());
  const tell = useCallback((text: string, error = false) => setToast({ text, error }), []);

  const refreshInfo = useCallback(async () => {
    if (!window.importantDays) return;
    // Only the latest answer counts, so a slow earlier one cannot hide what was just saved.
    const request = ++infoRequest.current;
    try { const latest = await window.importantDays.getInfo(); if (request !== infoRequest.current) return; setInfo(latest); setInfoRefreshError(''); }
    catch { if (request === infoRequest.current) setInfoRefreshError('暂时无法更新提醒状态，请稍后重新打开设置查看。'); }
  }, []);

  const load = useCallback(async () => {
    setLoading(true); setLoadError('');
    try {
      if (!window.importantDays) throw new Error('请从桌面应用打开「岁岁」，以使用本机保存和系统提醒。');
      const [state, appInfo] = await Promise.all([window.importantDays.getState(), window.importantDays.getInfo()]);
      setData(state); setInfo(appInfo);
    } catch (error) { setLoadError(errorMessage(error)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); const interval = window.setInterval(() => setNow(new Date()), 60_000); return () => window.clearInterval(interval); }, [load]);
  useEffect(() => {
    const onFocus = () => { setNow(new Date()); void refreshInfo(); };
    window.addEventListener('focus', onFocus);
    const interval = window.setInterval(() => { if (document.visibilityState === 'visible') void refreshInfo(); }, 30_000);
    return () => { window.removeEventListener('focus', onFocus); window.clearInterval(interval); };
  }, [refreshInfo]);
  useEffect(() => { if (page === 'settings' && !loading) void refreshInfo(); }, [page, loading, refreshInfo]);
  useEffect(() => { if (!toast) return; const timeout = window.setTimeout(() => setToast(null), 7500); return () => window.clearTimeout(timeout); }, [toast]);
  useEffect(() => { setDialogError(''); }, [confirmation, calendarView]);

  const entries = useMemo<Entry[]>(() => data.people.flatMap(person => person.events.flatMap(event => { const occurrence = safeOccurrence(event, now); return occurrence ? [{ person, event, occurrence }] : []; })).sort((a, b) => a.occurrence.date.localeCompare(b.occurrence.date) || a.person.name.localeCompare(b.person.name, 'zh-CN')), [data.people, now]);
  const recentEntries = useMemo<Entry[]>(() => {
    const start = new Date(now); start.setDate(start.getDate() - 7); const today = formatLocalDate(now);
    return data.people.flatMap(person => person.events.flatMap(event => {
      try { return getOccurrences(event, start, 1).filter(occurrence => occurrence.date < today).map(occurrence => ({ person, event, occurrence })); }
      catch { return []; }
    })).sort((a, b) => b.occurrence.date.localeCompare(a.occurrence.date));
  }, [data.people, now]);
  const relationships = useMemo(() => [...new Set(data.people.map(person => person.relationship).filter(Boolean))], [data.people]);
  const matchesPerson = (person: Person) => (relationship === '全部' || person.relationship === relationship) && (!query.trim() || `${person.name} ${person.relationship} ${person.notes} ${person.events.map(event => event.title).join(' ')}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const filtered = entries.filter(entry => matchesPerson(entry.person));
  const filteredRecent = recentEntries.filter(entry => matchesPerson(entry.person));
  const filteredPeople = data.people.filter(matchesPerson);
  const filtering = !!query.trim() || relationship !== '全部';
  // 「下一个」 gets its own card and the list starts after it; while searching or filtering, the list shows every match instead.
  const featured = filtering ? undefined : entries[0];
  const listEntries = featured ? filtered.slice(1) : filtered;
  const groups = listEntries.reduce<Record<string, Entry[]>>((result, entry) => { const month = entry.occurrence.date.slice(0, 7); (result[month] ??= []).push(entry); return result; }, {});
  const within30 = entries.filter(entry => entry.occurrence.daysUntil <= 30).length;
  const eventCount = data.people.reduce((sum, person) => sum + person.events.length, 0);
  const navigate = (destination: Page) => { if (destination === 'settings') setExamples(null); setPage(destination); setQuery(''); setRelationship('全部'); };

  const savePerson = async (person: Person) => {
    const people = data.people.some(existing => existing.id === person.id) ? data.people.map(existing => existing.id === person.id ? person : existing) : [...data.people, person];
    const before = new Set(data.people.flatMap(existing => existing.events.filter(inCalendar).map(event => event.id)));
    setData(await window.importantDays.savePeople(people)); setEditor(undefined);
    void afterSave('已保存', person.events.some(event => inCalendar(event) && !before.has(event.id)));
  };
  /** The save itself is done; this says what became of the calendar, and asks about it when a day is the first to need it. */
  const afterSave = async (text: string, newToCalendar = false) => {
    tell(`${text}。`);
    const status = await window.importantDays.calendarSettled().catch(() => undefined);
    if (status?.state === 'ok' && status.changed) tell(`${text}，日历也更新了。`);
    if (status?.state === 'off' && newToCalendar) setCalendarView(status.denied ? { view: 'denied' } : { view: 'intro' });
    await refreshInfo();
  };
  const removePerson = async (personId: string) => {
    setData(await window.importantDays.savePeople(data.people.filter(person => person.id !== personId)));
    setEditor(undefined); setRelationship('全部'); void afterSave('已移除');
  };
  const loadExamples = () => { setExamples(makeExamples()); };
  function editPerson(person: Person | null, id?: string) {
    void refreshInfo();
    setEventId(id);
    setEditor(person);
  }
  async function openCalendarFile() {
    try { await window.importantDays.openExportedCalendar(); setCalendarFile(''); }
    catch (error) { tell(errorMessage(error), true); }
  }
  /** `create` is only true where the person has just read that a calendar will be made or taken over. */
  const connectCalendar = async (create: boolean, placeId?: string) => {
    if (busy) return; setBusy(true); setDialogError('');
    try {
      const result = await window.importantDays.connectCalendar(create, placeId);
      const status = await window.importantDays.calendarSettled();
      if (result.step === 'choose') setCalendarView({ view: 'choose', places: result.places });
      else if (result.step === 'denied') setCalendarView({ view: 'denied' });
      else {
        setCalendarView(null);
        // Only what was read back from the calendar is announced; anything else shows as a notice on the home page.
        if (status?.state === 'ok' && status.written) tell(status.written.days ? `已加进${placeInText(status.place)}的「岁岁」日历，排到了 ${status.written.throughYear} 年。${status.place?.where === 'icloud' ? '想让 iPhone 也响，先看看手机「日历」里有没有「岁岁」；没有就到「设置」里看怎么打开。' : ''}` : '「岁岁」日历已经连上。');
      }
    } catch (error) { if (calendarView) setDialogError(errorMessage(error)); else tell(errorMessage(error), true); }
    finally { await refreshInfo(); setBusy(false); }
  };
  const openCalendarSettings = () => { setCalendarView(null); void window.importantDays.openCalendarSettings(); };
  /** Only days that were never written or exported: anything that may already stand in a calendar would ring twice. */
  const notInCalendar = (event: ImportantEvent) => info?.calendar?.state === 'off' && inCalendar(event) && !event.calendarExport;
  const moveToSystem = async () => {
    if (busy) return; setBusy(true);
    try {
      setData(await window.importantDays.savePeople(data.people.map(person => ({ ...person, events: person.events.map(event => notInCalendar(event) ? { ...event, reminder: { ...event.reminder, channel: 'system' as const } } : event) }))));
      setCalendarView(null); tell('已改成系统通知。岁岁要一直开着才会提醒：关掉窗口没关系，别退出就行。');
    } catch (error) { tell(errorMessage(error), true); }
    finally { await refreshInfo(); setBusy(false); }
  };
  const runAction = async (action: 'backup' | 'notification') => {
    if (busy) return; setBusy(true);
    try {
      if (action === 'backup') { const result = await window.importantDays.exportBackup(); if (result.status === 'saved') tell('备份已导出，请妥善保管包含亲友资料的文件。'); }
      else { const result = await window.importantDays.testNotification(); tell(info?.testMode ? '测试资料环境：已模拟通知请求，不会发送真实系统通知。' : result.supported ? '已尝试发送测试通知，请检查是否收到；若没有看到，请检查系统通知权限与专注模式。' : '当前系统不支持应用通知，可以选择添加到日历。', !result.supported); }
    } catch (error) { tell(errorMessage(error), true); }
    finally { if (action === 'notification') await refreshInfo(); setBusy(false); }
  };
  const confirmAction = async () => {
    if (!confirmation || busy) return; setBusy(true); setDialogError('');
    try {
      if (confirmation.type === 'calendar') {
        const result = await window.importantDays.exportCalendar(confirmation.entry.person.id, confirmation.entry.event.id);
        if (result.status === 'saved') { setCalendarFile(result.path || ''); setData(await window.importantDays.getState()); tell(`日历文件已导出${result.throughYear ? `，覆盖至 ${result.throughYear} 年` : ''}。请打开文件后确认添加。`); setConfirmation(null); }
      } else {
        const result = await window.importantDays.importBackup();
        if (result.status === 'imported' && result.data) { setData(result.data); setQuery(''); setRelationship('全部'); setConfirmation(null); void afterSave('备份已恢复，恢复前的资料也留了一份'); }
      }
    } catch (error) { setDialogError(errorMessage(error)); }
    finally { setBusy(false); }
  };

  const hasPeople = data.people.length > 0;
  /** Absent on Windows, where a day reaches the calendar as an exported file. */
  const calendar = info?.calendar;
  const calendarDays = data.people.flatMap(person => person.events.filter(inCalendar));
  const exportedDays = calendarDays.filter(event => event.calendarExport).length;
  const fileOnly = !calendar || (calendar.state === 'off' && calendar.denied);
  const ready = !loading && !loadError;
  const subtitle = page === 'upcoming' ? `${dateText(now)}${hasPeople ? ` · ${within30 ? `未来 30 天有 ${within30} 个日子` : '未来 30 天没有日子'}` : ''}` : page === 'people' && hasPeople ? `${data.people.length} 位亲友 · ${eventCount} 个日子` : '';

  const searchBox = <label className="search-box"><Icon name="search" size={17}/><input aria-label="搜索亲友或日子" placeholder="搜索名字、日子或喜好" value={query} onChange={event => setQuery(event.target.value)}/>{query && <button className="icon-button" aria-label="清空搜索" onClick={() => setQuery('')}><Icon name="close" size={15}/></button>}</label>;
  const relationFilter = relationships.length > 0 && <div className="seg" role="group" aria-label="按关系筛选">{['全部', ...relationships].map(relation => <button key={relation} className={relationship === relation ? 'on' : ''} aria-pressed={relationship === relation} onClick={() => setRelationship(relation)}>{relation}</button>)}</div>;

  /** Only shows what will happen, never a to-do label. Where the calendar cannot be written directly, calendar days get the export button. */
  const channelAction = (entry: Entry) => {
    const { person, event } = entry;
    if (!event.reminder.enabled) return <span className="channel-slot"/>;
    if (event.reminder.channel === 'calendar' && fileOnly && !examples) return <button className="icon-button channel-button" aria-label={`导出${person.name}的${event.title}到日历`} title={event.calendarExport ? `已导出至 ${event.calendarExport.throughYear} 年，点击重新导出` : '导出文件，添加到日历'} onClick={() => setConfirmation({ type: 'calendar', entry })}><Icon name="calendar" size={18}/></button>;
    const label = event.reminder.channel === 'system' ? '系统通知' : calendar?.state === 'ok' && calendar.written && !examples ? `已加进${placeInText(calendar.place)}的「岁岁」日历` : '添加到日历';
    return <span className="channel-slot" title={label}><Icon name={event.reminder.channel === 'calendar' ? 'calendar' : 'bell'} size={18}/><span className="sr-only">{label}</span></span>;
  };

  /** Passed without a notification: said once, quietly, where the day is listed. */
  const isMissed = (entry: Entry) => !examples && !!info?.missed.includes(entry.event.id);

  const eventRow = (entry: Entry) => {
    const date = new Date(`${entry.occurrence.date}T12:00:00`);
    const summary = firstLine(entry.person.notes) || entry.person.relationship;
    return <article className="event-row" key={entry.event.id}>
      <button className="event-main" onClick={() => editPerson(entry.person, entry.event.id)} aria-label={`编辑${entry.person.name}的${entry.event.title}`}>
        <span className="date-block"><b>{date.getDate()}</b><small>{date.toLocaleDateString('zh-CN', { weekday: 'short' })}</small></span>
        <Avatar person={entry.person} size="sm"/>
        <span className="event-text"><span className="event-line1"><strong>{entry.person.name}</strong><span>{eventMeta(entry)}<Adjusted occurrence={entry.occurrence}/></span>{isMissed(entry) && <span className="missed" title="点开可以改为当天提醒">提醒时间已过</span>}</span>{summary && <span className="event-line2">{summary}</span>}</span>
        <span className={`days-left${entry.occurrence.daysUntil <= SOON_DAYS ? ' soon' : ''}`}>{entry.occurrence.daysUntil === 0 ? '今天' : `${entry.occurrence.daysUntil} 天`}</span>
      </button>
      {channelAction(entry)}
    </article>;
  };

  const upcoming = <>
    {featured && <article className={`next-card${featured.occurrence.daysUntil <= SOON_DAYS ? ' soon' : ''}`}>
      <button className="next-main" onClick={() => editPerson(featured.person, featured.event.id)} aria-label={`编辑${featured.person.name}的${featured.event.title}`}>
        <span className="next-count">{featured.occurrence.daysUntil === 0 ? <b className="today">今天</b> : <><b>{featured.occurrence.daysUntil}</b><small>天后</small></>}</span>
        <span className="next-who"><Avatar person={featured.person}/><span><span className="next-name">{featured.person.name}<span>{eventMeta(featured)}</span></span><span className="next-detail"><DateLabel date={featured.occurrence.date}/> · {reminderText(featured, isMissed(featured), info?.receipts[featured.event.id], examples ? undefined : calendar)}<Adjusted occurrence={featured.occurrence}/></span></span></span>
        <span className="next-likes"><small>TA 的喜好</small><span>{featured.person.notes.trim() || '还没记下 TA 的喜好'}</span></span>
      </button>
      {channelAction(featured)}
    </article>}
    {(listEntries.length > 0 || filtering || !entries.length) && <section className="upcoming-list">
      <div className="list-head"><h2>{filtering ? `找到 ${filtered.length} 个日子` : featured ? '之后' : '日子'}</h2>{relationFilter}</div>
      {listEntries.length ? Object.entries(groups).map(([month, monthEntries]) => <section className="month-group" key={month}><h3>{Number(month.slice(5))}月<span>{month.slice(0, 4)}</span><i/></h3><div className="rows">{monthEntries.map(eventRow)}</div></section>)
        : <div className="no-results"><Icon name="search" size={26}/><h3>{entries.length ? '没有找到这个日子' : '暂时没有可显示的下一次日期'}</h3><p>{entries.length ? '换个名字或筛选条件试试。' : '可以打开亲友资料检查日期和特殊日期规则。'}</p></div>}
    </section>}
    {filteredRecent.length > 0 && <details className="recent-days"><summary>最近过去的日子<span>{filteredRecent.length}</span></summary><p>过去 7 天，不补发提醒。</p><div className="rows">{filteredRecent.map(entry => <button key={`${entry.event.id}-${entry.occurrence.date}`} onClick={() => editPerson(entry.person, entry.event.id)}><span>{entry.person.name} · {entry.event.title}</span><span><DateLabel date={entry.occurrence.date}/></span><Icon name="chevron" size={14}/></button>)}</div></details>}
  </>;

  const people = <>
    {relationFilter && <div className="people-tools">{relationFilter}</div>}
    <div className="people-grid">{filteredPeople.map(person => { const nearest = entries.find(entry => entry.person.id === person.id); return <button className="person-card" key={person.id} onClick={() => editPerson(person)}>
      <span className="person-card-top"><Avatar person={person} size="lg"/><span><strong>{person.name}</strong>{person.relationship && <small>{person.relationship}</small>}</span></span>
      <span className="person-notes">{person.notes.trim() || '还没记下 TA 的喜好'}</span>
      <span className="person-card-foot"><span>{person.events.length} 个日子</span>{nearest && <span className={nearest.occurrence.daysUntil <= SOON_DAYS ? 'soon' : ''}>{nearest.event.title} · {nearest.occurrence.daysUntil === 0 ? '今天' : `${nearest.occurrence.daysUntil} 天后`}</span>}</span>
    </button>; })}</div>
    {!filteredPeople.length && <div className="no-results"><Icon name="search" size={26}/><h3>没有找到这位亲友</h3><p>换个名字或筛选条件试试。</p></div>}
  </>;

  const settings = <>
    <div className="settings-grid">
      <section className="panel"><h2>提醒方式</h2><p className="panel-lead">每个日子单独选一种方式，只提醒一次。</p>
        <div className="explainer"><Icon name="bell" size={18}/><div><strong>系统通知</strong><p>通知里会写上还有几天，以及 TA 喜好的第一行。关闭窗口后，应用留在菜单栏或托盘继续运行。完全退出、关机或休眠时不能准时提醒；电脑重启后，需要手动打开应用。错过的日子可以回到首页查看，不补发历史通知。</p></div></div>
        <div className="explainer"><Icon name="calendar" size={18}/><div><strong>添加到日历</strong><p>{calendar ? <>保存后自动写进 Mac「日历」里的「岁岁」日历，由日历提醒，可以退出岁岁。放在 iCloud 的话，iPhone、iPad 也能响，但手机要先打开 iCloud 日历：在手机上点「设置 → 你的名字 → iCloud → 查看全部 → iCloud 日历」，打开「在此 iPhone 上使用」。手机「日历」里出现「岁岁」，就说明通了。{calendar.state === 'ok' && calendar.written && calendarDays.length > 0 && `现在有 ${calendarDays.length} 个日子在${placeInText(calendar.place).trimEnd()}，排到了 ${calendar.written.throughYear} 年，以后打开岁岁会接着往后排。`}</> : '导出 .ics 文件，打开并在日历中确认导入。完成后由日历负责提醒，可以退出本应用。想在手机收到提醒，请选择手机也在同步的日历账户。'}</p></div></div>
        <div className="panel-action"><div><strong>试试系统通知</strong><span>{info?.notificationSupported ? '系统支持通知，仍需允许通知权限' : '当前环境暂不支持系统通知'}</span></div><button className="button secondary" disabled={busy || !info?.notificationSupported} onClick={() => void runAction('notification')}><Icon name="bell" size={16}/>{busy ? '请稍候…' : '发送测试'}</button></div>
        <p className="field-help">没有收到？请检查系统通知设置、专注模式与勿扰模式。</p>
      </section>
      <section className="panel"><h2>资料与备份</h2><p className="panel-lead">{calendar ? '资料保存在这台电脑，不会传给我们。选了「添加到日历」的日子，姓名、日子和喜好的第一行会写进你选的日历账户。' : '资料只保存在这台电脑，不上传到服务器。'}现在有 {data.people.length} 位亲友、{eventCount} 个日子。</p>
        <div className="panel-buttons"><button className="button secondary" disabled={busy} onClick={() => void runAction('backup')}><Icon name="download" size={17}/>导出备份</button><button className="button quiet" disabled={busy} onClick={() => setConfirmation({ type: 'import' })}><Icon name="upload" size={17}/>从备份恢复</button></div>
        <p className="field-help">换电脑前记得导出。备份包含姓名和备注，请保管在你信任的地方。</p>
        <div className="storage-location"><span>本机数据位置</span><code>{info?.dataPath || '由桌面应用管理'}</code></div>
      </section>
    </div>
    <section className="calendar-note"><Icon name="info" size={18}/><div>{calendar ? <><strong>日历跟着岁岁走</strong><p>在岁岁里改了、删了，「岁岁」日历里今天及以后的日程会跟着变。在「日历」里直接改这些日程，下次会被改回去，要改请回岁岁改。你自己加的日程和其他日历，岁岁都不动。以前用文件导入的日程不归岁岁管，不要了请在「日历」里自己删。</p></> : <><strong>日历导出是一次性添加</strong><p>应用里的修改不会同步到已导入的日程。再次导出、切换方式或关闭提醒时，请检查外部日历中的旧日程，避免重复。农历会换算成未来各年的具体公历日期，导出范围以文件结果为准。</p></>}</div></section>
    <footer className="app-version"><span>岁岁</span><span>v{info?.version || '…'} · {info?.platform === 'darwin' ? 'macOS' : info?.platform === 'win32' ? 'Windows' : info?.platform}{info?.testMode ? ' · 测试资料环境' : ''}</span></footer>
  </>;

  /** One line at the top of the page, only when the calendar does not hold what it should: what happened, what it means, what to press. */
  function calendarNotice() {
    if (!calendar || calendar.state === 'ok') return null;
    const waiting = calendarDays.length - exportedDays;
    const useSystem = <button className="text-button" disabled={busy} onClick={() => void moveToSystem()}>改用系统通知</button>;
    const allow = () => calendar.denied ? setCalendarView({ view: 'denied' }) : void connectCalendar(false);
    const line = (text: string, action: string, run: () => void, more?: ReactNode, warn = true) => <div className={`notice${warn ? ' amber' : ''}`} role="status"><Icon name="calendar" size={18}/><p>{text}</p><button className="text-button" disabled={busy} onClick={run}>{action}</button>{more}</div>;
    if (calendar.state === 'permission') return line('岁岁现在不能访问日历。以前加好的日程照样会提醒，之后加的、改的还没写进去。', '去允许', allow);
    if (calendar.state === 'failed') return line('刚才没能更新日历，新加的、改过的可能还没写进去。岁岁里的资料已经存好了。', '再试一次', () => void connectCalendar(false));
    if (!calendarDays.length) return null;
    if (calendar.state === 'missing') return line(`在「日历」里找不到「岁岁」日历了，可能被删掉了。有 ${calendarDays.length} 个日子到时候可能不会提醒。`, '重新添加', () => void connectCalendar(true));
    if (!waiting) return line('现在可以由岁岁直接把日子加进日历，以后改了也会跟着变，不用再导出文件。', '添加到日历', () => setCalendarView({ view: 'intro' }), undefined, false);
    return line(calendar.denied ? `还没有允许岁岁访问日历，有 ${waiting} 个日子没写进去，到时候不会提醒。` : `有 ${waiting} 个日子还没加进日历，到时候不会提醒。`, calendar.denied ? '去允许' : '添加到日历', () => setCalendarView({ view: calendar.denied ? 'denied' : 'intro' }), useSystem);
  }

  const empty = <section className="empty-state">
    <h2>从一个人开始</h2>
    <p>记下 TA 的生日、纪念日和一点小喜好。到了日子，按你选的方式提醒一次，不催办。</p>
    <div className="empty-actions"><button className="button primary" onClick={() => editPerson(null)}><Icon name="plus" size={17}/>添加第一位亲友</button><button className="button secondary" onClick={loadExamples}>看看示例</button></div>
    <p className="skeleton-label">填好后，这里会是这样</p>
    <SkeletonRows now={now}/>
  </section>;

  return <div className="app-shell">
    <aside className="rail">
      <div className="rail-mark" title="岁岁"><img src={brandMark} alt="" width={32} height={32}/></div>
      <nav className="rail-nav" aria-label="主要导航">{PAGES.map(item => <button key={item.page} className={`rail-item${page === item.page ? ' active' : ''}`} aria-label={item.title} title={item.title} aria-current={page === item.page ? 'page' : undefined} onClick={() => navigate(item.page)}><Icon name={item.icon} size={21}/></button>)}</nav>
    </aside>
    <main className="main"><div className="main-inner">
      <header className="page-head"><div><h1>{PAGES.find(item => item.page === page)?.title}</h1>{subtitle && <p>{subtitle}</p>}</div>{page !== 'settings' && ready && hasPeople && <div className="head-tools">{searchBox}{!examples && <button className="button primary" onClick={() => editPerson(null)}><Icon name="plus" size={17}/>添加亲友</button>}</div>}</header>
      {examples && <div className="notice"><Icon name="info" size={18}/><p>正在预览虚构示例，不会保存。</p><button className="text-button" onClick={() => { setExamples(null); navigate('upcoming'); }}>退出示例</button></div>}
      {calendarFile && <div className="notice"><Icon name="calendar" size={18}/><p>已保存 {calendarFile.split(/[\\/]/).pop()}</p><button className="text-button" onClick={() => void openCalendarFile()}>用日历打开</button><button className="text-button" onClick={() => setCalendarFile('')}>关闭</button></div>}
      {info?.reminderError && <div className="notice error" role="alert"><Icon name="info" size={18}/><p>系统提醒暂时遇到问题：{info.reminderError}。资料仍可查看，可在设置中测试通知。</p></div>}
      {page !== 'settings' && ready && !examples && calendarNotice()}
      {infoRefreshError && <div className="notice amber" role="status"><Icon name="info" size={18}/><p>{infoRefreshError}</p></div>}
      {loading ? <div className="center-state"><span className="loading-spinner"/><h3>正在读取资料…</h3></div>
        : loadError ? <div className="center-state error-state"><Icon name="info" size={28}/><h3>暂时没能读到资料</h3><p>{loadError}</p><button className="button secondary" onClick={() => void load()}>重新读取</button></div>
        : page === 'settings' ? settings : !hasPeople ? empty : page === 'upcoming' ? upcoming : people}
    </div></main>
    {editor !== undefined && <PersonEditor key={editor?.id || 'new-person'} person={editor} eventId={eventId} receipts={info?.receipts} calendar={calendar} preview={!!examples} onClose={() => setEditor(undefined)} onSave={savePerson} onDelete={removePerson}/>}
    {calendarView && <CalendarDialog state={calendarView} days={calendarDays.length} exported={exportedDays} connected={!!calendar && calendar.state !== 'off'} busy={busy} error={dialogError} onClose={() => setCalendarView(null)} onConnect={placeId => void connectCalendar(true, placeId)} onOpenSettings={openCalendarSettings} onUseSystem={calendarDays.some(notInCalendar) ? () => void moveToSystem() : undefined}/>}
    {confirmation && <Modal title={confirmation.type === 'calendar' ? '把这个日子交给日历' : '从备份恢复资料'} onClose={() => setConfirmation(null)} busy={busy} footer={<><button className="button quiet" onClick={() => setConfirmation(null)} disabled={busy}>取消</button><button className="button primary" disabled={busy} onClick={() => void confirmAction()}><Icon name={confirmation.type === 'calendar' ? 'download' : 'upload'} size={17}/>{busy ? '请稍候…' : confirmation.type === 'calendar' ? '导出 .ics 文件' : '选择备份文件'}</button></>}>
      {confirmation.type === 'calendar' ? <><div className="export-person"><Avatar person={confirmation.entry.person}/><div><strong>{confirmation.entry.person.name} · {confirmation.entry.event.title}</strong><p>{describeDate({ ...confirmation.entry.event, year: undefined })} · {leadText(confirmation.entry)} {confirmation.entry.event.reminder.time} 提醒</p></div></div><ol className="export-steps"><li>保存日历文件，再打开它。</li><li>在你常用的日历中确认添加；想在手机提醒，选择手机也在同步的账户。</li><li>检查提醒时间是否被日历保留。之后就可以退出本应用。{getReminderDate(confirmation.entry.event, confirmation.entry.occurrence) > parseLocalDate(confirmation.entry.occurrence.date) && 'Outlook 会把「当天」的提醒改到前一天响；用 Outlook 的话，请先改成提前 1 天再导出。'}</li></ol><div className={`notice ${confirmation.entry.event.calendarExport ? 'amber' : ''}`}><Icon name="info" size={18}/><p>{confirmation.entry.event.calendarExport ? `这个日子已经导出过（至 ${confirmation.entry.event.calendarExport.throughYear} 年）。再次导入可能产生重复，请先检查日历里的旧日程。` : '这是一次性导出。以后修改应用里的资料，不会自动更新已添加的日程。'}</p></div><p className="field-help">导出未来约 10 年的具体日期，范围以导出结果为准。喜好、备注和填写的年份留在这里，不写入日历文件。</p></> : <><p className="dialog-copy">恢复会用备份里的亲友资料换掉现在的列表。恢复前会自动留一份现在的资料；文件有问题的话，现在的资料不会动。</p>{calendar && calendar.state !== 'off' && <p className="dialog-copy">{calendar.state === 'ok' ? '「岁岁」日历里今天及以后的日程，也会换成备份里的日子，' : '等能更新日历以后，「岁岁」日历里今天及以后的日程，也会换成备份里的日子，'}<strong>备份里没有的会从日历里删掉</strong>。</p>}<div className="notice"><Icon name="shield" size={18}/><p>请选择由「岁岁」或旧版「重要日子」导出的备份文件（.json）。以前用文件导入日历的日程不受影响。</p></div></>}
      {dialogError && <div className="notice error" role="alert"><Icon name="info" size={18}/><p>{dialogError}</p></div>}
    </Modal>}
    {toast && <div className={`toast ${toast.error ? 'error' : ''}`} role={toast.error ? 'alert' : 'status'}><Icon name={toast.error ? 'info' : 'check'} size={18}/><span>{toast.text}</span><button className="icon-button" aria-label="关闭提示" onClick={() => setToast(null)}><Icon name="close" size={15}/></button></div>}
  </div>;
}
