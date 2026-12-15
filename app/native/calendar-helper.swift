// Writes the days 岁岁 remembers into its own calendar in macOS Calendar (see docs/decisions/0005-native-mac-calendar.md).
// One command per run, JSON in on stdin and out on stdout. Nothing personal is logged, and no command deletes a calendar.
import EventKit
import Foundation

struct Day: Codable { var id: String?; let date: String; let title: String; let notes: String; let alarm: Int }
struct Request: Codable {
  var title: String?
  var accountId: String?
  var calendarId: String?
  var from: String?
  var add: [Day]?
  var update: [Day]?
  var remove: [String]?
}

/// This line in the notes says who owns an event, wherever the person has typed around it. Only events carrying it are
/// ever reported, changed or removed.
let mark = "由岁岁添加。要改请到电脑上的岁岁里改，在这里改会被改回去。"

func finish(_ value: [String: Any]) -> Never {
  FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: value))
  exit(0)
}
func fail(_ reason: String) -> Never { finish(["error": reason]) }

func access() -> String {
  let status = EKEventStore.authorizationStatus(for: .event)
  if #available(macOS 14.0, *) {
    if status == .fullAccess { return "allowed" }
    // Adding alone is not enough to update or remove, and the system can still be asked for the rest.
    if status == .writeOnly { return "ask" }
  } else if status == .authorized { return "allowed" }
  return status == .notDetermined ? "ask" : "denied"
}

let gregorian: Calendar = { var calendar = Calendar(identifier: .gregorian); calendar.timeZone = .current; return calendar }()
let dayFormat: DateFormatter = {
  let format = DateFormatter()
  format.locale = Locale(identifier: "en_US_POSIX"); format.calendar = gregorian; format.timeZone = .current
  format.dateFormat = "yyyy-MM-dd"
  return format
}()

func lines(_ notes: String?) -> [String] {
  (notes ?? "").components(separatedBy: .newlines).map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
}
func isOurs(_ event: EKEvent) -> Bool { lines(event.notes).contains(mark) }

func kind(_ source: EKSource) -> String {
  if source.sourceType == .local { return "local" }
  // calDAV covers Google and company servers too; only Apple's own account carries this name.
  return source.sourceType == .calDAV && source.title.lowercased() == "icloud" ? "icloud" : "other"
}

let command = CommandLine.arguments.dropFirst().first ?? ""
if command == "status" { finish(["access": access()]) }
guard let request = try? JSONDecoder().decode(Request.self, from: FileHandle.standardInput.readDataToEndOfFile()) else { fail("input") }
let store = EKEventStore()

/// Events are read in three-year steps because one query covers at most four years.
func ownEvents(in calendar: EKCalendar, from: Date) -> [EKEvent] {
  var found: [EKEvent] = [], seen = Set<String>()
  for step in stride(from: 0, to: 12, by: 3) {
    let start = gregorian.date(byAdding: .year, value: step, to: from)!
    let end = gregorian.date(byAdding: .year, value: step + 3, to: from)!
    for event in store.events(matching: store.predicateForEvents(withStart: start, end: end, calendars: [calendar])) {
      guard event.startDate >= from, isOurs(event), let id = event.eventIdentifier,
            seen.insert("\(id) \(event.startDate.timeIntervalSince1970)").inserted else { continue }
      found.append(event)
    }
  }
  return found
}

func linkedCalendar() -> EKCalendar {
  guard access() == "allowed" else { fail("access") }
  guard let id = request.calendarId else { fail("input") }
  guard let calendar = store.calendar(withIdentifier: id) else { fail("missing") }
  guard calendar.allowsContentModifications else { fail("readonly") }
  return calendar
}

