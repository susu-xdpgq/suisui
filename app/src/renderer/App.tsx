import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppData, AppInfo, ImportantEvent, Occurrence, Person } from '../shared/types';
import { describeDate, formatLocalDate, getOccurrences, nextOccurrence } from '../shared/calendar';
import { Icon } from './icons';
import { PersonEditor, newEvent } from './PersonEditor';
import { Avatar, DateLabel, errorMessage, Modal } from './ui';

type Page = 'upcoming' | 'people' | 'settings';
type Entry = { person: Person; event: ImportantEvent; occurrence: Occurrence };
type Confirmation = { type: 'calendar'; entry: Entry } | { type: 'import' };
const EMPTY_DATA: AppData = { schemaVersion: 1, people: [], notificationHistory: {} };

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

function ReminderTag({ event }: { event: ImportantEvent }) {
  if (!event.reminder.enabled) return <span className="reminder-tag off"><Icon name="bell" size={13}/>不提醒</span>;
  return <span className={`reminder-tag ${event.reminder.channel}`}><Icon name={event.reminder.channel === 'calendar' ? 'calendar' : 'bell'} size={13}/>{event.reminder.channel === 'calendar' ? (event.calendarExport ? '已导出日历' : '待添加日历') : '系统通知'}</span>;
}

function DayCount({ days, large = false }: { days: number; large?: boolean }) {
  return <div className={`day-count ${large ? 'large' : ''}`}>{days === 0 ? <strong className="today-count">今天</strong> : <><strong>{days}</strong><span>天后</span></>}</div>;
}

