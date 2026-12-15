import { useState } from 'react';
import type { CalendarPlace } from '../shared/types';
import { Icon } from './icons';
import { Modal } from './ui';

export type CalendarView = { view: 'intro' } | { view: 'choose'; places: CalendarPlace[] } | { view: 'denied' };

/** Apple names the account on the Mac itself 「Default」, which says nothing to a person. */
export const placeName = (place?: Pick<CalendarPlace, 'name' | 'where'>) => !place ? '日历' : place.where === 'local' ? '这台 Mac' : place.where === 'icloud' ? 'iCloud' : `「${place.name}」`;
/** The same name inside a Chinese sentence, with a space around Latin letters. */
export const placeInText = (place?: Pick<CalendarPlace, 'name' | 'where'>) => !place || place.where === 'other' ? placeName(place) : place.where === 'icloud' ? ' iCloud ' : '这台 Mac ';
const placeHint = { icloud: '打开了 iCloud 日历的 iPhone、iPad 也会响', local: '只在这台 Mac 上响，手机不会响', other: '登录这个账户的设备也会看到；共享给别人的话，别人也能看到' };

/** Everything between 「添加到日历」 and the first day standing there: what will happen, the system's question, and where it goes. */
export function CalendarDialog({ state, days, exported, connected, busy, error, onClose, onConnect, onOpenSettings, onUseSystem }: {
  state: CalendarView; days: number; exported: number; connected: boolean; busy: boolean; error: string;
  onClose: () => void; onConnect: (placeId?: string) => void; onOpenSettings: () => void; onUseSystem?: () => void;
}) {
  const places = state.view === 'choose' ? state.places : [];
  const existing = places[0]?.kind === 'calendar';
  const [picked, setPicked] = useState<string>();
  const chosen = places.find(place => place.id === picked) ?? places[0];
  const title = state.view === 'intro' ? '把日子加进日历' : state.view === 'denied' ? '还没有允许访问日历' : existing ? '已经有一个「岁岁」日历' : '「岁岁」日历放在哪里？';
  const footer = state.view === 'denied'
    ? <><button className="button quiet" onClick={onUseSystem ?? onClose} disabled={busy}>{onUseSystem ? '改用系统通知' : '以后再说'}</button><button className="button primary" onClick={onOpenSettings} disabled={busy}>打开系统设置</button></>
    : <><button className="button quiet" onClick={onClose} disabled={busy}>以后再说</button><button className="button primary" onClick={() => onConnect(chosen?.id)} disabled={busy}><Icon name="calendar" size={17}/>{busy ? state.view === 'intro' ? '等你在系统窗口里允许…' : '正在添加…' : existing ? '由这台 Mac 来管' : '添加'}</button></>;
  return <Modal title={title} onClose={onClose} busy={busy} footer={footer}>
    {state.view === 'intro' && <>
      <p className="dialog-copy">岁岁会在 Mac 的「日历」里新建一个「岁岁」日历，把 {days} 个日子写进去。以后在岁岁里改，日历也会跟着变；退出岁岁，照样提醒。</p>
      <ul className="dialog-points">
        <li>写进去的是姓名、日子和喜好的第一行，其余的只留在岁岁里。</li>
        <li>日历用的是 iCloud 的话，iPhone、iPad 也能响，但手机要先打开 iCloud 日历。怎么打开，岁岁的「设置」里写了。</li>
        <li>点「添加」后系统会弹窗问你，请点「允许完全访问」，这样岁岁才能更新和删掉自己写的日程。这个权限确实能看到你的全部日历，但岁岁只管自己建的这一个，不看也不改其他日历里的日程。</li>
      </ul>
      {exported > 0 && <div className="notice amber"><Icon name="info" size={18}/><p>有 {exported} 个日子以前导出过文件。如果当时导入了日历，请先在「日历」里删掉那些旧日程，不然会提醒两次。</p></div>}
    </>}
    {state.view === 'denied' && <><p className="dialog-copy">{connected ? '资料已经存好了。以前加好的日程照样会提醒，之后加的、改的要等允许了才写进日历。' : `资料已经存好了，只是还没写进日历。${days > exported ? `在允许之前，有 ${days - exported} 个日子不会提醒。` : ''}`}</p><p className="dialog-copy">请到「系统设置 → 隐私与安全性 → 日历」，给岁岁选上完全访问，再回到这里。系统让你重新打开岁岁的话，照做就行。</p></>}
    {existing && <>
      <p className="dialog-copy">可能是另一台 Mac 建的，也可能是以前在这台 Mac 上建的。由这台 Mac 来管以后，里面由岁岁写的、今天及以后的日程，会全部换成这台 Mac 上的 {days} 个日子，<strong>这里没有的会从日历里删掉</strong>。你自己加的日程和已经过去的不动。</p>
      <ul className="dialog-points"><li>刚换电脑的话，先点「以后再说」，用旧电脑的备份恢复好资料再来。</li><li>只让一台 Mac 管。两台一起管，会互相改来改去。</li></ul>
    </>}
    {!existing && places.some(place => place.where === 'icloud') && places.length > 1 && <p className="dialog-copy">想在手机上也收到提醒，选 iCloud。</p>}
    {places.length > 0 && (places.length > 1 || existing) && <div className="place-options" role="group" aria-label="放在哪里">{places.map(place => <button key={place.id} type="button" className={chosen?.id === place.id ? 'selected' : ''} aria-pressed={chosen?.id === place.id} disabled={busy} onClick={() => setPicked(place.id)}><span className="radio-dot"/><span className="channel-text"><strong>{placeName(place)}</strong><small>{placeHint[place.where]}</small></span></button>)}</div>}
    {error && <div className="notice error" role="alert"><Icon name="info" size={18}/><p>{error}</p></div>}
  </Modal>;
}