switch command {
case "accounts":
  // The only command that may bring up the system's permission window.
  if access() == "ask" {
    let answered = DispatchSemaphore(value: 0)
    if #available(macOS 14.0, *) { store.requestFullAccessToEvents { _, _ in answered.signal() } } else { store.requestAccess(to: .event) { _, _ in answered.signal() } }
    answered.wait()
  }
  // Unanswered or "add only" leaves the state at "ask"; the app treats both as not allowed yet.
  guard access() == "allowed", let title = request.title else { finish(["access": access(), "accounts": [], "calendars": []]) }
  store.reset()
  let preferred = store.defaultCalendarForNewEvents?.source?.sourceIdentifier
  let sources = store.sources.filter { source in
    if #available(macOS 13.0, *), source.isDelegate { return false }
    return [.local, .exchange, .calDAV, .mobileMe].contains(source.sourceType)
  }
  func rank(_ source: EKSource) -> Int { kind(source) == "icloud" ? 0 : source.sourceIdentifier == preferred ? 1 : kind(source) == "other" ? 2 : 3 }
  let accounts = sources.sorted { rank($0) < rank($1) }.map { ["id": $0.sourceIdentifier, "name": $0.title, "where": kind($0)] }
  let calendars = store.calendars(for: .event).filter { $0.title == title && $0.allowsContentModifications && !$0.isSubscribed }
    .sorted { rank($0.source) < rank($1.source) }.map { ["id": $0.calendarIdentifier, "name": $0.source.title, "where": kind($0.source)] }
  finish(["access": "allowed", "accounts": accounts, "calendars": calendars])

case "create":
  guard access() == "allowed" else { fail("access") }
  guard let title = request.title, let source = store.sources.first(where: { $0.sourceIdentifier == request.accountId }) else { fail("input") }
  let calendar = EKCalendar(for: .event, eventStore: store)
  calendar.title = title
  calendar.source = source
  calendar.cgColor = CGColor(red: 0x2E / 255, green: 0x5B / 255, blue: 0x47 / 255, alpha: 1)
  do { try store.saveCalendar(calendar, commit: true) } catch { fail("refused") }
  finish(["calendarId": calendar.calendarIdentifier])

case "read":
  let calendar = linkedCalendar()
  guard let from = request.from.flatMap(dayFormat.date(from:)) else { fail("input") }
  finish(["days": ownEvents(in: calendar, from: from).map { event -> [String: Any] in
    let last = event.endDate.addingTimeInterval(-1)
    return [
      "id": event.eventIdentifier!, "date": dayFormat.string(from: event.startDate), "title": event.title ?? "",
      "notes": lines(event.notes).filter { $0 != mark }.joined(separator: "\n"),
      // Snoozing adds an alarm with an absolute time; that one is the person's own.
      "alarms": (event.alarms ?? []).filter { $0.absoluteDate == nil }.map { Int(($0.relativeOffset / 60).rounded()) },
      // Still the shape 岁岁 gave it: one whole day, not repeating.
      "intact": event.isAllDay && !event.hasRecurrenceRules && gregorian.isDate(last, inSameDayAs: event.startDate),
    ]
  }])

case "apply":
  let calendar = linkedCalendar()
  let days = request.add ?? [], unwanted = Set(request.remove ?? [])
  let changed = Dictionary((request.update ?? []).compactMap { day in day.id.map { ($0, day) } }, uniquingKeysWith: { first, _ in first })
  let starts = days.map { dayFormat.date(from: $0.date) }
  guard !starts.contains(where: { $0 == nil }) else { fail("input") }
  do {
    var waiting = 0
    func write(_ day: Day, to event: EKEvent) {
      event.title = day.title
      event.notes = (lines(day.notes) + [mark]).joined(separator: "\n")
      // An alarm the person added stays, as long as ours is still right.
      if !(event.alarms ?? []).contains(where: { $0.absoluteDate == nil && Int(($0.relativeOffset / 60).rounded()) == day.alarm }) {
        event.alarms = [EKAlarm(relativeOffset: TimeInterval(day.alarm * 60))]
      }
    }
    func saved() throws { waiting += 1; if waiting % 500 == 0 { try store.commit() } }
    // Add first: if this stops halfway, a day is there twice until the next check rather than not at all.
    for (day, start) in zip(days, starts) {
      let event = EKEvent(eventStore: store)
      event.calendar = calendar
      event.isAllDay = true
      event.startDate = start!
      event.endDate = start!
      if calendar.supportedEventAvailabilities.contains(.free) { event.availability = .free }
      write(day, to: event)
      try store.save(event, span: .thisEvent, commit: false)
      try saved()
    }
    if !unwanted.isEmpty || !changed.isEmpty {
      // Looked up again here, so an id can only ever reach an event of ours, in this calendar, from today on.
      var ended = Set<String>()
      for event in ownEvents(in: calendar, from: gregorian.startOfDay(for: Date())) {
        if let day = changed[event.eventIdentifier] {
          write(day, to: event)
          try store.save(event, span: .thisEvent, commit: false)
          try saved()
          continue
        }
        guard unwanted.contains(event.eventIdentifier) else { continue }
        if event.hasRecurrenceRules {
          guard ended.insert(event.eventIdentifier).inserted else { continue }
          try store.remove(event, span: .futureEvents, commit: false)
        } else { try store.remove(event, span: .thisEvent, commit: false) }
        try saved()
      }
    }
    try store.commit()
  } catch { fail("write") }
  finish(["ok": true])

default: fail("input")
}