export function App() {
  const [storedData, setData] = useState<AppData>(EMPTY_DATA);
  const [examples, setExamples] = useState<Person[] | null>(null);
  const [eventId, setEventId] = useState<string>();
  const [calendarFile, setCalendarFile] = useState('');
  const data = examples ? {...EMPTY_DATA, people: examples} : storedData;
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [infoRefreshError, setInfoRefreshError] = useState('');
  const refreshingInfo = useRef(false);
  const [page, setPage] = useState<Page>('upcoming');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [relationship, setRelationship] = useState('全部');
  const [editor, setEditor] = useState<Person | null | undefined>(undefined);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [now, setNow] = useState(() => new Date());
  const tell = useCallback((text: string, error = false) => setToast({ text, error }), []);

  const refreshInfo = useCallback(async () => {
    if (!window.importantDays || refreshingInfo.current) return;
    refreshingInfo.current = true;
    try { setInfo(await window.importantDays.getInfo()); setInfoRefreshError(''); }
    catch { setInfoRefreshError('暂时无法更新提醒状态，请稍后重新打开设置查看。'); }
    finally { refreshingInfo.current = false; }
  }, []);

  const load = useCallback(async () => {
    setLoading(true); setLoadError('');
    try {
      if (!window.importantDays) throw new Error('请从桌面应用打开「重要日子」，以使用本机保存和系统提醒。');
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
  useEffect(() => { setDialogError(''); }, [confirmation]);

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
  const filteredPeople = data.people.filter(matchesPerson);
  const groups = filtered.reduce<Record<string, Entry[]>>((result, entry) => { const month = entry.occurrence.date.slice(0, 7); (result[month] ??= []).push(entry); return result; }, {});
  const next = entries[0];
  const within30 = entries.filter(entry => entry.occurrence.daysUntil <= 30).length;
  const eventCount = data.people.reduce((sum, person) => sum + person.events.length, 0);
  const navigate = (destination: Page) => { if (destination === 'settings') setExamples(null); setPage(destination); setQuery(''); setRelationship('全部'); };

  const savePerson = async (person: Person) => {
    const people = data.people.some(existing => existing.id === person.id) ? data.people.map(existing => existing.id === person.id ? person : existing) : [...data.people, person];
    const saved = await window.importantDays.savePeople(people);
    setData(saved); setEditor(undefined); tell('已保存。重要的日子，替你记着。');
  };
  const removePerson = async (personId: string) => {
    setData(await window.importantDays.savePeople(data.people.filter(person => person.id !== personId)));
    setEditor(undefined); setRelationship('全部'); tell('已从本机移除亲友资料。外部日历中的日程仍需自行处理。');
  };
  const loadExamples = () => { setExamples(makeExamples()); };
  function editPerson(person: Person | null, id?: string) {
    setEventId(id);
    setEditor(person);
  }
  async function openCalendarFile() {
    try { await window.importantDays.openExportedCalendar(); setCalendarFile(''); }
    catch (error) { tell(errorMessage(error), true); }
  }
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
        if (result.status === 'imported' && result.data) { setData(result.data); setQuery(''); setRelationship('全部'); tell('备份已恢复，恢复前的资料已由应用保留备份。'); setConfirmation(null); }
      }
    } catch (error) { setDialogError(errorMessage(error)); }
    finally { setBusy(false); }
  };

  const searchBar = <div className="list-tools"><label className="search-box"><Icon name="search" size={18}/><input aria-label="搜索亲友或日子" placeholder="搜索亲友、日子或备注" value={query} onChange={event => setQuery(event.target.value)}/>{query && <button className="icon-button" aria-label="清空搜索" onClick={() => setQuery('')}><Icon name="close" size={15}/></button>}</label><div className="filter-chips" role="group" aria-label="按关系筛选">{['全部', ...relationships].map(relation => <button key={relation} className={relationship === relation ? 'active' : ''} aria-pressed={relationship === relation} onClick={() => setRelationship(relation)}>{relation}</button>)}</div></div>;

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Icon name="calendar" size={24}/><span/></div><div><strong>重要日子</strong><small>把在意，悄悄记好</small></div></div>
      <span className="nav-label">我的记事簿</span>
      <nav aria-label="主要导航"><button className={`nav-item ${page === 'upcoming' ? 'active' : ''}`} onClick={() => navigate('upcoming')}><Icon name="calendar"/><span>近期日子</span>{within30 > 0 && <b>{within30}</b>}</button><button className={`nav-item ${page === 'people' ? 'active' : ''}`} onClick={() => navigate('people')}><Icon name="people"/><span>亲友</span><small>{data.people.length || ''}</small></button><button className={`nav-item ${page === 'settings' ? 'active' : ''}`} onClick={() => navigate('settings')}><Icon name="settings"/><span>设置</span></button></nav>
      <div className="sidebar-note"><div className="little-flower" aria-hidden="true"><svg viewBox="0 0 110 100" fill="none"><path d="M54 86c1-22 4-33 8-46M54 77c-15 0-23-10-25-23 16 0 25 10 25 23ZM58 63c12-11 21-12 31-8-8 13-19 16-31 8Z" stroke="currentColor" strokeWidth="1.4"/><path d="M62 44c-13-2-20-10-15-16 2-3 7-2 10 1-8-10-5-19 1-18 5 1 6 6 5 11 3-12 12-16 16-10 3 5-1 10-6 13 13-4 20 3 16 9-3 5-9 5-14 4 8 7 6 16 0 17-5 0-10-5-13-11Z" fill="#d8e0cb" stroke="currentColor" strokeWidth="1.4"/><circle cx="65" cy="32" r="4" fill="#f7f6ef" stroke="currentColor" strokeWidth="1.3"/></svg></div><p>日子会往前走，<br/>在意的人，<br/>值得一直记得。</p></div>
      <div className="sidebar-bottom"><Icon name="shield" size={15}/><span>资料只存本机</span><span className="status-dot"/></div>
    </aside>
    <main className="main-content">
      <header className="topbar"><span>{now.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })}</span><span className="quiet-badge"><span/>一份小小的惦记</span></header>
      <div className="page-heading"><div><div className="eyebrow">{page === 'upcoming' ? '每个值得记住的日子' : page === 'people' ? '放在心上的人' : '简单一点，安心一点'}</div><h1>{page === 'upcoming' ? '近期日子' : page === 'people' ? '我的亲友' : '设置'}</h1><p>{page === 'upcoming' ? '日子慢慢过，重要的人好好记得。' : page === 'people' ? '生日、喜好和那些不经意提起的小事。' : '选择适合你的提醒方式，照顾好这份记忆。'}</p></div>{page !== 'settings' && !examples && <button className="button primary" onClick={() => editPerson(null)} disabled={loading || !!loadError}><Icon name="plus" size={18}/>添加亲友</button>}</div>

      {examples && <div className="notice"><p>正在预览虚构资料</p><button className="text-button" onClick={() => { setExamples(null); navigate('upcoming'); }}>退出示例</button></div>}
      {calendarFile && <div className="notice"><p>已保存 {calendarFile.split(/[\\/]/).pop()}</p><button className="text-button" onClick={() => void openCalendarFile()}>用日历打开</button><button className="text-button" onClick={() => setCalendarFile('')}>关闭</button></div>}
      {info?.reminderError && <div className="notice error" role="alert"><Icon name="info" size={18}/><p>系统提醒暂时遇到问题：{info.reminderError}。资料仍可查看，可在设置中测试通知。</p></div>}
      {infoRefreshError && <div className="notice amber" role="status"><Icon name="info" size={18}/><p>{infoRefreshError}</p></div>}
      {loading ? <div className="center-state"><span className="loading-spinner"/><h3>正在翻开你的记事簿…</h3></div> : loadError ? <div className="center-state error-state"><Icon name="info" size={32}/><h3>暂时没能读到资料</h3><p>{loadError}</p><button className="button secondary" onClick={() => void load()}>重新读取</button></div> : page === 'settings' ? <>
        <div className="settings-grid"><section className="settings-card"><div className="section-icon"><Icon name="bell" size={23}/></div><h2>让提醒按你的方式来</h2><p>每个日子单独选择一种方式，提醒一次就好。</p><div className="setting-explainer"><Icon name="bell" size={18}/><div><strong>系统通知</strong><p>关闭窗口后，应用留在菜单栏或托盘继续运行。完全退出、关机或休眠时不能准时提醒；电脑重启后，需要手动打开应用。错过的日子可以回到首页查看，不补发历史通知。</p></div></div><div className="setting-explainer"><Icon name="calendar" size={18}/><div><strong>添加到日历</strong><p>导出 .ics 文件，打开并在日历中确认导入。完成后由日历负责提醒，可以退出本应用。想在手机收到提醒，请选择手机也在同步的日历账户。</p></div></div><div className="settings-action"><div><strong>试试系统通知</strong><span>{info?.notificationSupported ? '系统支持通知，仍需允许通知权限' : '当前环境暂不支持系统通知'}</span></div><button className="button secondary small" disabled={busy || !info?.notificationSupported} onClick={() => void runAction('notification')}><Icon name="bell" size={15}/>{busy ? '请稍候…' : '发送测试'}</button></div><p className="field-help">没有收到？请检查系统通知设置、专注模式与勿扰模式。</p></section>
        <section className="settings-card"><div className="section-icon sand"><Icon name="shield" size={23}/></div><h2>把这份记忆保管好</h2><p>资料保存在当前电脑，不上传到服务器。</p><div className="backup-visual"><Icon name="folder" size={38}/><div><strong>{data.people.length} 位亲友 · {eventCount} 个日子</strong><span>你的每一份在意，都在这里。</span></div></div><button className="button secondary full" disabled={busy} onClick={() => void runAction('backup')}><Icon name="download" size={18}/>导出备份</button><button className="button quiet full" disabled={busy} onClick={() => setConfirmation({ type: 'import' })}><Icon name="upload" size={17}/>从备份恢复</button><p className="field-help">换电脑前记得导出。备份包含姓名和备注，请保管在你信任的地方。</p><div className="storage-location"><span>本机数据位置</span><code>{info?.dataPath || '由桌面应用管理'}</code></div></section></div>
        <section className="calendar-note"><Icon name="info" size={20}/><div><strong>日历导出是一次性添加</strong><p>应用里的修改不会同步到已导入的日程。再次导出、切换方式或关闭提醒时，请检查外部日历中的旧日程，避免重复。农历会换算成未来各年的具体公历日期，导出范围以文件结果为准。</p></div></section><footer className="app-version">重要日子 · 第一版 <span>v{info?.version || '…'} · {info?.platform === 'darwin' ? 'macOS' : info?.platform === 'win32' ? 'Windows' : info?.platform}{info?.testMode ? ' · 测试资料环境' : ''}</span></footer>
      </> : !data.people.length ? <section className="empty-welcome"><div className="empty-art" aria-hidden="true"><div className="empty-calendar"><span>记得</span><Icon name="heart" size={46}/><i/><i/></div><span className="empty-spark first">✦</span><span className="empty-spark second">✧</span><div className="empty-leaf"/></div><span className="eyebrow">从你最在意的人开始</span><h2>那些值得记住的日子</h2><p>记下生日、纪念日，还有 TA 的一点小喜好。<br/>到时候，轻轻提醒你。</p><button className="button primary" onClick={() => editPerson(null)}><Icon name="plus" size={18}/>记下第一位亲友</button><button className="text-button example-button" onClick={() => void loadExamples()} disabled={busy}>{busy ? '正在载入…' : '先看看虚构示例'}<Icon name="arrow" size={15}/></button><div className="empty-promises"><span><Icon name="moon" size={15}/>公历与农历</span><span><Icon name="calendar" size={15}/>两种提醒方式</span><span><Icon name="shield" size={15}/>本机保存</span></div></section> : page === 'upcoming' ? <>
        {next && <section className="dashboard-overview"><article className="next-day-card"><div className="next-top"><span><span className="status-dot"/>最近的一个日子</span><Icon name={next.event.kind === 'birthday' ? 'gift' : 'heart'} size={21}/></div><div className="next-card-body"><div><div className="next-person"><Avatar person={next.person}/><div><h2>{next.person.name}</h2><p>{next.event.title}{next.occurrence.age !== undefined ? ` · ${next.occurrence.age}${next.event.kind === 'birthday' ? ' 岁' : ' 周年'}` : ''}</p></div></div><div className="next-date"><Icon name="calendar" size={15}/><DateLabel date={next.occurrence.date}/>{next.event.calendar === 'lunar' && <span className="lunar-badge">农历</span>}</div></div><DayCount days={next.occurrence.daysUntil} large/></div><div className="next-card-footer"><ReminderTag event={next.event}/><button className="text-button" onClick={() => editPerson(next.person, next.event.id)}>看看 TA 的资料<Icon name="arrow" size={16}/></button></div></article><article className="gentle-card"><div className="gentle-symbol"><Icon name="heart" size={21}/></div><span className="eyebrow">未来 30 天</span><p><strong>{within30}</strong> 个日子，值得惦记</p><div className="overlap-avatars">{[...new Map(entries.filter(entry => entry.occurrence.daysUntil <= 30).map(entry => [entry.person.id, entry.person])).values()].slice(0, 4).map(person => <Avatar key={person.id} person={person}/>)}<span>{data.people.length} 位亲友已记好</span></div><div className="gentle-divider"/><p className="gentle-caption">不用时时想起，<br/>也能在那一天，恰好记得。</p></article></section>}
        <section className="upcoming-section"><div className="section-heading"><h2>接下来的日子 <span>{entries.length}</span></h2><span className="subtle-label">按下一次日期排列</span></div>{searchBar}{filtered.length ? <div className="event-groups">{Object.entries(groups).map(([month, monthEntries]) => <section className="month-group" key={month}><h3>{Number(month.slice(5))} 月 <span>{month.slice(0, 4)}</span><i/></h3><div className="event-list">{monthEntries.map(entry => <article className="event-row" key={entry.event.id}><button className="event-main" onClick={() => editPerson(entry.person, entry.event.id)} aria-label={`编辑${entry.person.name}的${entry.event.title}`}><Avatar person={entry.person}/><div className="event-person"><strong>{entry.person.name}<span className="relationship-label">{entry.person.relationship}</span></strong><span>{entry.event.title}{entry.occurrence.age !== undefined ? ` · ${entry.occurrence.age}${entry.event.kind === 'birthday' ? ' 岁' : ' 周年'}` : ''}</span></div><div className="event-date"><strong><DateLabel date={entry.occurrence.date}/></strong><span>{describeDate(entry.event)}{entry.occurrence.adjusted && <span title={entry.occurrence.adjustmentNote}> · 已按规则调整</span>}</span></div><DayCount days={entry.occurrence.daysUntil}/></button><div className="event-actions"><ReminderTag event={entry.event}/>{!examples && entry.event.reminder.enabled && entry.event.reminder.channel === 'calendar' ? <button className="icon-button calendar-export" aria-label={`导出${entry.person.name}的${entry.event.title}到日历`} title={entry.event.calendarExport ? `已导出至 ${entry.event.calendarExport.throughYear} 年，点击重新导出` : '导出文件，添加到日历'} onClick={() => setConfirmation({ type: 'calendar', entry })}><Icon name="download" size={18}/></button> : <button className="icon-button" aria-label={`查看${entry.person.name}的资料`} onClick={() => editPerson(entry.person, entry.event.id)}><Icon name="chevron" size={16}/></button>}</div></article>)}</div></section>)}</div> : <div className="no-results"><Icon name="search" size={28}/><h3>{entries.length ? '没有找到这个日子' : '暂时没有可显示的下一次日期'}</h3><p>{entries.length ? '换个名字或筛选条件试试。' : '可以打开亲友资料检查日期和特殊日期规则。'}</p></div>}</section>
        {recentEntries.length > 0 && <details className="recent-days"><summary>最近过去的日子 <span>{recentEntries.length}</span></summary><p>过去 7 天的小回顾，没有待办，也不补发提醒。</p><div>{recentEntries.filter(entry => matchesPerson(entry.person)).map(entry => <button key={`${entry.event.id}-${entry.occurrence.date}`} onClick={() => editPerson(entry.person, entry.event.id)}><span>{entry.person.name} · {entry.event.title}</span><span><DateLabel date={entry.occurrence.date}/></span><Icon name="chevron" size={14}/></button>)}</div></details>}
        <div className="page-footnote"><Icon name="heart" size={13}/><span>每个日子，按你的方式提醒。</span></div>
      </> : <><div className="people-summary"><span><strong>{data.people.length}</strong> 位放在心上的人</span><span>{eventCount} 个值得记住的日子</span></div>{searchBar}<div className="people-grid">{filteredPeople.map(person => { const nearest = entries.find(entry => entry.person.id === person.id); return <button className="person-card" key={person.id} onClick={() => editPerson(person)}><div className="person-card-top"><Avatar person={person} large/><span className="person-card-edit"><Icon name="edit" size={17}/></span></div><h2>{person.name}</h2><span className="person-relationship">{person.relationship || '重要的人'}</span><p className="person-notes">{person.notes || '想记什么，就留在这里。'}</p><div className="person-card-footer"><span><Icon name="calendar" size={15}/>{person.events.length} 个日子</span>{nearest && <span>{nearest.occurrence.daysUntil === 0 ? '今天' : `${nearest.occurrence.daysUntil} 天后`} · {nearest.event.title}</span>}</div></button>; })}</div>{!filteredPeople.length && <div className="no-results"><Icon name="search" size={28}/><h3>没有找到这位亲友</h3><p>换个名字或筛选条件试试。</p></div>}</>}
    </main>
    {editor !== undefined && <PersonEditor key={editor?.id || 'new-person'} person={editor} eventId={eventId} preview={!!examples} onClose={() => setEditor(undefined)} onSave={savePerson} onDelete={removePerson}/>}
    {confirmation && <Modal title={confirmation.type === 'calendar' ? '把这个日子交给日历' : '从备份恢复资料'} onClose={() => setConfirmation(null)} busy={busy} footer={<><button className="button quiet" onClick={() => setConfirmation(null)} disabled={busy}>取消</button><button className="button primary" disabled={busy} onClick={() => void confirmAction()}><Icon name={confirmation.type === 'calendar' ? 'download' : 'upload'} size={17}/>{busy ? '请稍候…' : confirmation.type === 'calendar' ? '导出 .ics 文件' : '选择备份文件'}</button></>}>
      {confirmation.type === 'calendar' ? <><div className="export-person"><Avatar person={confirmation.entry.person}/><div><strong>{confirmation.entry.person.name} · {confirmation.entry.event.title}</strong><p>{describeDate(confirmation.entry.event)} · {confirmation.entry.event.reminder.daysBefore ? `提前 ${confirmation.entry.event.reminder.daysBefore} 天` : '当天'} {confirmation.entry.event.reminder.time} 提醒</p></div></div><div className="export-steps"><div><b>1</b><p>保存日历文件，再打开它。</p></div><div><b>2</b><p>在你常用的日历中确认添加；想在手机提醒，选择手机也在同步的账户。</p></div><div><b>3</b><p>检查提醒时间是否被日历保留。之后就可以退出本应用。</p></div></div><div className={`notice ${confirmation.entry.event.calendarExport ? 'amber' : ''}`}><Icon name="info" size={18}/><p>{confirmation.entry.event.calendarExport ? `这个日子已经导出过（至 ${confirmation.entry.event.calendarExport.throughYear} 年）。再次导入可能产生重复，请先检查日历里的旧日程。` : '这是一次性导出。以后修改应用里的资料，不会自动更新已添加的日程。'}</p></div><p className="field-help">导出未来约 10 年的具体日期，范围以导出结果为准。喜好和备注留在这里，不写入日历文件。</p></> : <><p className="dialog-copy">恢复会用备份中的亲友资料替换当前列表。应用会先检查文件，并保留一份恢复前的本机备份；文件无效时不会覆盖当前资料。</p><div className="notice"><Icon name="shield" size={18}/><p>请选择由「重要日子」导出的 JSON 备份。恢复不会更改已经添加到外部日历的日程。</p></div></>}
      {dialogError && <div className="notice error" role="alert"><Icon name="info" size={18}/><p>{dialogError}</p></div>}
    </Modal>}
    {toast && <div className={`toast ${toast.error ? 'error' : ''}`} role={toast.error ? 'alert' : 'status'}><Icon name={toast.error ? 'info' : 'check'} size={18}/><span>{toast.text}</span><button className="icon-button" aria-label="关闭提示" onClick={() => setToast(null)}><Icon name="close" size={15}/></button></div>}
  </div>;
}
